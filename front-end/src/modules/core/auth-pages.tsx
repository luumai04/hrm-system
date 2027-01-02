import { CalendarDays, Fingerprint, Users } from 'lucide-react';
import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { language, t } from '@i18n';
import { LoginLanguage } from '@/components/shell/language';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { api } from '@/lib/api';
import { useAuth, type Me } from '@/lib/auth';
import { useAction } from '@/lib/hooks';

const PASSWORD_HELP = t('Tối thiểu 8 ký tự, gồm chữ hoa, chữ thường và số.');

const HIGHLIGHTS = [
  { icon: Fingerprint, text: t('Chấm công GPS, xem dải công cả tháng ngay trên điện thoại') },
  { icon: CalendarDays, text: t('Nghỉ phép, làm thêm giờ, công tác gửi và duyệt trong một chạm') },
  { icon: Users, text: t('Hồ sơ nhân viên, sơ đồ tổ chức và tuyển dụng ở một nơi') },
];

// Màn rộng: cột trái giới thiệu, cột phải form; điện thoại chỉ còn form.
function AuthCard({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <main className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <aside className="bg-rail relative hidden flex-col justify-between overflow-hidden p-10 text-white lg:flex">
        <div className="flex items-center gap-2.5">
          <span className="text-rail flex size-9 items-center justify-center rounded-lg bg-white text-sm font-bold">On</span>
          <span className="text-lg font-semibold">Onroll</span>
        </div>
        <div className="max-w-md">
          <p className="text-3xl leading-tight font-bold">{t('Quản lý nhân sự gọn nhẹ cho doanh nghiệp Việt.')}</p>
          <ul className="mt-8 space-y-4">
            {HIGHLIGHTS.map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-start gap-3">
                <span className="flex size-9 flex-none items-center justify-center rounded-lg bg-rail-raised">
                  <Icon aria-hidden className="size-5" />
                </span>
                <span className="pt-1.5 text-rail-foreground">{text}</span>
              </li>
            ))}
          </ul>
        </div>
        <p className="text-sm text-rail-muted">{t('Chấm công, nghỉ phép, công tác, tuyển dụng.')}</p>
      </aside>
      <div className="flex items-center justify-center p-4 sm:p-8">
        <div className="bg-card w-full max-w-sm rounded-2xl border p-6 shadow-sm sm:p-8">
          <div className="mb-6 flex items-center gap-2 lg:hidden">
            <span className="bg-rail flex size-8 items-center justify-center rounded-lg text-xs font-bold text-white">On</span>
            <span className="font-semibold">Onroll</span>
          </div>
          <h1>{title}</h1>
          {note ? <p className="text-muted-foreground mt-1">{note}</p> : null}
          <div className="mt-6">{children}</div>
          <LoginLanguage />
        </div>
      </div>
    </main>
  );
}

function Field({ label, type = 'text', value, onChange, help, autoComplete }: { label: string; type?: string; value: string; onChange: (v: string) => void; help?: string; autoComplete?: string }) {
  const id = label.replaceAll(' ', '-');
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} type={type} value={value} autoComplete={autoComplete} aria-describedby={help ? `${id}-help` : undefined} onChange={(e) => onChange(e.target.value)} required />
      {help ? <p id={`${id}-help`} className="text-muted-foreground text-xs">{help}</p> : null}
    </div>
  );
}

export function LoginPage() {
  const { me, refresh } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const login = useAction(() => api.post('/auth/login', { email, password }), {
    onDone: async (user: Me) => {
      const target = (location.state as { from?: string } | null)?.from ?? '/';
      // Tài khoản dùng ngôn ngữ khác trang đăng nhập thì tải lại trang theo tài khoản.
      if (user.language !== language()) return window.location.replace(target);
      await refresh();
      navigate(target, { replace: true });
    },
  });
  if (me) return <Navigate to="/" replace />;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    login.mutate();
  };
  return (
    <AuthCard title={t('Đăng nhập')}>
      <form onSubmit={submit} className="space-y-4">
        <Field label={t('Email công ty')} type="email" value={email} onChange={setEmail} autoComplete="username" />
        <Field label={t('Mật khẩu')} type="password" value={password} onChange={setPassword} autoComplete="current-password" />
        <Button type="submit" className="h-10 w-full" disabled={login.isPending}>
          {t('Đăng nhập')}
        </Button>
        <Link to="/quen-mat-khau" className="text-primary block text-center text-sm font-medium underline-offset-2 hover:underline">
          {t('Quên mật khẩu')}
        </Link>
      </form>
    </AuthCard>
  );
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const send = useAction(() => api.post('/auth/forgot-password', { email }), { onDone: () => setSent(true) });
  return (
    <AuthCard title={t('Quên mật khẩu')}>
      {sent ? (
        <p>{t('Nếu email có trong hệ thống, đường dẫn đặt lại mật khẩu sẽ được gửi tới hộp thư của bạn.')}</p>
      ) : (
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            send.mutate();
          }}
        >
          <Field label={t('Email công ty')} type="email" value={email} onChange={setEmail} />
          <Button type="submit" className="w-full" disabled={send.isPending}>
            {t('Gửi đường dẫn đặt lại')}
          </Button>
        </form>
      )}
      <Link to="/dang-nhap" className="text-muted-foreground mt-3 block text-center hover:underline">
        {t('Quay lại đăng nhập')}
      </Link>
    </AuthCard>
  );
}

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const reset = useAction(() => api.post('/auth/reset-password', { token: params.get('token'), newPassword: password }), {
    success: t('Đã đặt lại mật khẩu.'),
    onDone: () => navigate('/dang-nhap'),
  });
  return (
    <AuthCard title={t('Đặt lại mật khẩu')}>
      <form
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          reset.mutate();
        }}
      >
        <Field label={t('Mật khẩu mới')} type="password" value={password} onChange={setPassword} help={PASSWORD_HELP} autoComplete="new-password" />
        <Button type="submit" className="w-full" disabled={reset.isPending}>
          {t('Lưu mật khẩu')}
        </Button>
      </form>
    </AuthCard>
  );
}

export function ChangePasswordPage() {
  const { me, refresh } = useAuth();
  const navigate = useNavigate();
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const change = useAction(() => api.post('/auth/change-password', { oldPassword, newPassword }), {
    success: t('Đã đổi mật khẩu.'),
    onDone: async () => {
      await refresh();
      navigate('/', { replace: true });
    },
  });
  return (
    <AuthCard title={t('Đổi mật khẩu')} note={me?.mustChangePassword ? t('Bạn cần đổi mật khẩu tạm trước khi dùng hệ thống.') : undefined}>
      <form
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          change.mutate();
        }}
      >
        <Field label={t('Mật khẩu hiện tại')} type="password" value={oldPassword} onChange={setOldPassword} autoComplete="current-password" />
        <Field label={t('Mật khẩu mới')} type="password" value={newPassword} onChange={setNewPassword} help={PASSWORD_HELP} autoComplete="new-password" />
        <Button type="submit" className="w-full" disabled={change.isPending}>
          {t('Lưu mật khẩu')}
        </Button>
      </form>
    </AuthCard>
  );
}
