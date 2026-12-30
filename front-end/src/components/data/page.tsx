import { AlertCircle, ArrowLeft, Inbox, type LucideIcon } from 'lucide-react';
import { useEffect, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { t } from '@i18n';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { fileUrl } from '@/lib/api';
import { setCrumb } from '@/lib/crumb';
import { initials } from '@/lib/format';
import { STATUS, type StatusCode, type Tone } from '@/lib/labels';
import { useUnsaved } from '@/lib/unsaved';
import { cn } from '@/lib/utils';

// Mũi tên quay lại của trang chi tiết: về trang trước; mở thẳng bằng đường link (chưa có trang trước) thì về danh sách gốc.
export function BackButton({ to, className }: { to: string; className?: string }) {
  const navigate = useNavigate();
  return (
    <Button variant="ghost" size="icon" aria-label={t('Quay lại')} title={t('Quay lại')} className={cn('size-8 flex-none print:hidden', className)} onClick={() => (window.history.state?.idx ? navigate(-1) : navigate(to))}>
      <ArrowLeft className="size-5" />
    </Button>
  );
}

// back: danh sách gốc của trang chi tiết; có thì hiện mũi tên quay lại bên trái tiêu đề.
// more: nút ⋯; máy tính đứng cuối hàng nút, điện thoại đứng cạnh tiêu đề để không rơi xuống một hàng riêng.
export function PageHeader({ title, note, actions, more, back }: { title: string; note?: ReactNode; actions?: ReactNode; more?: ReactNode; back?: string }) {
  // Trang chi tiết đưa tên đang xem lên cấp cuối của đường dẫn trên top bar.
  const crumb = back ? title : null;
  useEffect(() => {
    setCrumb(crumb);
    return () => setCrumb(null);
  }, [crumb]);
  return (
    <header className={cn('mb-5 flex flex-wrap items-end gap-3', more ? 'gap-x-2 max-sm:items-start' : 'justify-between')}>
      <div className={cn('flex min-w-0 items-start gap-1.5', more && 'mr-auto max-sm:flex-1')}>
        {back ? <BackButton to={back} className="-ml-2" /> : null}
        <div className="min-w-0">
          <h1>{title}</h1>
          {note ? <div className="text-muted-foreground mt-1">{note}</div> : null}
        </div>
      </div>
      {actions ? <div className={cn('flex flex-wrap items-center gap-2', more && 'max-sm:order-last max-sm:w-full')}>{actions}</div> : null}
      {more}
    </header>
  );
}

// Thanh Lưu của trang: chỉ hiện khi có thay đổi, ghim ở đáy màn hình; rời trang khi thanh còn hiện thì bị hỏi lại.
// changes: số mục đã sửa, hoặc true khi không đếm được theo mục.
export function SaveBar({ changes, busy, disabled, onSave, onReset }: { changes: number | boolean; busy: boolean; disabled?: boolean; onSave: () => void; onReset: () => void }) {
  const active = Boolean(changes);
  useUnsaved(active);
  if (!active) return null;
  return (
    <div role="region" aria-label={t('Thay đổi chưa lưu')} className="bg-card animate-in fade-in slide-in-from-bottom-2 sticky bottom-0 z-10 mt-4 flex items-center justify-end gap-2 rounded-xl border px-4 py-2.5 max-md:gap-1 max-md:px-3 shadow-md duration-150">
      <span className="mr-auto flex items-center gap-2 text-sm font-medium">
        <span aria-hidden className="bg-primary size-2 rounded-full" />
        {typeof changes === 'number' ? t('{n} thay đổi chưa lưu', { n: changes }) : t('Có thay đổi chưa lưu')}
      </span>
      <Button variant="ghost" className="max-md:px-2" disabled={busy} onClick={onReset}>{t('Bỏ thay đổi')}</Button>
      <Button disabled={busy || disabled} onClick={onSave}>{t('Lưu')}</Button>
    </div>
  );
}

// Viên trạng thái có chấm màu phía trước, để không chỉ dựa vào màu nền (ui-ux-pro-max: color-not-only).
// wrap: nhãn dài do người dùng nhập, nằm trong cột hẹp.
export function StatusBadge({ code, label, tone, wrap }: { code?: string; label?: string; tone?: Tone; wrap?: boolean }) {
  const known = code ? STATUS[code as StatusCode] : undefined;
  return (
    <span className={cn('inline-flex items-center gap-1.5 px-2.5 text-xs font-medium', wrap ? 'min-h-6 max-w-full rounded-xl py-1 break-words' : 'h-6 flex-none rounded-full whitespace-nowrap', `tone-${tone ?? known?.tone ?? 'none'}`)}>
      <span aria-hidden className="size-1.5 flex-none rounded-full bg-current opacity-70" />
      {label ?? known?.label ?? code}
    </span>
  );
}

export function Dash() {
  return <span className="text-muted-foreground">–</span>;
}

export function ErrorBlock({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="tone-bad flex items-center gap-3 rounded-xl px-4 py-3">
      <AlertCircle aria-hidden className="size-5 flex-none" />
      <span className="flex-1">{message}</span>
      {onRetry ? (
        <Button variant="outline" size="sm" onClick={onRetry}>
          {t('Thử lại')}
        </Button>
      ) : null}
    </div>
  );
}

export function EmptyBlock({ children, icon: Icon = Inbox }: { children: ReactNode; icon?: LucideIcon }) {
  return (
    <div className="text-muted-foreground flex flex-col items-center gap-2 rounded-xl border border-dashed px-4 py-8 text-center in-data-card:border-0">
      <span className="bg-muted flex size-10 items-center justify-center rounded-full">
        <Icon aria-hidden className="size-5" />
      </span>
      <div className="max-w-md">{children}</div>
    </div>
  );
}

export function LoadingRows({ rows = 5 }: { rows?: number }) {
  return (
    <div className="space-y-2" aria-busy="true" aria-label={t('Đang tải')}>
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-10 w-full rounded-lg" />
      ))}
    </div>
  );
}

