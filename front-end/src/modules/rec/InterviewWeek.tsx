import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { t } from '@i18n';
import { DataBlock, Panel } from '@/components/data/page';
import { Button } from '@/components/ui/button';
import { fmtDate, fmtDay, fmtTime, shiftDate, todayText, weekdayOf, weekStart } from '@/lib/format';
import { useFetch } from '@/lib/hooks';
import { INTERVIEW_MODES, STATUS, type StatusCode } from '@/lib/labels';
import { cn } from '@/lib/utils';
import type { InterviewRow } from './InterviewsPage';

// F06.3: lịch tuần Thứ 2 → CN; dưới 768px thành danh sách theo ngày, bỏ ngày trống.
export function InterviewWeek({ onScore }: { onScore?: (id: number) => void }) {
  const navigate = useNavigate();
  const today = todayText();
  const [monday, setMonday] = useState(() => weekStart(today));
  const days = Array.from({ length: 7 }, (_, i) => shiftDate(monday, i));
  const query = useFetch<InterviewRow[]>('/rec/interviews', { from: monday, to: days[6] });
  return (
    <Panel
      title={t('Tuần {monday} – {days}', { monday: fmtDate(monday), days: fmtDate(days[6]) })}
      actions={
        <div className="flex items-center gap-1">
          <Button variant="outline" size="icon" className="size-8" aria-label={t('Tuần trước')} onClick={() => setMonday(shiftDate(monday, -7))}><ChevronLeft /></Button>
          <Button variant="outline" size="sm" disabled={monday === weekStart(today)} onClick={() => setMonday(weekStart(today))}>{t('Tuần này')}</Button>
          <Button variant="outline" size="icon" className="size-8" aria-label={t('Tuần sau')} onClick={() => setMonday(shiftDate(monday, 7))}><ChevronRight /></Button>
        </div>
      }
    >
      <DataBlock query={query} rows={6}>
        {(rows) => (
          <>
            {!rows.length ? <p className="text-muted-foreground mb-3 md:hidden">{t('Tuần này không có lịch phỏng vấn.')}</p> : null}
            <div className="grid gap-2 md:grid-cols-7">
              {days.map((day) => {
                const items = rows.filter((r) => r.startAt.slice(0, 10) === day).sort((a, b) => a.startAt.localeCompare(b.startAt));
                return (
                  <section key={day} className={cn('bg-muted min-h-40 rounded-lg p-1.5', !items.length && 'hidden md:block')}>
                    <h3 className={cn('mb-1.5 px-1 text-xs font-medium', day === today && 'text-[var(--accent-data)]')}>
                      {weekdayOf(day)} <span className="num">{fmtDay(day)}</span>
                    </h3>
                    <ul className="space-y-1.5">
                      {items.map((r) => (
                        <li
                          key={r.id}
                          onClick={() => navigate(`/tuyen-dung/ho-so/${r.applicationId}`)}
                          className={cn('cursor-pointer rounded-md px-2 py-1.5 text-xs', `tone-${STATUS[r.status as StatusCode]?.tone ?? 'none'}`, r.status === 'CANCELLED' && 'line-through opacity-70')}
                        >
                          <div className="num font-medium">{t('{startAt}, {durationMinutes} phút', { startAt: fmtTime(r.startAt), durationMinutes: r.durationMinutes })}</div>
                          <div className="truncate text-sm font-medium">{r.fullName}</div>
                          <div className="truncate">{r.name}, {INTERVIEW_MODES[r.mode]}</div>
                          <div className="truncate opacity-80">{r.jobTitle}</div>
                          {onScore && r.status === 'SCHEDULED' ? (
                            <button type="button" className="mt-1 underline" onClick={(e) => { e.stopPropagation(); onScore(r.id); }}>{t('Phiếu đánh giá phỏng vấn')}</button>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  </section>
                );
              })}
            </div>
          </>
        )}
      </DataBlock>
    </Panel>
  );
}
