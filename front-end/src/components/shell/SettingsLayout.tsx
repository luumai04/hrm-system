import { Search } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { t } from '@i18n';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useAuth } from '@/lib/auth';
import { fold } from '@/lib/format';
import { cn } from '@/lib/utils';
import { SETTINGS_NAV, settingsItemOf } from './settings-nav';

function useSettingsNav() {
  const { can } = useAuth();
  return SETTINGS_NAV.map((group) => ({ ...group, items: group.items.filter((item) => item.access.some(([fn, action]) => can(fn, action))) })).filter((group) => group.items.length);
}

// Khung trang Cấu hình: menu trái theo mảng trên máy tính, ô chọn trên điện thoại.
export function SettingsLayout() {
  const groups = useSettingsNav();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const current = settingsItemOf(pathname);
  const first = groups[0]?.items[0];
  const [q, setQ] = useState('');
  const menu = useRef<HTMLDivElement>(null);
  // Mở thẳng một trang ở cuối menu thì cuộn menu tới đúng mục đó.
  useEffect(() => {
    menu.current?.querySelector('[aria-current=page]')?.scrollIntoView({ block: 'nearest' });
  }, []);
  if (!first) return <Navigate to="/" replace />;
  if (!current) return <Navigate to={first.to} replace />;
  const needle = fold(q.trim());
  const shown = groups.map((group) => ({ ...group, items: group.items.filter((item) => fold(`${group.label} ${item.label}`).includes(needle)) })).filter((group) => group.items.length);
  return (
    <div className="flex flex-col gap-5 md:flex-row md:gap-8">
      <Select value={current.to} onValueChange={(to) => navigate(to)}>
        <SelectTrigger aria-label={t('Mục cấu hình')} className="w-full md:hidden">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {groups.map((group) => (
            <SelectGroup key={group.label}>
              <SelectLabel>{group.label}</SelectLabel>
              {group.items.map((item) => (
                <SelectItem key={item.to} value={item.to}>{item.label}</SelectItem>
              ))}
            </SelectGroup>
          ))}
        </SelectContent>
      </Select>
      <nav aria-label={t('Cấu hình')} className="hidden w-52 flex-none md:block">
        <div className="sticky top-0 flex max-h-[calc(100dvh-7rem)] flex-col gap-4">
          <div className="relative">
            <Search aria-hidden className="text-muted-foreground absolute top-2 left-2.5 size-4" />
            <Input type="search" className="h-8 pl-8" placeholder={t('Tìm mục cấu hình')} aria-label={t('Tìm mục cấu hình')} value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <div ref={menu} className="-mr-2 min-h-0 flex-1 space-y-5 overflow-y-auto pr-2">
            {shown.map((group) => (
              <div key={group.label}>
                <p className="text-muted-foreground mb-1.5 px-3 text-[11px] font-semibold tracking-wide uppercase">{group.label}</p>
                <ul className="space-y-0.5">
                  {group.items.map((item) => (
                    <li key={item.to}>
                      <NavLink
                        to={item.to}
                        className={cn(
                          'flex h-8 items-center rounded-md px-3 text-[13px] transition-colors duration-150',
                          item === current ? 'bg-primary-soft text-primary font-medium' : 'text-foreground/80 hover:bg-muted hover:text-foreground',
                        )}
                      >
                        {item.label}
                      </NavLink>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
            {shown.length ? null : <p className="text-muted-foreground px-3 text-sm">{t('Không có mục phù hợp.')}</p>}
          </div>
        </div>
      </nav>
      <div className="min-w-0 flex-1">
        <Outlet />
      </div>
    </div>
  );
}
