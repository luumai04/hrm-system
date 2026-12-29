import { Check } from 'lucide-react';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { api } from '@/lib/api';
import { useAction } from '@/lib/hooks';
import { cn } from '@/lib/utils';
import { language, type Language } from '@i18n';

// Tên ngôn ngữ luôn viết bằng chính ngôn ngữ đó, không dịch.
export const LANGUAGE_OPTIONS: { value: Language; label: string }[] = [
  { value: 'vi', label: 'Tiếng Việt' },
  { value: 'en', label: 'English' },
];

// Ngôn ngữ chọn ở trang đăng nhập chỉ dùng khi chưa đăng nhập, để người dùng chung máy không đổi ngôn ngữ của nhau.
const LOGIN_KEY = 'hrm.login.language';
export const loginLanguage = (): Language => (localStorage.getItem(LOGIN_KEY) === 'en' ? 'en' : 'vi');

// Trang ứng viên trả lời thư mời theo ngôn ngữ của thư (ghi trong đường dẫn), các trang khác theo tài khoản.
export const pageLanguage = (account: Language | undefined): Language =>
  window.location.pathname.startsWith('/ung-vien/offer/') ? (new URLSearchParams(window.location.search).get('lang') === 'en' ? 'en' : 'vi') : (account ?? loginLanguage());

export function LoginLanguage() {
  return (
    <div role="group" aria-label="Ngôn ngữ / Language" className="mt-6 flex justify-center gap-1 border-t pt-4 text-sm">
      {LANGUAGE_OPTIONS.map(({ value, label }) => (
        <button
          key={value}
          type="button"
          lang={value}
          aria-pressed={value === language()}
          className={cn('rounded-md px-3 py-1.5 transition-colors duration-150', value === language() ? 'bg-primary-soft text-primary font-medium' : 'text-muted-foreground hover:text-foreground')}
          onClick={() => {
            localStorage.setItem(LOGIN_KEY, value);
            window.location.reload();
          }}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

export function AccountLanguage() {
  const change = useAction((value: Language) => api.put('/auth/language', { language: value }), { onDone: () => window.location.reload() });
  return LANGUAGE_OPTIONS.map(({ value, label }) => (
    <DropdownMenuItem key={value} lang={value} aria-current={value === language() || undefined} onSelect={() => value !== language() && change.mutate(value)}>
      <span className="flex-1">{label}</span>
      {value === language() ? <Check aria-hidden className="text-primary size-4" /> : null}
    </DropdownMenuItem>
  ));
}
