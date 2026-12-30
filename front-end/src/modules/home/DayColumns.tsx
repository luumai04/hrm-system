import { useState, type ReactNode } from 'react';
import { fmtDate, fmtDay, weekdayOf } from '@/lib/format';
import { cn } from '@/lib/utils';

export interface DayColumn {
  date: string;
  // Các phần xếp chồng từ gốc cột lên; không có phần nào thì ngày đó để trống.
  parts: { key: string; color: string; value: number }[];
  // Câu đọc cho trình đọc màn hình và nội dung hiện khi rê chuột.
  summary: string;
  tip: ReactNode;
}

// Nằm cạnh cột đang xem, luôn ở trong khung vẽ để không tràn mép trên điện thoại.
function DayTooltip({ day, index, count }: { day: DayColumn; index: number; count: number }) {
  const beside = index >= count / 2 ? `${(index / count) * 100}% - 12.25rem` : `${((index + 1) / count) * 100}% + 0.25rem`;
  return (
    <div role="tooltip" className="bg-popover text-popover-foreground pointer-events-none absolute top-0 z-20 w-48 rounded-lg border p-2.5 text-xs shadow-md" style={{ left: `clamp(0px, ${beside}, 100% - 12rem)` }}>
      <p className="mb-1 font-medium">{weekdayOf(day.date)}, {fmtDate(day.date)}</p>
      {day.tip}
    </div>
  );
}

// Biểu đồ cột theo ngày của trang Tổng quan, ngày cuối là hôm nay. ticks: các vạch chia cách đều, vạch cuối là đỉnh trục.
// Vùng vẽ cao ít nhất 13rem và tự cao thêm để lấp khung khi cột bên cạnh dài hơn; bottom-9 là chỗ của nhãn ngày.
export function DayColumns({ days, ticks }: { days: DayColumn[]; ticks: number[] }) {
  const top = ticks.at(-1)!;
  const [active, setActive] = useState<string | null>(null);
  const activeIndex = days.findIndex((d) => d.date === active && d.parts.length);
  return (
    <figure className="flex flex-1 flex-col">
      <div className="flex flex-1 gap-2">
        <div aria-hidden className="num text-muted-foreground relative mb-9 w-7 flex-none text-right text-[11px]">
          {ticks.map((v) => (
            <span key={v} className="absolute right-0 translate-y-1/2 leading-none" style={{ bottom: `${(v / top) * 100}%` }}>{v}</span>
          ))}
        </div>
        <div className="relative flex min-w-0 flex-1 flex-col">
          <div aria-hidden className="absolute inset-x-0 top-0 bottom-9">
            {ticks.map((v) => <span key={v} className="border-rule absolute inset-x-0 border-t" style={{ bottom: `${(v / top) * 100}%` }} />)}
          </div>
          <ol className="relative flex flex-1">
            {days.map((day, index) => {
              const total = day.parts.reduce((sum, p) => sum + p.value, 0);
              const isToday = index === days.length - 1;
              return (
                <li
                  key={day.date}
                  tabIndex={day.parts.length ? 0 : undefined}
                  aria-label={`${weekdayOf(day.date)} ${fmtDate(day.date)}: ${day.summary}`}
                  onMouseEnter={() => setActive(day.date)}
                  onMouseLeave={() => setActive(null)}
                  onFocus={() => setActive(day.date)}
                  onBlur={() => setActive(null)}
                  className="flex min-w-0 flex-1 flex-col rounded-md"
                >
                  <div className={cn('relative min-h-52 flex-1 transition-colors duration-150', index === activeIndex && 'bg-muted/70')}>
                    <div className="absolute inset-x-0 bottom-0 mx-auto flex w-[62%] max-w-9 flex-col-reverse gap-[2px]" style={{ height: `${(total / top) * 100}%` }}>
                      {day.parts.map((p) => <span key={p.key} className="min-h-[3px] last:rounded-t-[4px]" style={{ flex: `${p.value} 1 0`, background: p.color }} />)}
                    </div>
                  </div>
                  <span aria-hidden className={cn('block h-9 flex-none pt-2 text-center text-[11px] leading-tight', isToday ? 'text-primary font-semibold' : 'text-muted-foreground')}>
                    <span className="block">{weekdayOf(day.date)}</span>
                    <span className="num block"><span className="xl:hidden">{day.date.slice(8)}</span><span className="hidden xl:inline">{fmtDay(day.date)}</span></span>
                  </span>
                </li>
              );
            })}
          </ol>
          {activeIndex >= 0 ? <DayTooltip day={days[activeIndex]} index={activeIndex} count={days.length} /> : null}
        </div>
      </div>
    </figure>
  );
}