// Bọc trạng thái đang tải và lỗi cho mọi khối dữ liệu.
export function DataBlock<T>({ query, rows, children }: { query: { data: T | undefined; isLoading: boolean; error: Error | null; refetch: () => unknown }; rows?: number; children: (data: T) => ReactNode }) {
  if (query.isLoading) return <LoadingRows rows={rows} />;
  if (query.error) return <ErrorBlock message={query.error.message} onRetry={() => query.refetch()} />;
  return query.data === undefined ? null : <>{children(query.data)}</>;
}

export function Panel({ title, actions, children, className }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section data-card="" className={cn('bg-card rounded-xl border p-4 shadow-xs', className)}>
      {title || actions ? (
        <div className="-mx-4 -mt-4 mb-4 flex min-h-12 items-center justify-between gap-2 border-b px-4 py-2">
          <h2>{title}</h2>
          {actions}
        </div>
      ) : null}
      {children}
    </section>
  );
}

export interface KpiItem {
  label: string;
  value: ReactNode;
  note?: ReactNode;
  icon?: LucideIcon;
  tone?: Tone;
  // Bấm ô số để lọc danh sách bên dưới; active là đang lọc theo ô này.
  onClick?: () => void;
  active?: boolean;
}

// Chia đều để không có thẻ lẻ cuối hàng; 6 thẻ thành 3 x 2.
const KPI_COLS: Record<number, string> = { 3: 'sm:grid-cols-3', 4: 'sm:grid-cols-4', 5: 'sm:grid-cols-3 xl:grid-cols-5', 6: 'sm:grid-cols-3', 8: 'sm:grid-cols-2' };

