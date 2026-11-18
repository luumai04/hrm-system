import { Bell, ChevronDown, LogOut, Menu } from 'lucide-react';
import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { api, fileUrl } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fmtDateTime, initials } from '@/lib/format';
import { useAction, useFetch } from '@/lib/hooks';
import { cn } from '@/lib/utils';
import { isRequestItem } from '@/modules/home/InboxPage';
import { MOBILE_NAV, NAV, type NavItem } from './nav';

// Mục đã lọc theo quyền; `to` là trang đầu tiên người dùng được vào.
type Visible = Omit<NavItem, 'to' | 'tabs' | 'children'> & { to: string; tabs?: Visible[]; children?: Visible[] };

function useVisibleNav() {
  const { me, can } = useAuth();
  const allowed = (item: NavItem) =>
    (!item.access || item.access.some(([fn, action]) => can(fn, action))) && (!item.needsEmployee || Boolean(me?.employeeId)) && (!item.needsWebPunch || me?.attendanceMode === 'SYSTEM');
  const visible = (items: NavItem[]): Visible[] =>
    items.flatMap((item): Visible[] => {
      if (!allowed(item)) return [];
      const children = item.children && visible(item.children);
      const tabs = item.tabs && visible(item.tabs);
      const first = children?.[0]?.to ?? tabs?.[0]?.to ?? item.to;
      return first ? [{ ...item, to: first, children, tabs }] : [];
    });
  return { tree: visible(NAV), mobile: visible(MOBILE_NAV) };
}

const EXACT = ['/', '/don-tu', '/onsite', '/cham-cong'];
const matches = (path: string, to: string) => (EXACT.includes(to) ? path === to : path === to || path.startsWith(`${to}/`));
const isActive = (item: Visible, path: string): boolean =>
  item.children ? item.children.some((c) => isActive(c, path)) : (item.tabs ?? [item]).some((t) => matches(path, t.to)) || Boolean(item.prefix && path.startsWith(item.prefix));

// Đường dẫn Mục cha / Mục / Tab của trang đang xem, hiện trên top bar.
function useTrail(tree: Visible[]) {
  const { pathname } = useLocation();
  const walk = (items: Visible[]): string[] => {
    const hit = items.find((i) => isActive(i, pathname));
    if (!hit) return [];
    if (hit.children) return [hit.label, ...walk(hit.children)];
    const tab = hit.tabs?.find((t) => matches(pathname, t.to));
    return tab && hit.tabs!.length > 1 && tab.label !== hit.label ? [hit.label, tab.label] : [hit.label];
  };
  // Mục con trùng tên mục cha (Đơn từ / Đơn từ) chỉ hiện một lần.
  return walk(tree).filter((label, index, all) => label !== all[index - 1]);
}

// Các trang đã gộp vào một mục menu hiện chung thanh tab; chỉ ở trang danh sách, không ở trang chi tiết.
function SectionTabs({ tree }: { tree: Visible[] }) {
  const { pathname } = useLocation();
  const find = (items: Visible[]): Visible | undefined => items.flatMap((i) => (i.children ? [find(i.children)] : [i])).find((i) => i?.tabs?.some((t) => t.to === pathname));
  const section = find(tree);
  if (!section?.tabs || section.tabs.length < 2) return null;
  return (
    <nav aria-label={section.label} className="mb-5 flex gap-1 overflow-x-auto overflow-y-hidden border-b">
      {section.tabs.map((t) => (
        <NavLink
          key={t.to}
          to={t.to}
          end
          className={({ isActive: on }) => cn('-mb-px flex-none border-b-2 px-3 pb-2.5 font-medium whitespace-nowrap transition-colors duration-150', on ? 'border-primary text-primary' : 'text-muted-foreground hover:text-foreground border-transparent')}
        >
          {t.label}
        </NavLink>
      ))}
    </nav>
  );
}

// Mục cha đang chứa trang hiện tại mở sẵn; người dùng đóng/mở thì nhớ lại.
const OPEN_KEY = 'hrm.nav.open';
function useOpen() {
  const [open, setOpen] = useState<Record<string, boolean>>(() => JSON.parse(localStorage.getItem(OPEN_KEY) ?? '{}'));
  const toggle = (label: string, current: boolean) =>
    setOpen((map) => {
      const next = { ...map, [label]: !current };
      localStorage.setItem(OPEN_KEY, JSON.stringify(next));
      return next;
    });
  return { open, toggle };
}

function Brand() {
  const { me } = useAuth();
  return (
    <Link to="/" className="flex h-14 flex-none items-center gap-2.5 border-b px-4">
      {me?.company.logoFileId ? (
        <img src={fileUrl(me.company.logoFileId)} alt="" className="size-8 rounded-md object-contain" />
      ) : (
        <span className="bg-primary flex size-8 flex-none items-center justify-center rounded-md text-xs font-bold text-white">HR</span>
      )}
      <span className="min-w-0">
        <span className="block leading-tight font-semibold">HRM</span>
        <span className="text-muted-foreground block truncate text-xs leading-tight">{me?.company.name}</span>
      </span>
    </Link>
  );
}

