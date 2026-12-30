import { CalendarCheck, ChevronLeft, ChevronRight, Clock, UserCheck, UserX } from 'lucide-react';
import { lazy, Suspense, useMemo, useState } from 'react';
import { t } from '@i18n';
import { DataBlock, KpiStrip, PageHeader, Panel } from '@/components/data/page';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/lib/auth';
import { fmtMonth, monthRange, shiftMonth, todayText } from '@/lib/format';
import { useFetch } from '@/lib/hooks';
import { cn } from '@/lib/utils';
import { MyConfirmation } from './Confirmation';
import { adjustmentParams, AttendanceStrip, DayDetailDialog, ToneLegend, type CalendarDay, type DayDetail } from './shared';

// Đề xuất điều chỉnh dùng form Tạo đơn từ của loại điều chỉnh, điền sẵn theo ngày đang xem.
const CreateRequest = lazy(() => import('@/modules/lvo/requests/CreateRequest').then((m) => ({ default: m.CreateRequest })));

const WEEK_HEADERS = [t('T2'), t('T3'), t('T4'), t('T5'), t('T6'), t('T7'), t('CN')];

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
              {day.workValue ? <span>{day.workValue}{day.unit === 'SHIFT' ? ` ${t('ca')}` : ''}{day.edited ? '*' : ''}</span> : null}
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
            {day.otHours ? <span className="num">{t('Làm thêm giờ {otHours}h', { otHours: day.otHours })}</span> : null}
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
  // Giữ nguyên tham chiếu để form không bị điền lại đè lên chỗ người dùng đang nhập.
  const preset = useMemo(() => (adjusting ? { base: 'adjustment', params: adjustmentParams(adjusting) } : undefined), [adjusting]);

  return (
    <>
      <PageHeader
        title={t('Công của tôi')}
        actions={
          <>
            <Button variant="outline" size="icon" aria-label={t('Tháng trước')} onClick={() => setMonth(shiftMonth(month, -1))}><ChevronLeft /></Button>
            <span className="num w-28 text-center font-medium">{fmtMonth(month)}</span>
            <Button variant="outline" size="icon" aria-label={t('Tháng sau')} onClick={() => setMonth(shiftMonth(month, 1))}><ChevronRight /></Button>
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
                    { label: t('Ca chuẩn'), value: row.standardShifts, note: t('bán thời gian'), icon: CalendarCheck, tone: 'info' as const },
                    { label: t('Ca thực tế'), value: row.workedShifts, note: t('gồm ca lễ, nghỉ có lương'), icon: UserCheck, tone: 'good' as const },
                  ]
                : [
                    { label: t('Công chuẩn'), value: row.standard, icon: CalendarCheck, tone: 'info' as const },
                    { label: t('Công thực tế'), value: row.actual, icon: UserCheck, tone: 'good' as const },
                  ]),
              { label: t('Đi muộn'), value: row.lateCount, note: row.lateCount === 1 ? t('lần@@một') : t('lần'), icon: Clock, tone: 'warn' },
              { label: t('Thiếu chấm công'), value: row.missing, note: row.missing === 1 ? t('ca@@một') : t('ca'), icon: UserX, tone: 'bad' },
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
            <Button className="w-full" variant="outline" onClick={() => setAdjusting(detail)}>{t('Đề xuất điều chỉnh')}</Button>
          ) : null
        }
      />
      {adjusting ? (
        <Suspense fallback={null}>
          <CreateRequest
            open
            title={t('Đề xuất điều chỉnh chấm công')}
            preset={preset}
            onOpenChange={(open) => {
              if (open) return;
              setAdjusting(null);
              setPicked(null);
            }}
          />
        </Suspense>
      ) : null}
    </>
  );
}
