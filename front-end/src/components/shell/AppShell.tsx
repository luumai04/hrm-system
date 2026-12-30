import { Bell, ChevronDown, ChevronsUpDown, LogOut, Menu, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { language, t } from '@i18n';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { api, fileUrl } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fmtDateTime, initials } from '@/lib/format';
import { useAction, useFetch } from '@/lib/hooks';
import { useCrumb } from '@/lib/crumb';
import { cn } from '@/lib/utils';
import { isRequestItem } from '@/modules/home/inbox';
import { AccountLanguage, loginLanguage } from './language';
import { MOBILE_NAV, NAV, type NavItem } from './nav';
import { QuickSearch, type PageLink } from './QuickSearch';
import { settingsItemOf } from './settings-nav';

// Mục đã lọc theo quyền; `to` là trang đầu tiên người dùng được vào.
type Visible = Omit<NavItem, 'to' | 'tabs' | 'children'> & { to: string; tabs?: Visible[]; children?: Visible[] };

function useVisibleNav() {
  const { me, can } = useAuth();
  const allowed = (item: NavItem) =>
    (!item.access || item.access.some(([fn, action]) => can(fn, action))) && (!item.needsEmployee || Boolean(me?.employeeId)) && (!item.needsAppPunch || Boolean(me?.punch.app));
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
  item.children ? item.children.some((c) => isActive(c, path)) : (item.tabs ?? [item]).some((item) => matches(path, item.to)) || Boolean(item.prefix && path.startsWith(item.prefix));

// Đường dẫn Mục cha / Mục / Tab của trang đang xem, hiện trên top bar.
function useTrail(tree: Visible[]) {
  const { pathname } = useLocation();
  const walk = (items: Visible[]): string[] => {
    const hit = items.find((i) => isActive(i, pathname));
    if (!hit) return [];
    if (hit.children) return [hit.label, ...walk(hit.children)];
    const setting = hit.to === '/cau-hinh' ? settingsItemOf(pathname) : undefined;
    if (setting) return [hit.label, setting.label];
    const tab = hit.tabs?.find((item) => matches(pathname, item.to));
    return tab && hit.tabs!.length > 1 && tab.label !== hit.label ? [hit.label, tab.label] : [hit.label];
  };
  // Mục con trùng tên mục cha (Đơn từ / Đơn từ) chỉ hiện một lần.
  return walk(tree).filter((label, index, all) => label !== all[index - 1]);
}

// Các trang đã gộp vào một mục menu hiện chung thanh tab; chỉ ở trang danh sách, không ở trang chi tiết.
function SectionTabs({ tree }: { tree: Visible[] }) {
  const { pathname } = useLocation();
  const find = (items: Visible[]): Visible | undefined => items.flatMap((i) => (i.children ? [find(i.children)] : [i])).find((i) => i?.tabs?.some((item) => item.to === pathname));
  const section = find(tree);
  // Điện thoại không đủ chỗ cho mọi tab: cuộn tới tab đang mở.
  const bar = useRef<HTMLElement>(null);
  useEffect(() => {
    const show = () => {
      const tab = bar.current?.querySelector<HTMLElement>('[aria-current="page"]');
      if (tab) bar.current!.scrollLeft = tab.offsetLeft - bar.current!.offsetLeft - (bar.current!.clientWidth - tab.offsetWidth) / 2;
    };
    show();
    // Font tải xong thì tab rộng ra, vị trí vừa cuộn không còn đúng.
    void document.fonts.ready.then(show);
  }, [pathname, section?.label]);
  if (!section?.tabs || section.tabs.length < 2) return null;
  return (
    <nav ref={bar} aria-label={section.label} className="mb-5 flex print:hidden gap-1 overflow-x-auto overflow-y-hidden border-b">
      {section.tabs.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          end
          className={({ isActive: on }) => cn('-mb-px flex-none border-b-2 px-3 pb-2.5 font-medium whitespace-nowrap transition-colors duration-150', on ? 'border-primary text-primary' : 'text-muted-foreground hover:text-foreground border-transparent')}
        >
          {item.label}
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

// Thu gọn thanh menu còn icon trên máy tính; mặc định mở rộng, trình duyệt nhớ lựa chọn.
const COLLAPSED_KEY = 'hrm.nav.collapsed';
function useCollapsed() {
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(COLLAPSED_KEY) === '1');
  const toggle = () => {
    localStorage.setItem(COLLAPSED_KEY, collapsed ? '0' : '1');
    setCollapsed(!collapsed);
  };
  return { collapsed, toggle };
}

function Brand({ collapsed }: { collapsed?: boolean }) {
  const { me } = useAuth();
  return (
    <Link to="/" aria-label={collapsed ? 'Onroll' : undefined} className="flex h-16 flex-none items-center gap-2.5 pr-12 pl-5 md:pr-5">
      {me?.company.logoFileId ? (
        <img src={fileUrl(me.company.logoFileId)} alt="" className="size-8 rounded-md bg-white object-contain" />
      ) : (
        <span className="text-rail flex size-8 flex-none items-center justify-center rounded-md bg-white text-xs font-bold">On</span>
      )}
      {collapsed ? null : (
        <span className="min-w-0">
          <span className="block leading-tight font-semibold text-white">Onroll</span>
          <span className="text-rail-muted block truncate text-xs leading-tight">{me?.company.name}</span>
        </span>
      )}
    </Link>
  );
}

const ROW = 'relative flex items-center gap-2.5 text-left transition-colors duration-150';
const ROW_OFF = 'text-rail-foreground hover:bg-rail-raised hover:text-white';

function Count({ value }: { value: number }) {
  return value ? <span className="num bg-destructive min-w-5 rounded-full px-1.5 text-center text-xs font-medium text-white">{value}</span> : null;
}

// Một mục cấp 1 khi menu thu gọn: chỉ còn icon, mục con mở trong hộp bên cạnh.
function CollapsedItem({ item, inboxCount }: { item: Visible; inboxCount: number }) {
  const { pathname } = useLocation();
  const active = isActive(item, pathname);
  const Icon = item.icon!;
  const count = item.children?.some((c) => c.badge === 'inbox') ? inboxCount : 0;
  const className = cn(ROW, 'h-10 px-[15px]', active ? 'bg-background text-primary rail-tab z-10 w-full rounded-l-full' : cn(ROW_OFF, 'w-12 rounded-full'));
  const icon = <Icon aria-hidden className="size-[18px] flex-none" />;
  return (
    <DropdownMenu>
      <Tooltip>
        {/* Đóng hộp mục con bằng chuột thì focus quay về icon, không để tên mục bật lên lại. */}
        <TooltipTrigger asChild onFocus={(e) => !e.currentTarget.matches(':focus-visible') && e.preventDefault()}>
          {item.children ? (
            <DropdownMenuTrigger asChild>
              <button type="button" aria-label={count ? t('{label}, {count} đơn chờ duyệt', { label: item.label, count }) : item.label} className={className}>
                {icon}
                {count ? (
                  <span className="absolute -top-1 left-7 flex">
                    <Count value={count} />
                  </span>
                ) : null}
              </button>
            </DropdownMenuTrigger>
          ) : (
            <Link to={item.to} aria-label={item.label} aria-current={active ? 'page' : undefined} className={className}>
              {icon}
            </Link>
          )}
        </TooltipTrigger>
        <TooltipContent side="right" sideOffset={8}>
          {item.label}
        </TooltipContent>
      </Tooltip>
      {item.children ? (
        <DropdownMenuContent side="right" align="start" sideOffset={8} className="w-56">
          <DropdownMenuLabel>{item.label}</DropdownMenuLabel>
          <DropdownMenuSeparator />
          {item.children.map((child) => {
            const on = isActive(child, pathname);
            return (
              <DropdownMenuItem key={child.label} asChild>
                <Link to={child.to} aria-current={on ? 'page' : undefined} className={cn(on && 'text-primary font-medium')}>
                  <span className="flex-1 truncate">{child.label}</span>
                  {child.badge === 'inbox' ? <Count value={inboxCount} /> : null}
                </Link>
              </DropdownMenuItem>
            );
          })}
        </DropdownMenuContent>
      ) : null}
    </DropdownMenu>
  );
}

// joined: viên sáng của mục đang chọn chạy tới mép phải, nối vào khung trang. Ngăn kéo trên điện thoại không có khung để nối.
function NavList({ joined, collapsed, onPick }: { joined?: boolean; collapsed?: boolean; onPick?: () => void }) {
  const { tree } = useVisibleNav();
  const { pathname } = useLocation();
  const { open, toggle } = useOpen();
  const { data: allInbox } = useFetch<{ type: string }[]>('/home/inbox');
  // Nhu cầu tuyển dụng, đề nghị cập nhật hồ sơ không tính vào số đơn chờ duyệt của Đơn từ.
  const inboxCount = allInbox?.filter(isRequestItem).length ?? 0;
  const groups = [...new Set(tree.map((i) => i.group))].map((label) => ({ label, items: tree.filter((i) => i.group === label) }));

  const row = (active: boolean) =>
    cn(ROW, 'h-11 px-3 md:h-10', active ? 'bg-background text-primary z-10 font-medium' : ROW_OFF, active && joined ? 'rail-tab w-full rounded-l-full' : 'w-[calc(100%-1rem)] rounded-full');

  const renderItem = (item: Visible) => {
    const active = isActive(item, pathname);
    const Icon = item.icon!;
    if (!item.children) {
      return (
        <li key={item.label}>
          <Link to={item.to} onClick={onPick} aria-current={active ? 'page' : undefined} className={row(active)}>
            <Icon aria-hidden className="size-[18px] flex-none" />
            <span className="flex-1 truncate">{item.label}</span>
          </Link>
        </li>
      );
    }
    const expanded = open[item.label] ?? active;
    const hasInbox = item.children.some((c) => c.badge === 'inbox');
    return (
      <li key={item.label}>
        <button type="button" aria-expanded={expanded} onClick={() => toggle(item.label, expanded)} className={row(active)}>
          <Icon aria-hidden className="size-[18px] flex-none" />
          <span className="flex-1 truncate">{item.label}</span>
          {hasInbox && !expanded ? <Count value={inboxCount} /> : null}
          <ChevronDown aria-hidden className={cn('size-4 transition-transform duration-200', active && joined && 'mr-4', !expanded && '-rotate-90')} />
        </button>
        {expanded ? (
          <ul className="bg-rail-raised mt-2 mr-4 mb-2 space-y-0.5 rounded-xl p-1.5">
            {item.children.map((child) => {
              const on = isActive(child, pathname);
              return (
                <li key={child.label}>
                  <Link
                    to={child.to}
                    onClick={onPick}
                    aria-current={on ? 'page' : undefined}
                    className={cn(ROW, 'h-10 rounded-lg px-3 text-[13px] md:h-8', on ? 'bg-rail-on font-medium text-white' : 'text-rail-foreground hover:bg-rail-on/60 hover:text-white')}
                  >
                    <span className="flex-1 truncate">{child.label}</span>
                    {child.badge === 'inbox' ? <Count value={inboxCount} /> : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : null}
      </li>
    );
  };

  if (collapsed) {
    return (
      <nav className="rail-scroll min-h-0 flex-1 overflow-y-auto pt-4 pb-6 pl-3" aria-label={t('Điều hướng chính')}>
        <TooltipProvider delayDuration={200}>
          {groups.map(({ label, items }, index) => (
            <div key={label ?? ''}>
              {index ? <div aria-hidden className="bg-rail-on my-3 h-px w-12" /> : null}
              <ul aria-label={label} className="space-y-0.5">
                {items.map((item) => (
                  <li key={item.label}>
                    <CollapsedItem item={item} inboxCount={inboxCount} />
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </TooltipProvider>
      </nav>
    );
  }

  return (
    <nav className="rail-scroll min-h-0 flex-1 overflow-y-auto pt-4 pb-6 pl-4" aria-label={t('Điều hướng chính')}>
      {groups.map(({ label, items }) => (
        <div key={label ?? ''} className="mb-4">
          {label ? <p className="text-rail-muted mb-1.5 px-3 text-xs font-medium">{label}</p> : null}
          <ul aria-label={label} className="space-y-0.5">
            {items.map(renderItem)}
          </ul>
        </div>
      ))}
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
        <Button variant="ghost" size="icon" aria-label={t('Thông báo, {unread} chưa đọc', { unread: data?.unread ?? 0 })} className="relative">
          <Bell className="size-[18px]" />
          {data?.unread ? <span className="num bg-destructive absolute top-0.5 right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-semibold text-white">{data.unread > 9 ? '9+' : data.unread}</span> : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 overflow-hidden rounded-xl p-0">
        <div className="flex items-center justify-between border-b px-4 py-2.5">
          <span className="font-semibold">{t('Thông báo')}</span>
          {data?.unread ? (
            <Button variant="ghost" size="sm" onClick={() => readAll.mutate()}>
              {t('Đánh dấu đã đọc')}
            </Button>
          ) : null}
        </div>
        <ul className="divide-rule max-h-96 divide-y overflow-y-auto">
          {data?.rows.length ? null : <li className="text-muted-foreground p-4 text-center">{t('Chưa có thông báo.')}</li>}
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

// Tài khoản nằm ở chân thanh menu, cả trên máy tính lẫn trong ngăn kéo điện thoại.
function UserMenu({ collapsed, onPick }: { collapsed?: boolean; onPick?: () => void }) {
  const { me, refresh } = useAuth();
  const navigate = useNavigate();
  const go = (to: string) => {
    onPick?.();
    navigate(to);
  };
  const logout = useAction(() => api.post('/auth/logout'), {
    onDone: async () => {
      if (loginLanguage() !== language()) return window.location.replace('/dang-nhap');
      await refresh();
      navigate('/dang-nhap');
    },
  });
  return (
    <div className={cn('flex-none pt-2 pb-4', collapsed ? 'px-3' : 'px-4')}>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button type="button" aria-label={t('Tài khoản {name}', { name: me?.name ?? '' })} className={cn('bg-rail-raised hover:bg-rail-on flex items-center rounded-full text-left transition-colors duration-150', collapsed ? 'size-12 justify-center' : 'h-13 w-full gap-2.5 pr-4 pl-2')}>
            <span className="text-rail flex size-9 flex-none items-center justify-center rounded-full bg-white text-xs font-semibold">{initials(me?.name)}</span>
            {collapsed ? null : (
              <>
                <span className="min-w-0 flex-1 leading-tight">
                  <span className="block truncate text-sm font-medium text-white">{me?.name}</span>
                  <span className="text-rail-muted block truncate text-xs">{me?.email}</span>
                </span>
                <ChevronsUpDown aria-hidden className="text-rail-muted size-4 flex-none" />
              </>
            )}
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent side="top" align="start" className="w-56">
          <DropdownMenuLabel className="font-normal">
            <span className="block truncate font-medium">{me?.name}</span>
            <span className="text-muted-foreground block truncate text-xs">{me?.email}</span>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          {me?.employeeId ? <DropdownMenuItem onSelect={() => go('/ho-so')}>{t('Hồ sơ của tôi')}</DropdownMenuItem> : null}
          <DropdownMenuItem onSelect={() => go('/doi-mat-khau')}>{t('Đổi mật khẩu')}</DropdownMenuItem>
          <DropdownMenuSeparator />
          <AccountLanguage />
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => logout.mutate()}>
            <LogOut className="size-4" />
            {t('Đăng xuất')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

function MobileBar() {
  const { mobile } = useVisibleNav();
  if (mobile.length < 2) return null;
  return (
    <nav className="bg-card fixed inset-x-0 bottom-0 z-30 flex border-t print:hidden pb-[env(safe-area-inset-bottom)] md:hidden" aria-label={t('Lối tắt')}>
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

// Mọi trang người dùng vào được từ menu, cho ô tìm nhanh; Cấu hình liệt kê từng mục riêng.
const pagesOf = (items: Visible[], parent?: string): PageLink[] =>
  items.flatMap((item) => {
    const inner = item.children ?? item.tabs;
    if (inner?.length) return pagesOf(inner, item.label);
    return item.to === '/cau-hinh' ? [] : [{ label: item.label, parent: parent === item.label ? undefined : parent, to: item.to }];
  });

export function AppShell() {
  const [open, setOpen] = useState(false);
  const { collapsed, toggle } = useCollapsed();
  const { tree, mobile } = useVisibleNav();
  const trail = useTrail(tree);
  const crumb = useCrumb();
  return (
    <div className="md:bg-rail flex h-dvh print:block print:h-auto print:bg-transparent">
      <aside className={cn('hidden flex-none flex-col [--ring:#fff] md:flex print:hidden', collapsed ? 'w-[72px]' : 'w-[224px] xl:w-[256px]')}>
        <Brand collapsed={collapsed} />
        <NavList joined collapsed={collapsed} />
        <UserMenu collapsed={collapsed} />
      </aside>
      <div className="bg-background flex min-w-0 flex-1 flex-col md:overflow-hidden print:overflow-visible">
        <header className="flex h-14 flex-none items-center gap-2 border-b px-2 md:pr-6 md:pl-4 print:hidden">
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" aria-label={t('Mở menu')} className="md:hidden">
                <Menu className="size-5" />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="bg-rail flex w-72 flex-col gap-0 border-r-0 p-0 [--ring:#fff] [&>button]:bg-transparent! [&>button]:text-white">
              <SheetTitle className="sr-only">Menu</SheetTitle>
              <SheetDescription className="sr-only">{t('Điều hướng chính')}</SheetDescription>
              <Brand />
              <NavList onPick={() => setOpen(false)} />
              <UserMenu onPick={() => setOpen(false)} />
            </SheetContent>
          </Sheet>
          <Button variant="ghost" size="icon" aria-label={collapsed ? t('Mở rộng menu') : t('Thu gọn menu')} onClick={toggle} className="hidden md:inline-flex">
            {collapsed ? <PanelLeftOpen className="size-[18px]" /> : <PanelLeftClose className="size-[18px]" />}
          </Button>
          <div className="min-w-0 flex-1 truncate text-sm">
            {trail.length ? (
              trail.map((label, index) => (
                <span key={index} className={index < trail.length - 1 ? 'text-muted-foreground' : crumb ? 'max-md:font-medium md:text-muted-foreground' : 'font-medium'}>
                  {index ? <span className="text-muted-foreground"> / </span> : null}
                  {label}
                </span>
              ))
            ) : (
              <span className="font-semibold md:hidden">Onroll</span>
            )}
            {/* Điện thoại không đủ chỗ, tên đã có ngay ở tiêu đề trang. */}
            {crumb ? <span className="font-medium max-md:hidden"><span className="text-muted-foreground font-normal"> / </span>{crumb}</span> : null}
          </div>
          <QuickSearch pages={pagesOf(tree)} />
          <Notifications />
        </header>
        <main className={cn('min-h-0 flex-1 overflow-y-auto md:pb-0 print:overflow-visible print:pb-0', mobile.length > 1 && 'pb-16')}>
          <div className="mx-auto w-full max-w-[1360px] p-4 md:p-6 print:max-w-none print:p-0">
            <SectionTabs tree={tree} />
            <Outlet />
          </div>
        </main>
      </div>
      <MobileBar />
    </div>
  );
}
