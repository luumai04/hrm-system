import { Link, useNavigate } from 'react-router-dom';
import { t } from '@i18n';
import { DataBlock, Panel, StatusBadge } from '@/components/data/page';
import { useAuth } from '@/lib/auth';
import { fmtDay, fmtNumber, monthRange, shiftDate, todayText, weekdayOf } from '@/lib/format';
import { useFetch } from '@/lib/hooks';
import { cn } from '@/lib/utils';
import { AttendanceStrip, ToneLegend, toneLabels, type CalendarDay } from '@/modules/att/shared';
import { keyOf, useRequests } from '@/modules/lvo/requests/model';
import { DayColumns, type DayColumn } from './DayColumns';
import { MoreLink } from './blocks';

const useCalendar = (employeeId: number, from: string, to: string) => useFetch<CalendarDay[]>(`/att/timesheet/calendar/${employeeId}`, { from, to });

// Công tháng này ở dạng gọn, dùng cho vai trò quản lý; nhân viên xem MyMonthPanel.
export function MonthPanel({ employeeId }: { employeeId: number }) {
  const { from, to } = monthRange(todayText());
  const query = useCalendar(employeeId, from, to);
  return (
    <Panel title={t('Công tháng này')} actions={<MoreLink to="/cham-cong/cua-toi" />}>
      <DataBlock query={query} rows={1}>{(days) => <MonthStrip days={days} />}</DataBlock>
    </Panel>
  );
}

function MonthStrip({ days }: { days: CalendarDay[] }) {
  const navigate = useNavigate();
  return (
    <div className="space-y-3">
      <AttendanceStrip days={days} onPick={() => navigate('/cham-cong/cua-toi')} />
      <ToneLegend />
    </div>
  );
}

const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
// Giờ có mặt: từ lượt chấm vào đến lượt chấm ra của từng ca; ca thiếu một đầu thì không tính được.
export const presentHours = (shifts: Pick<CalendarDay['shifts'][number], 'checkIn' | 'checkOut'>[]) =>
  shifts.reduce((sum, s) => sum + (s.checkIn && s.checkOut ? Math.max(0, minutesOf(s.checkOut) - minutesOf(s.checkIn)) : 0), 0) / 60;

// Cùng màu với biểu đồ Tình hình chấm công của quản lý.
const HOUR_GROUPS = [
  { label: t('Đúng giờ'), color: 'var(--series-1)' },
  { label: t('Đi muộn, về sớm'), color: 'var(--series-3)' },
  { label: t('Thiếu chấm công'), color: 'var(--series-8)' },
];
const colorOf = (day: CalendarDay) => HOUR_GROUPS[day.tone === 'warn' ? 1 : day.tone === 'bad' ? 2 : 0].color;

function hourColumn(day: CalendarDay): DayColumn {
  const hours = presentHours(day.shifts);
  const text = t('{hours} giờ có mặt', { hours: fmtNumber(hours, 1) });
  const status = day.tone === 'none' ? '' : toneLabels[day.tone];
  return {
    date: day.date,
    parts: hours ? [{ key: 'hours', color: colorOf(day), value: hours }] : [],
    summary: hours ? [text, status].filter(Boolean).join(', ') : t('không có giờ có mặt'),
    tip: (
      <>
        <p className="num">{text}</p>
        {status ? <p>{status}</p> : null}
        {day.shifts.map((s) => <p key={s.code} className="text-muted-foreground num">{s.code} {s.checkIn ?? '–'}–{s.checkOut ?? '–'}</p>)}
        {day.otHours ? <p className="text-muted-foreground num">{t('Làm thêm giờ {otHours} giờ', { otHours: fmtNumber(day.otHours, 1) })}</p> : null}
      </>
    ),
  };
}

interface SheetRow {
  employeeId: number;
  workType: 'FULL_TIME' | 'PART_TIME';
  standard: number;
  actual: number;
  standardShifts: number;
  workedShifts: number;
}

