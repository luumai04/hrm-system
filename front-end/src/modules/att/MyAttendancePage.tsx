import { CalendarCheck, ChevronRight, Clock, UserCheck, UserX } from 'lucide-react';
import { lazy, Suspense, useMemo, useState } from 'react';
import { t } from '@i18n';
import { MonthNav, WEEK_HEADERS } from '@/components/data/calendar';
import { DataBlock, KpiStrip, PageHeader, Panel } from '@/components/data/page';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/lib/auth';
import { fmtNumber, monthRange, todayText, weekdayOf } from '@/lib/format';
import { useFetch } from '@/lib/hooks';
import { cn } from '@/lib/utils';
import { MyConfirmation } from './Confirmation';
import { adjustmentParams, AttendanceStrip, DayDetailDialog, ToneLegend, toneLabels, type CalendarDay, type DayDetail } from './shared';

// Đề xuất điều chỉnh dùng form Tạo đơn từ của loại điều chỉnh, điền sẵn theo ngày đang xem.
const CreateRequest = lazy(() => import('@/modules/lvo/requests/CreateRequest').then((m) => ({ default: m.CreateRequest })));

const shiftText = (s: CalendarDay['shifts'][number]) => `${s.code} ${!s.checkIn && !s.checkOut ? (s.leaveCode ?? '–') : `${s.leaveCode ? `${s.leaveCode} ` : ''}${s.checkIn ?? '–'}–${s.checkOut ?? '–'}`}`;
const workText = (day: CalendarDay) => `${fmtNumber(day.workValue)}${day.unit === 'SHIFT' ? ` ${t('ca')}` : ''}${day.edited ? '*' : ''}`;

function DayRow({ day, onPick }: { day: CalendarDay; onPick: (date: string) => void }) {
  const lines = day.shifts.length ? day.shifts.map(shiftText) : day.plannedShifts.length ? [day.plannedShifts.join(' ')] : [];
  return (
    <li>
      <button type="button" onClick={() => onPick(day.date)} className="flex min-h-13 w-full items-center gap-3 py-1.5 text-left">
        <span className={cn('num flex w-11 flex-none flex-col items-center rounded-md py-1 text-xs leading-tight', `tone-${day.tone}`, day.future && 'opacity-60')}>
          {weekdayOf(day.date)}
          <b className="text-sm">{Number(day.date.slice(8, 10))}</b>
        </span>
        <span className="min-w-0 flex-1">
          {lines.length ? lines.map((line) => <span key={line} className={cn('num block', day.future && 'text-muted-foreground')}>{line}</span>) : <span className="text-muted-foreground">{toneLabels[day.tone]}</span>}
          {day.otHours ? <span className="num text-muted-foreground block text-xs">{t('Làm thêm giờ {otHours}h', { otHours: fmtNumber(day.otHours) })}</span> : null}
        </span>
        {day.workValue ? <span className="num flex-none font-medium">{day.unit === 'SHIFT' ? workText(day) : t('{n} công', { n: workText(day) })}</span> : null}
        <ChevronRight aria-hidden className="text-muted-foreground size-4 flex-none" />
      </button>
    </li>
  );
}

// Điện thoại: mỗi ngày một dòng, ngày gần nhất lên đầu vì nhân viên thường xem hôm nay và hôm qua.
function DayList({ days, onPick }: { days: CalendarDay[]; onPick: (date: string) => void }) {
  const past = days.filter((d) => !d.future).reverse();
  const coming = days.filter((d) => d.future);
  return (
    <div className="md:hidden">
      <ul className="divide-rule divide-y">{past.map((day) => <DayRow key={day.date} day={day} onPick={onPick} />)}</ul>
      {coming.length ? (
        <>
          <h3 className={cn('text-muted-foreground text-xs font-semibold', past.length && 'mt-3 border-t pt-3')}>{t('Sắp tới')}</h3>
          <ul className="divide-rule divide-y">{coming.map((day) => <DayRow key={day.date} day={day} onPick={onPick} />)}</ul>
        </>
      ) : null}
    </div>
  );
}

export function MonthCalendar({ days, onPick }: { days: CalendarDay[]; onPick: (date: string) => void }) {
  const offset = (new Date(`${days[0].date}T00:00:00`).getDay() + 6) % 7;
  return (
    <>
      <DayList days={days} onPick={onPick} />
      <div className="hidden grid-cols-7 gap-px md:grid">
        {WEEK_HEADERS.map((d) => (
          <div key={d} className="text-muted-foreground pb-1 text-center text-xs">{d}</div>
        ))}
        {Array.from({ length: offset }, (_, i) => <div key={i} />)}
        {days.map((day) => (
          <button key={day.date} type="button" onClick={() => onPick(day.date)} className={cn('flex min-h-20 flex-col rounded p-1.5 text-left text-xs transition-opacity hover:opacity-80', `tone-${day.tone}`, day.future && 'opacity-60')}>
            <span className="num flex justify-between font-medium">
              {Number(day.date.slice(8, 10))}
              {day.workValue ? <span>{workText(day)}</span> : null}
            </span>
            {day.shifts.length ? (
              day.shifts.map((s) => (
                <span key={s.code} className="num truncate">{shiftText(s)}</span>
              ))
            ) : (
              <span className="truncate">{day.plannedShifts.join(' ')}</span>
            )}
            {day.otHours ? <span className="num">{t('Làm thêm giờ {otHours}h', { otHours: fmtNumber(day.otHours) })}</span> : null}
          </button>
        ))}
      </div>
    </>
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
        actions={<MonthNav month={month} onChange={setMonth} />}
      />
      <div className="space-y-4">
        <MyConfirmation onPickDay={setPicked} onShowPeriod={setMonth} />
        {row ? (
          <KpiStrip
            items={[
              // Bán thời gian tính theo ca.
              ...(row.workType === 'PART_TIME'
                ? [
                    { label: t('Ca chuẩn'), value: fmtNumber(row.standardShifts), note: t('bán thời gian'), icon: CalendarCheck, tone: 'info' as const },
                    { label: t('Ca thực tế'), value: fmtNumber(row.workedShifts), note: t('gồm ca lễ, nghỉ có lương'), icon: UserCheck, tone: 'good' as const },
                  ]
                : [
                    { label: t('Công chuẩn'), value: fmtNumber(row.standard), icon: CalendarCheck, tone: 'info' as const },
                    { label: t('Công thực tế'), value: fmtNumber(row.actual), icon: UserCheck, tone: 'good' as const },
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
                {/* Danh sách theo ngày trên điện thoại đã có đủ màu trạng thái. */}
                <div className="max-md:hidden"><AttendanceStrip days={days} onPick={setPicked} /></div>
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
