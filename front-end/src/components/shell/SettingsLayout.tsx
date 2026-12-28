import { Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { t } from '@i18n';
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useAuth } from '@/lib/auth';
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
  if (!first) return <Navigate to="/" replace />;
  if (!current) return <Navigate to={first.to} replace />;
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
        <div className="sticky top-0 space-y-5">
          {groups.map((group) => (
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
        </div>
      </nav>
      <div className="min-w-0 flex-1">
        <Outlet />
      </div>
    </div>
  );
}
