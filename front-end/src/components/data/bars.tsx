import { fmtNumber } from '@/lib/format';
import { cn } from '@/lib/utils';

// Số trong bảng báo cáo: số 0 nhạt hơn để số khác 0 nổi lên.
export function Count({ value, digits, strong }: { value: number; digits?: number; strong?: boolean }) {
  return <span className={cn('num', value ? strong && 'font-medium' : 'text-muted-foreground/80')}>{fmtNumber(value, digits)}</span>;
}

// Thanh ngang một màu, mọi thanh chung một gốc; số liệu ở đầu thanh, chữ dùng màu chữ (không dùng màu thanh).
export function BarRow({ label, value, max, text, hint }: { label: string; value: number; max: number; text: string; hint: string }) {
  const width = max ? Math.max((value / max) * 100, value ? 1.5 : 0) : 0;
  return (
    <li className="grid grid-cols-[minmax(0,7.5rem)_minmax(0,1fr)] items-center gap-3 sm:grid-cols-[10rem_minmax(0,1fr)]" title={hint}>
      <span className="truncate text-sm">{label}</span>
      <span className="flex items-center gap-2">
        <span className="bg-muted relative h-5 flex-1 rounded-r">
          <span className="bg-primary absolute inset-y-0 left-0 rounded-r-[4px]" style={{ width: `${width}%` }} />
        </span>
        <span className="num w-24 flex-none text-right text-sm">{text}</span>
      </span>
    </li>
  );
}