const ROW = 'relative flex w-full items-center gap-2.5 rounded-md px-2.5 text-left transition-colors duration-150';
const ROW_ON = 'bg-primary-soft text-primary font-medium';
const ROW_OFF = 'hover:bg-muted text-foreground/80 hover:text-foreground';
const BAR = 'before:bg-primary before:absolute before:inset-y-1.5 before:left-0 before:w-[3px] before:rounded-full';

function NavList({ onPick }: { onPick?: () => void }) {
  const { tree } = useVisibleNav();
  const { pathname } = useLocation();
  const { open, toggle } = useOpen();
  const { data: allInbox } = useFetch<{ type: string }[]>('/home/inbox');
  // Nhu cầu tuyển dụng, đề nghị cập nhật hồ sơ không tính vào số đơn chờ duyệt của Đơn từ.
  const inbox = allInbox?.filter(isRequestItem);
  return (
    <nav className="flex-1 overflow-y-auto px-3 py-3" aria-label="Điều hướng chính">
      <ul className="space-y-0.5">
        {tree.map((item) => {
          const active = isActive(item, pathname);
          const Icon = item.icon!;
          if (!item.children) {
            const count = item.badge === 'inbox' ? (inbox?.length ?? 0) : 0;
            if (item.badge === 'inbox' && !count) return null;
            return (
              <li key={item.label}>
                <Link to={item.to} onClick={onPick} aria-current={active ? 'page' : undefined} className={cn(ROW, 'h-11 md:h-10', active ? cn(ROW_ON, BAR) : ROW_OFF)}>
                  <Icon aria-hidden className={cn('size-[18px] flex-none', active ? 'text-primary' : 'text-muted-foreground')} />
                  <span className="flex-1 truncate">{item.label}</span>
                  {count ? <span className="num bg-destructive min-w-5 rounded-full px-1.5 text-center text-xs font-medium text-white">{count}</span> : null}
                </Link>
              </li>
            );
          }
          const expanded = open[item.label] ?? active;
          const childCount = item.children.some((c) => c.badge === 'inbox') ? (inbox?.length ?? 0) : 0;
          return (
            <li key={item.label}>
              <button type="button" aria-expanded={expanded} onClick={() => toggle(item.label, expanded)} className={cn(ROW, 'h-11 md:h-10', active && !expanded ? cn(ROW_ON, BAR) : ROW_OFF, active && 'text-primary font-medium')}>
                <Icon aria-hidden className={cn('size-[18px] flex-none', active ? 'text-primary' : 'text-muted-foreground')} />
                <span className="flex-1 truncate">{item.label}</span>
                {childCount && !expanded ? <span className="num bg-destructive min-w-5 rounded-full px-1.5 text-center text-xs font-medium text-white">{childCount}</span> : null}
                <ChevronDown aria-hidden className={cn('text-muted-foreground size-4 transition-transform duration-200', !expanded && '-rotate-90')} />
              </button>
              {expanded ? (
                <ul className="border-border mt-0.5 mb-1 ml-[21px] space-y-0.5 border-l pl-2">
                  {item.children.map((child) => {
                    const on = isActive(child, pathname);
                    return (
                      <li key={child.label}>
                        <Link to={child.to} onClick={onPick} aria-current={on ? 'page' : undefined} className={cn(ROW, 'h-10 text-[13px] md:h-8', on ? ROW_ON : ROW_OFF)}>
                          <span className="flex-1 truncate">{child.label}</span>
                          {child.badge === 'inbox' && childCount ? <span className="num bg-destructive min-w-5 rounded-full px-1.5 text-center text-[11px] font-medium text-white">{childCount}</span> : null}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              ) : null}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function Notifications() {
  const navigate = useNavigate();
  const { data } = useFetch<{ unread: number; rows: { id: number; title: string; body: string | null; link: string | null; readAt: string | null; createdAt: string }[] }>('/notifications');
  const readAll = useAction(() => api.post('/notifications/read-all'), { refresh: '/notifications' });
  const read = useAction((id: number) => api.post(`/notifications/${id}/read`), { refresh: '/notifications' });
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={`Thông báo, ${data?.unread ?? 0} chưa đọc`} className="relative">
          <Bell className="size-[18px]" />
          {data?.unread ? <span className="num bg-destructive absolute top-0.5 right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-semibold text-white">{data.unread > 9 ? '9+' : data.unread}</span> : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 overflow-hidden rounded-xl p-0">
        <div className="flex items-center justify-between border-b px-4 py-2.5">
          <span className="font-semibold">Thông báo</span>
          {data?.unread ? (
            <Button variant="ghost" size="sm" onClick={() => readAll.mutate()}>
              Đánh dấu đã đọc
            </Button>
          ) : null}
        </div>
        <ul className="divide-rule max-h-96 divide-y overflow-y-auto">
          {data?.rows.length ? null : <li className="text-muted-foreground p-4 text-center">Chưa có thông báo.</li>}
          {data?.rows.map((row) => (
            <li key={row.id}>
              <button
                type="button"
                className={cn('hover:bg-muted flex w-full gap-2.5 px-4 py-2.5 text-left transition-colors duration-150', !row.readAt && 'bg-primary-soft/60')}
                onClick={() => {
                  read.mutate(row.id);
                  if (row.link) navigate(row.link);
                }}
              >
                <span aria-hidden className={cn('mt-1.5 size-2 flex-none rounded-full', row.readAt ? 'bg-transparent' : 'bg-primary')} />
                <span className="min-w-0">
                  <span className={cn('block', !row.readAt && 'font-medium')}>{row.title}</span>
                  {row.body ? <span className="text-muted-foreground block text-xs">{row.body}</span> : null}
                  <span className="text-muted-foreground block text-xs">{fmtDateTime(row.createdAt)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}

function UserMenu() {
  const { me, refresh } = useAuth();
  const navigate = useNavigate();
  const logout = useAction(() => api.post('/auth/logout'), {
    onDone: async () => {
      await refresh();
      navigate('/dang-nhap');
    },
  });
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" className="h-10 gap-2 px-1.5">
          <span className="bg-primary flex size-8 items-center justify-center rounded-full text-xs font-semibold text-white">{initials(me?.name)}</span>
          <span className="hidden max-w-40 text-left leading-tight sm:block">
            <span className="block truncate text-sm font-medium">{me?.name}</span>
            <span className="text-muted-foreground block truncate text-xs font-normal">{me?.email}</span>
          </span>
          <ChevronDown aria-hidden className="text-muted-foreground hidden size-4 sm:block" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel className="font-normal">
          <span className="block truncate font-medium">{me?.name}</span>
          <span className="text-muted-foreground block truncate text-xs">{me?.email}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {me?.employeeId ? <DropdownMenuItem onSelect={() => navigate('/ho-so')}>Hồ sơ của tôi</DropdownMenuItem> : null}
        <DropdownMenuItem onSelect={() => navigate('/doi-mat-khau')}>Đổi mật khẩu</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => logout.mutate()}>
          <LogOut className="size-4" />
          Đăng xuất
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function MobileBar() {
  const { mobile } = useVisibleNav();
  if (mobile.length < 2) return null;
  return (
    <nav className="bg-card fixed inset-x-0 bottom-0 z-30 flex border-t pb-[env(safe-area-inset-bottom)] md:hidden" aria-label="Lối tắt">
      {mobile.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          end={EXACT.includes(item.to)}
          className={({ isActive }) => cn('text-muted-foreground flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-xs transition-colors duration-150', isActive && 'text-primary font-medium')}
        >
          {item.icon ? <item.icon aria-hidden className="size-5" /> : null}
          {item.label}
        </NavLink>
      ))}
    </nav>
  );
}

export function AppShell() {
  const [open, setOpen] = useState(false);
  const { tree } = useVisibleNav();
  const trail = useTrail(tree);
  return (
    <div className="flex h-dvh">
      <aside className="bg-card hidden w-[248px] flex-none flex-col border-r md:flex">
        <Brand />
        <NavList />
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="bg-card flex h-14 flex-none items-center gap-2 border-b px-2 md:px-6">
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" aria-label="Mở menu" className="md:hidden">
                <Menu className="size-5" />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="bg-card flex w-72 flex-col gap-0 p-0">
              <SheetTitle className="sr-only">Menu</SheetTitle>
              <SheetDescription className="sr-only">Điều hướng chính</SheetDescription>
              <Brand />
              <NavList onPick={() => setOpen(false)} />
            </SheetContent>
          </Sheet>
          <div className="min-w-0 flex-1 truncate text-sm">
            {trail.length ? (
              trail.map((label, index) => (
                <span key={index} className={index === trail.length - 1 ? 'font-medium' : 'text-muted-foreground'}>
                  {index ? <span className="text-muted-foreground"> / </span> : null}
                  {label}
                </span>
              ))
            ) : (
              <span className="font-semibold md:hidden">HRM</span>
            )}
          </div>
          <Notifications />
          <UserMenu />
        </header>
        <main className="min-h-0 flex-1 overflow-y-auto pb-16 md:pb-0">
          <div className="mx-auto w-full max-w-[1360px] p-4 md:p-6">
            <SectionTabs tree={tree} />
            <Outlet />
          </div>
        </main>
      </div>
      <MobileBar />
    </div>
  );
}
