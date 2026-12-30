import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { t } from '@i18n';
import { Button } from '@/components/ui/button';
import { daysBetween, fmtDay, fmtMonth, isWeekend, monthRange, shiftDate, shiftMonth, todayText, weekdayOf, weekStart } from '@/lib/format';
import { cn } from '@/lib/utils';
import { EmptyBlock } from './page';

export const WEEK_HEADERS = [t('T2'), t('T3'), t('T4'), t('T5'), t('T6'), t('T7'), t('CN')];

// Chuyển tháng dùng chung cho mọi màn theo tháng. Giữ cả cụm trên một dòng, kể cả ở điện thoại.
export function MonthNav({ month, onChange }: { month: string; onChange: (month: string) => void }) {
  const current = monthRange(todayText()).from;
  return (
    <div className="flex items-center gap-2">
      <div className="bg-card flex h-9 max-md:h-11 items-center rounded-lg border shadow-xs">
        <Button variant="ghost" size="icon" aria-label={t('Tháng trước')} onClick={() => onChange(shiftMonth(month, -1))}><ChevronLeft /></Button>
        <span className="num w-32 text-center font-medium max-sm:w-28">{fmtMonth(month)}</span>
        <Button variant="ghost" size="icon" aria-label={t('Tháng sau')} onClick={() => onChange(shiftMonth(month, 1))}><ChevronRight /></Button>
      </div>
      <Button variant="outline" size="sm" disabled={month.slice(0, 7) === current.slice(0, 7)} onClick={() => onChange(current)}>{t('Tháng này')}</Button>
    </div>
  );
}

// Lịch tháng của những việc theo ngày (vắng mặt, đơn từ). Điện thoại hiện danh sách, chỉ những ngày có việc.
export function EventCalendar<T>({ month, itemsOf, render, moreLabel, empty }: { month: string; itemsOf: (date: string) => T[]; render: (item: T, compact: boolean) => ReactNode; moreLabel: (n: number) => string; empty: string }) {
  const { from, to } = monthRange(month);
  const start = weekStart(from);
  const days = Array.from({ length: Math.ceil((daysBetween(start, to) + 1) / 7) * 7 }, (_, i) => shiftDate(start, i));
  const busy = days.filter((date) => date >= from && date <= to && itemsOf(date).length);
  return (
    <>
      <div className="hidden grid-cols-7 gap-px overflow-hidden rounded-lg border bg-[var(--border)] md:grid">
        {WEEK_HEADERS.map((d) => <div key={d} className="bg-muted py-1.5 text-center text-xs font-semibold">{d}</div>)}
        {days.map((date) => {
          if (date < from || date > to) return <div key={date} className="bg-muted min-h-24" />;
          const items = itemsOf(date);
          return (
            <div key={date} className={cn('bg-card min-h-24 min-w-0 space-y-1 p-1.5', isWeekend(date) && 'bg-background')}>
              <div className="num text-xs font-medium">
                <span className={cn('inline-flex size-5 items-center justify-center', date === todayText() && 'bg-primary rounded-full text-white')}>{Number(date.slice(8, 10))}</span>
              </div>
              {items.slice(0, 4).map((item) => render(item, true))}
              {items.length > 4 ? <span className="text-muted-foreground block px-1 text-xs">{moreLabel(items.length - 4)}</span> : null}
            </div>
          );
        })}
      </div>
      <ul className="divide-rule divide-y md:hidden">
        {busy.map((date) => (
          <li key={date} className="space-y-1.5 py-2.5">
            <p className={cn('num font-medium', date === todayText() && 'text-primary')}>{weekdayOf(date)} {fmtDay(date)}</p>
            {itemsOf(date).map((item) => render(item, false))}
          </li>
        ))}
      </ul>
      {!busy.length ? <EmptyBlock>{empty}</EmptyBlock> : null}
    </>
  );
}