// Công tháng này của nhân viên: 4 số, dải ngày công, giờ có mặt 14 ngày. Số công lấy cùng nguồn với trang Công của tôi.
export function MyMonthPanel({ employeeId }: { employeeId: number }) {
  const today = todayText();
  const month = monthRange(today);
  const firstDay = shiftDate(today, -13);
  const query = useCalendar(employeeId, firstDay < month.from ? firstDay : month.from, month.to);
  const sheet = useFetch<SheetRow[]>('/att/timesheet', month);
  const row = sheet.data?.find((r) => r.employeeId === employeeId);
  const partTime = row?.workType === 'PART_TIME';
  return (
    <Panel className="flex flex-col lg:max-h-[46rem] lg:flex-1" title={t('Công tháng này')} actions={<MoreLink to="/cham-cong/cua-toi" />}>
      <DataBlock query={query} rows={6}>
        {(all) => {
          const days = all.filter((d) => d.date >= month.from);
          const recent = all.filter((d) => d.date >= firstDay && d.date <= today);
          const peak = Math.max(...recent.map((d) => presentHours(d.shifts)));
          const figures = [
            { label: partTime ? t('Ca đã làm') : t('Ngày công'), value: row ? fmtNumber(partTime ? row.workedShifts : row.actual) : '–', of: row ? fmtNumber(partTime ? row.standardShifts : row.standard) : null },
            { label: t('Ngày đi muộn, về sớm'), value: days.filter((d) => d.tone === 'warn').length },
            { label: t('Ngày thiếu chấm công, vắng'), value: days.filter((d) => d.tone === 'bad').length },
            { label: t('Giờ làm thêm'), value: fmtNumber(days.reduce((sum, d) => sum + d.otHours, 0), 1) },
          ];
          return (
            <>
              <dl className="mb-4 grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-4">
                {figures.map((f) => (
                  <div key={f.label} className="flex flex-col justify-between">
                    <dt className="text-muted-foreground text-xs">{f.label}</dt>
                    <dd className="num mt-1 text-[22px] leading-none font-semibold">
                      {f.value}
                      {f.of ? <span className="text-muted-foreground text-sm leading-none font-normal"> / {f.of}</span> : null}
                    </dd>
                  </div>
                ))}
              </dl>
              <MonthStrip days={days} />
              {peak ? (
                <div className="mt-6 flex flex-1 flex-col">
                  <div className="text-muted-foreground mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs">
                    <p>{t('Giờ có mặt mỗi ngày, 14 ngày gần nhất')}</p>
                    <ul className="flex flex-wrap gap-x-3 gap-y-1">
                      {HOUR_GROUPS.map((g) => (
                        <li key={g.label} className="flex items-center gap-1.5"><span aria-hidden className="size-2.5 rounded-[3px]" style={{ background: g.color }} />{g.label}</li>
                      ))}
                    </ul>
                  </div>
                  <DayColumns days={recent.map(hourColumn)} ticks={[0, 1, 2, 3, 4].map((i) => (([8, 12, 16, 20].find((item) => item >= peak) ?? 24) / 4) * i)} />
                </div>
              ) : null}
            </>
          );
        }}
      </DataBlock>
    </Panel>
  );
}

// Bảy ngày tính từ hôm nay: giờ làm theo lịch, ngày nghỉ, đơn đã duyệt phủ ngày đó.
export function UpcomingPanel({ employeeId }: { employeeId: number }) {
  const today = todayText();
  const query = useCalendar(employeeId, today, shiftDate(today, 6));
  const requests = useRequests();
  const away = (date: string) => requests.data?.find((r) => r.employeeId === employeeId && r.status === 'APPROVED' && (r.kind === 'leave' || r.kind === 'onsite') && r.dates.includes(date));
  return (
    <Panel title={t('Lịch 7 ngày tới')}>
      <DataBlock query={query} rows={2}>
        {(days) => (
          <ol className="divide-rule -my-2 divide-y">
            {days.map((day) => {
              const request = away(day.date);
              const off = day.type === 'HOLIDAY' ? t('Lễ') : day.type === 'WORK' || day.type === 'MAKEUP' ? t('Không có ca') : t('Nghỉ');
              const isToday = day.date === today;
              return (
                <li key={day.date} className={cn('flex items-baseline justify-between gap-3 py-2 text-sm', isToday && 'text-primary font-semibold')}>
                  <span className="flex-none">{isToday ? t('Hôm nay') : weekdayOf(day.date)} <span className="num">{fmtDay(day.date)}</span></span>
                  <span className={cn('min-w-0 text-right', !day.plannedTime && !request && 'text-muted-foreground')}>
                    {request ? <span className="block truncate font-medium">{request.title}</span> : null}
                    {day.plannedTime ? <span className="num">{day.plannedTime.start}–{day.plannedTime.end}</span> : request ? null : off}
                  </span>
                </li>
              );
            })}
          </ol>
        )}
      </DataBlock>
    </Panel>
  );
}

export function MyRequestsPanel() {
  const { me } = useAuth();
  const query = useRequests();
  return (
    <Panel title={t('Đơn của tôi')} actions={<MoreLink to="/don-tu?xem=cua-toi" />}>
      <DataBlock query={query} rows={3}>
        {(all) => {
          const mine = all.filter((r) => r.employeeId === me?.employeeId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 4);
          if (!mine.length) return <p className="text-muted-foreground text-sm">{t('Bạn chưa gửi đơn nào.')}</p>;
          return (
            <ul className="divide-rule -my-2 divide-y">
              {mine.map((r) => (
                <li key={keyOf(r)}>
                  <Link to={`/don-tu?xem=cua-toi&don=${keyOf(r)}`} className="group flex items-center gap-3 py-2.5">
                    <span className="min-w-0 flex-1">
                      <span className="group-hover:text-primary block truncate text-sm font-medium transition-colors duration-150">{r.title}</span>
                      <span className="text-muted-foreground block truncate text-xs">{r.when}</span>
                    </span>
                    <StatusBadge code={r.status} />
                  </Link>
                </li>
              ))}
            </ul>
          );
        }}
      </DataBlock>
    </Panel>
  );
}