// Nhãn trên, số giữa, ghi chú dưới: số của mọi thẻ cùng hàng luôn thẳng nhau dù ghi chú dài ngắn khác nhau.
// Icon trong ô tròn màu nhạt; màu theo ý nghĩa dữ liệu (đủ, muộn, vắng...).
export function KpiStrip({ items }: { items: KpiItem[] }) {
  return (
    <div className={cn('grid grid-cols-2 gap-3 max-sm:[&>*:last-child:nth-child(odd)]:col-span-2', KPI_COLS[items.length] ?? 'sm:grid-cols-3')}>
      {items.map(({ label, value, note, icon: Icon, tone = 'info', onClick, active }) => {
        const content = (
          <>
            <span className="flex min-h-8 items-center gap-2">
              {Icon ? (
                <span className={cn('flex size-8 flex-none items-center justify-center rounded-full', `tone-${tone}`)}>
                  <Icon aria-hidden className="size-4" />
                </span>
              ) : null}
              <span className="text-muted-foreground min-w-0 text-xs font-medium">{label}</span>
            </span>
            <span className="num mt-2 block text-[22px] leading-none font-semibold whitespace-nowrap sm:text-[28px]">{value}</span>
            {note ? <span className="text-muted-foreground mt-1.5 block text-xs">{note}</span> : null}
          </>
        );
        const card = 'bg-card min-w-0 rounded-xl border p-3 shadow-xs sm:p-4';
        return onClick ? (
          <button key={label} type="button" aria-pressed={active} onClick={onClick} className={cn(card, 'hover:border-primary/40 focus-visible:ring-ring flex flex-col text-left transition-colors duration-150 outline-none focus-visible:ring-2', active && 'border-primary bg-primary-soft hover:border-primary')}>{content}</button>
        ) : (
          <div key={label} className={card}>{content}</div>
        );
      })}
    </div>
  );
}

export function KeyValues({ items }: { items: { label: string; value: ReactNode }[] }) {
  return (
    <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
      {items.map((item) => (
        <div key={item.label} className="min-w-0">
          <dt className="text-muted-foreground text-xs">{item.label}</dt>
          <dd className="mt-0.5 font-medium break-words">{item.value || <Dash />}</dd>
        </div>
      ))}
    </dl>
  );
}

// Chuyển kiểu hiển thị (Kanban, danh sách, lịch...). Dưới 640px chỉ còn icon.
export function ViewSwitch({ value, onChange, options }: { value: string; onChange: (value: string) => void; options: { value: string; label: string; icon: LucideIcon }[] }) {
  return (
    <div className="bg-muted inline-flex h-9 max-md:h-[52px] flex-none rounded-lg p-1" role="group" aria-label={t('Kiểu hiển thị')}>
      {options.map(({ value: option, label, icon: Icon }) => (
        <button
          key={option}
          type="button"
          title={label}
          aria-label={label}
          aria-pressed={value === option}
          onClick={() => onChange(option)}
          className={cn('inline-flex items-center justify-center gap-1.5 rounded-md px-2.5 max-md:min-w-11 text-sm font-medium transition-colors duration-150', value === option ? 'bg-card text-primary shadow-xs' : 'text-muted-foreground hover:text-foreground')}
        >
          <Icon aria-hidden className="size-4" />
          <span className="hidden sm:inline">{label}</span>
        </button>
      ))}
    </div>
  );
}

// Ảnh đại diện, chưa có ảnh thì hiện chữ tắt của họ tên.
export function PersonAvatar({ name, fileId, className }: { name: string; fileId?: number | null; className?: string }) {
  return fileId ? (
    <img src={fileUrl(fileId)} alt="" className={cn('size-10 flex-none rounded-full object-cover', className)} />
  ) : (
    <span aria-hidden className={cn('bg-primary-soft text-primary flex size-10 flex-none items-center justify-center rounded-full text-sm font-semibold', className)}>
      {initials(name)}
    </span>
  );
}

export function IconTitle({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <Icon aria-hidden className="text-muted-foreground size-4" />
      {children}
    </span>
  );
}
