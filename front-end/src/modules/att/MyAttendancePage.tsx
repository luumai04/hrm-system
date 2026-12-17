import { CalendarCheck, ChevronLeft, ChevronRight, Clock, UserCheck, UserX } from 'lucide-react';
import { useState } from 'react';
import type { FormValues } from '@/components/data/form';
import { DataBlock, KpiStrip, PageHeader, Panel } from '@/components/data/page';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fmtMonth, monthRange, shiftMonth, todayText } from '@/lib/format';
import { useAction, useFetch } from '@/lib/hooks';
import { useRequestTypeField } from '@/lib/request-fields';
import { cn } from '@/lib/utils';
import { MyConfirmation } from './Confirmation';
import { AdjustmentDialog, AttendanceStrip, DayDetailDialog, ToneLegend, type CalendarDay, type DayDetail } from './shared';

const WEEK_HEADERS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

export function MonthCalendar({ days, onPick }: { days: CalendarDay[]; onPick: (date: string) => void }) {
  const offset = (new Date(`${days[0].date}T00:00:00`).getDay() + 6) % 7;
  return (
    <div className="overflow-x-auto">
      <div className="grid min-w-[600px] grid-cols-7 gap-px">
        {WEEK_HEADERS.map((d) => (
          <div key={d} className="text-muted-foreground pb-1 text-center text-xs">{d}</div>
        ))}
        {Array.from({ length: offset }, (_, i) => <div key={i} />)}
        {days.map((day) => (
          <button key={day.date} type="button" onClick={() => onPick(day.date)} className={cn('flex min-h-20 flex-col rounded p-1.5 text-left text-xs transition-opacity hover:opacity-80', `tone-${day.tone}`, day.future && 'opacity-60')}>
            <span className="num flex justify-between font-medium">
              {Number(day.date.slice(8, 10))}
              {day.workValue ? <span>{day.workValue}{day.unit === 'SHIFT' ? ' ca' : ''}{day.edited ? '*' : ''}</span> : null}
            </span>
            {day.shifts.length ? (
              day.shifts.map((s) => (
                <span key={s.code} className="num truncate">
                  {s.code} {s.leaveCode && !s.checkIn && !s.checkOut ? s.leaveCode : `${s.leaveCode ? `${s.leaveCode} ` : ''}${s.checkIn ?? '–'}–${s.checkOut ?? '–'}`}
                </span>
              ))
            ) : (
              <span className="truncate">{day.plannedShifts.join(' ')}</span>
            )}
            {day.otHours ? <span className="num">OT {day.otHours}h</span> : null}
          </button>
        ))}
      </div>
    </div>
  );
}

export function MyAttendancePage() {
  const { me, can } = useAuth();
  const [month, setMonth] = useState(todayText());
  const [picked, setPicked] = useState<string | null>(null);
  const [adjusting, setAdjusting] = useState<DayDetail | null>(null);
  const range = monthRange(month);
  const employeeId = me?.employeeId ?? 0;
  const query = useFetch<CalendarDay[]>(`/att/timesheet/calendar/${employeeId}`, range);
  const sheet = useFetch<{ employeeId: number; workType: 'FULL_TIME' | 'PART_TIME'; standard: number; actual: number; standardShifts: number; workedShifts: number; lateCount: number; missing: number }[]>('/att/timesheet', range);
  const row = sheet.data?.find((r) => r.employeeId === employeeId);
  const kinds = useRequestTypeField('adjustment', can('att.adjustment', 'create'));
  const send = async (v: FormValues) => {
    const { values, extra } = await kinds.split(v);
    return api.post('/att/adjustments', { ...values, extra, requestTypeId: kinds.toId(values.requestTypeId), date: adjusting?.date });
  };
  const adjust = useAction(send, {
    refresh: ['/att', '/home'],
    success: 'Đã gửi yêu cầu điều chỉnh.',
    onDone: () => {
      setAdjusting(null);
      setPicked(null);
    },
  });

  return (
    <>
      <PageHeader
        title="Công của tôi"
        actions={
          <>
            <Button variant="outline" size="icon" aria-label="Tháng trước" onClick={() => setMonth(shiftMonth(month, -1))}><ChevronLeft /></Button>
            <span className="num w-28 text-center font-medium">{fmtMonth(month)}</span>
            <Button variant="outline" size="icon" aria-label="Tháng sau" onClick={() => setMonth(shiftMonth(month, 1))}><ChevronRight /></Button>
          </>
        }
      />
      <div className="space-y-4">
        <MyConfirmation onPickDay={setPicked} onShowPeriod={setMonth} />
        {row ? (
          <KpiStrip
            items={[
              // Bán thời gian tính theo ca có chấm công.
              ...(row.workType === 'PART_TIME'
                ? [
                    { label: 'Ca chuẩn', value: row.standardShifts, note: 'bán thời gian', icon: CalendarCheck, tone: 'info' as const },
                    { label: 'Ca thực tế', value: row.workedShifts, note: 'ca có chấm công', icon: UserCheck, tone: 'good' as const },
                  ]
                : [
                    { label: 'Công chuẩn', value: row.standard, icon: CalendarCheck, tone: 'info' as const },
                    { label: 'Công thực tế', value: row.actual, icon: UserCheck, tone: 'good' as const },
                  ]),
              { label: 'Đi muộn', value: row.lateCount, note: 'lần', icon: Clock, tone: 'warn' },
              { label: 'Thiếu chấm công', value: row.missing, note: 'ca', icon: UserX, tone: 'bad' },
            ]}
          />
        ) : null}
        <Panel>
          <DataBlock query={query} rows={6}>
            {(days) => (
              <div className="space-y-3">
                <AttendanceStrip days={days} onPick={setPicked} />
                <MonthCalendar days={days} onPick={setPicked} />
                <ToneLegend />
              </div>
            )}
          </DataBlock>
        </Panel>
      </div>
      <DayDetailDialog
        employeeId={employeeId}
        date={picked}
        onClose={() => setPicked(null)}
        actions={(detail) =>
          can('att.adjustment', 'create') && detail.shifts.length ? (
            <Button className="w-full" variant="outline" onClick={() => setAdjusting(detail)}>Đề xuất điều chỉnh</Button>
          ) : null
        }
      />
      <AdjustmentDialog requestType={kinds} detail={adjusting} title="Đề xuất điều chỉnh chấm công" submitLabel="Gửi" busy={adjust.isPending} onClose={() => setAdjusting(null)} onSubmit={(v) => adjust.mutate(v)} />
    </>
  );
}
