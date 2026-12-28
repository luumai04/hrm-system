import { ChevronRight, Clock, Timer, TriangleAlert, UserCheck, UserX } from 'lucide-react';
import { Fragment, useState } from 'react';
import { t } from '@i18n';
import { distinctOf, ratioOf, sumOf, type Dimension, type Measure } from '@/components/report/pivot';
import { ReportExplorer } from '@/components/report/ReportExplorer';
import { BarRow } from '@/components/data/bars';
import { FilterSelect } from '@/components/data/form';
import { DataBlock, EmptyBlock, KpiStrip, PageHeader, Panel, StatusBadge } from '@/components/data/page';
import { Button } from '@/components/ui/button';
import { withQuery } from '@/lib/api';
import { fmtDate, fmtNumber } from '@/lib/format';
import { useFetch, useOptions } from '@/lib/hooks';
import { toOptions, WORK_TYPES } from '@/lib/labels';
import { cn } from '@/lib/utils';
import { FilterBar, usePeriodRange } from './PeriodSelect';

type Level = 'OK' | 'NEAR' | 'OVER';

interface Sums {
  // Công chỉ của toàn thời gian; bán thời gian tính theo ca (chốt 13/12/2026).
  standard: number;
  actual: number;
  standardShifts: number;
  workedShifts: number;
  lateCount: number;
  earlyCount: number;
  missing: number;
  absentValue: number;
  leaveByCode: Record<string, number>;
  otApproved: number;
  otActual: number;
}

interface Person extends Sums {
  employeeId: number;
  code: string;
  fullName: string;
  departmentName: string;
  workType: 'FULL_TIME' | 'PART_TIME';
  limitMonth: number;
  limitYear: number;
  monthHours: number;
  yearHours: number;
  level: Level;
}

interface Totals extends Sums {
  people: number;
  nearLimit: number;
}

interface PeriodReport {
  from: string;
  to: string;
  through: string;
  end: string;
  month: string;
  limits: { month: number; year: number; percent: number };
  partLimits: { month: number; year: number; percent: number };
  leaveTypes: { code: string; name: string }[];
  people: Person[];
  departments: (Totals & { name: string })[];
  total: Totals;
  facts: AttendanceFact[];
}

// Một người trong một kỳ công (cùng công thức với bảng công).
interface AttendanceFact {
  period: string;
  department: string;
  employee: string;
  standard: number;
  actual: number;
  lateCount: number;
  earlyCount: number;
  missing: number;
  absentValue: number;
  leaveByCode: Record<string, number>;
  otApproved: number;
  otActual: number;
}

// Kỳ công bắt đầu ngày 1 thì gọi theo tháng; bắt đầu ngày khác thì ghi ngày bắt đầu.
const periodLabel = (start: string) => (start.endsWith('-01') ? `${start.slice(5, 7)}/${start.slice(0, 4)}` : t('Kỳ từ {start}', { start: fmtDate(start) }));

const DIMENSIONS: Dimension<AttendanceFact>[] = [
  {
    key: 'period',
    label: t('Kỳ công'),
    value: (f) => f.period,
    format: periodLabel,
    time: true,
  },
  { key: 'department', label: t('Phòng ban'), value: (f) => f.department },
  { key: 'employee', label: t('Nhân viên'), value: (f) => f.employee },
];

const AVG = t('Trung bình mỗi người mỗi kỳ');
const additive = (key: string, label: string, unit: string, pick: (f: AttendanceFact) => number, digits = 2): Measure<AttendanceFact> => ({
  key,
  label,
  unit,
  digits,
  additive: true,
  avgLabel: AVG,
  value: sumOf(pick),
});

function measuresOf(leaveTypes: { code: string; name: string }[]): Measure<AttendanceFact>[] {
  return [
    additive('otActual', t('Làm thêm thực tế'), t('giờ'), (f) => f.otActual, 1),
    additive('otApproved', t('Làm thêm đã duyệt'), t('giờ'), (f) => f.otApproved, 1),
    additive('actual', t('Công thực tế'), t('công'), (f) => f.actual),
    additive('standard', t('Công chuẩn'), t('công'), (f) => f.standard),
    {
      key: 'workRate',
      label: t('Công / định mức'),
      unit: '%',
      digits: 1,
      value: ratioOf(
        (f) => f.actual,
        (f) => f.standard,
      ),
    },
    additive('lateCount', t('Đi muộn'), t('lần'), (f) => f.lateCount, 0),
    additive('earlyCount', t('Về sớm'), t('lần'), (f) => f.earlyCount, 0),
    additive('missing', t('Thiếu chấm công'), t('ca'), (f) => f.missing, 0),
    additive('absentValue', t('Vắng không phép'), t('công'), (f) => f.absentValue),
    ...leaveTypes.map((item) => additive(`leave.${item.code}`, t(item.name), t('công'), (f) => f.leaveByCode[item.code] ?? 0)),
    {
      key: 'people',
      label: t('Số người'),
      unit: t('người'),
      digits: 0,
      value: distinctOf((f) => f.employee),
    },
  ];
}

const cell = 'num border-rule border-b p-2 text-right whitespace-nowrap';
const count = (value: number) => (value ? fmtNumber(value) : <span className="text-muted-foreground/80">0</span>);
const LEVELS: Record<Level, { label: string; tone: 'warn' | 'bad'; cell: string } | null> = {
  OK: null,
  NEAR: {
    label: t('Gần chạm giới hạn'),
    tone: 'warn',
    cell: 'bg-[var(--warn-bg)] text-[var(--warn-ink)]',
  },
  OVER: {
    label: t('Vượt giới hạn'),
    tone: 'bad',
    cell: 'bg-[var(--bad-bg)] text-[var(--bad-ink)]',
  },
};

// Công của toàn thời gian, kèm số ca của bán thời gian nếu có.
const workAndShifts = (work: number, shifts: number) => (shifts ? `${fmtNumber(work)} · ${fmtNumber(shifts, 0)} ${t('ca')}` : fmtNumber(work));

// So sánh giữa các phòng: tính trên đầu người, vì phòng đông thì tổng số lần luôn lớn.
function DepartmentBars({ title, note, rows }: { title: string; note: string; rows: { name: string; value: number; text: string; hint: string }[] }) {
  const sorted = rows.toSorted((a, b) => b.value - a.value);
  return (
    <Panel title={title}>
      <ul className="space-y-2.5">
        {sorted.map((r) => (
          <BarRow key={r.name} label={r.name} value={r.value} max={sorted[0].value} text={r.text} hint={r.hint} />
        ))}
      </ul>
      <p className="text-muted-foreground mt-3 text-xs">{note}</p>
    </Panel>
  );
}

function DepartmentCompare({ departments }: { departments: PeriodReport['departments'] }) {
  const perHead = (unit: (n: number) => string, pick: (d: Totals) => number) =>
    departments.map((d) => ({ name: d.name, value: pick(d) / d.people, text: t('{d}/người', { d: fmtNumber(pick(d) / d.people, 1) }), hint: t('{name}: {d} {unit}, {people} người', { name: d.name, d: fmtNumber(pick(d), 0), unit: unit(pick(d)), people: d.people }) }));
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <DepartmentBars title={t('Đi muộn, về sớm theo phòng ban')} note={t('Số lần trung bình mỗi người trong kỳ. Tổng số lần ở bảng chi tiết bên dưới.')} rows={perHead((n) => (n === 1 ? t('lần@@một') : t('lần')), (d) => d.lateCount + d.earlyCount)} />
      <DepartmentBars title={t('Thiếu chấm công theo phòng ban')} note={t('Số ca trung bình mỗi người trong kỳ. Tổng số ca ở bảng chi tiết bên dưới.')} rows={perHead((n) => (n === 1 ? t('ca@@một') : t('ca')), (d) => d.missing)} />
    </div>
  );
}

function ReportTable({ data }: { data: PeriodReport }) {
  // Một phòng thì mở sẵn; nhiều phòng thì xem dòng tổng trước, bấm để mở từng người.
  const [open, setOpen] = useState<Set<string>>(() => new Set(data.departments.length === 1 ? [data.departments[0].name] : []));
  const toggle = (name: string) => setOpen((current) => (current.has(name) ? new Set([...current].filter((n) => n !== name)) : new Set([...current, name])));
  const allOpen = open.size >= data.departments.length;
  const limit = (hours: number, max: number) => (max ? `${fmtNumber(hours, 1)}/${max}` : fmtNumber(hours, 1));
  const head = (text: string, align: 'left' | 'right' = 'right') => (
    <th scope="col" className={cn('border-b p-2 font-medium whitespace-nowrap', align === 'right' ? 'text-right' : 'text-left')}>
      {text}
    </th>
  );
  // Dòng tổng của một phòng hoặc toàn công ty; cột OT tháng, năm của từng người không cộng gộp.
  const totalRow = (key: string, label: string, item: Totals, name?: string) => (
    <tr key={key} className={cn('font-medium', name ? 'bg-muted/60' : 'bg-muted font-semibold')}>
      <th scope="row" colSpan={2} className="bg-muted sticky left-0 z-10 p-2 text-left whitespace-nowrap">
        {name ? (
          <button type="button" className="focus-visible:ring-ring flex min-h-6 cursor-pointer items-center gap-1.5 rounded outline-none focus-visible:ring-2" aria-expanded={open.has(name)} onClick={() => toggle(name)}>
            <ChevronRight aria-hidden className={cn('size-4 flex-none transition-transform duration-150', open.has(name) && 'rotate-90')} />
            {label} <span className="text-muted-foreground font-normal">{t('{people} người', { people: item.people })}</span>
          </button>
        ) : (
          <>
            {label} <span className="text-muted-foreground font-normal">{t('{people} người', { people: item.people })}</span>
          </>
        )}
      </th>
      <td className={cell}>{workAndShifts(item.standard, item.standardShifts)}</td>
      <td className={cell}>{workAndShifts(item.actual, item.workedShifts)}</td>
      <td className={cell}>{count(item.lateCount)}</td>
      <td className={cell}>{count(item.earlyCount)}</td>
      <td className={cell}>{count(item.missing)}</td>
      <td className={cell}>{count(item.absentValue)}</td>
      {data.leaveTypes.map((l) => (
        <td key={l.code} className={cell}>
          {count(item.leaveByCode[l.code] ?? 0)}
        </td>
      ))}
      <td className={cell}>{count(item.otApproved)}</td>
      <td className={cell}>{count(item.otActual)}</td>
      <td className={cell} colSpan={2} />
      <td className="border-rule border-b p-2 text-right whitespace-nowrap">{item.nearLimit ? t('{nearLimit} người cần chú ý', { nearLimit: item.nearLimit }) : ''}</td>
    </tr>
  );
  return (
    <>
      {data.departments.length > 1 ? (
        <Button variant="outline" size="sm" className="mb-3" onClick={() => setOpen(new Set(allOpen ? [] : data.departments.map((d) => d.name)))}>
          {allOpen ? t('Thu gọn tất cả') : t('Mở tất cả phòng ban')}
        </Button>
      ) : null}
      <div className="overflow-x-auto">
        <table className="w-full border-separate border-spacing-0 text-sm">
          <thead>
            <tr className="text-muted-foreground text-xs">
              <th scope="col" className="bg-card sticky left-0 z-10 border-b p-2 text-left font-medium">
                {t('Mã')}
              </th>
              {head(t('Họ tên'), 'left')}
              {head(t('Định mức'))}
              {head(t('Thực tế'))}
              {head(t('Muộn'))}
              {head(t('Sớm'))}
              {head(t('Thiếu chấm công'))}
              {head(t('Vắng'))}
              {data.leaveTypes.map((l) => head(t(l.name)))}
              {head(t('Làm thêm đã duyệt'))}
              {head(t('Làm thêm thực tế'))}
              {head(t('Làm thêm tháng {month}', { month: data.month.slice(5) }))}
              {head(t('Làm thêm năm'))}
              {head(t('Cảnh báo làm thêm giờ'))}
            </tr>
          </thead>
          <tbody>
            {data.departments.map((d) => (
              <Fragment key={d.name}>
                {totalRow(`total-${d.name}`, d.name, d, d.name)}
                {data.people
                  .filter((p) => open.has(d.name) && p.departmentName === d.name)
                  .map((p) => {
                    const level = LEVELS[p.level];
                    return (
                      <tr key={p.employeeId}>
                        <th scope="row" className="bg-card border-rule sticky left-0 z-10 border-b p-2 text-left font-normal whitespace-nowrap">
                          {p.code}
                        </th>
                        <td className="border-rule border-b p-2 whitespace-nowrap">
                          {p.fullName}
                          {p.workType === 'PART_TIME' ? <span className="text-muted-foreground ml-1.5 text-xs">{t('Bán thời gian')}</span> : null}
                        </td>
                        <td className={cell}>{p.workType === 'PART_TIME' ? `${p.standardShifts} ${t('ca')}` : count(p.standard)}</td>
                        <td className={cell}>{p.workType === 'PART_TIME' ? `${p.workedShifts} ${t('ca')}` : count(p.actual)}</td>
                        <td className={cell}>{count(p.lateCount)}</td>
                        <td className={cell}>{count(p.earlyCount)}</td>
                        <td className={cell}>{count(p.missing)}</td>
                        <td className={cell}>{count(p.absentValue)}</td>
                        {data.leaveTypes.map((l) => (
                          <td key={l.code} className={cell}>
                            {count(p.leaveByCode[l.code] ?? 0)}
                          </td>
                        ))}
                        <td className={cell}>{count(p.otApproved)}</td>
                        <td className={cell}>{count(p.otActual)}</td>
                        <td className={cn(cell, level?.cell)}>{limit(p.monthHours, p.limitMonth)}</td>
                        <td className={cn(cell, level?.cell)}>{limit(p.yearHours, p.limitYear)}</td>
                        <td className="border-rule border-b p-2 text-right whitespace-nowrap">{level ? <StatusBadge label={level.label} tone={level.tone} /> : null}</td>
                      </tr>
                    );
                  })}
              </Fragment>
            ))}
          </tbody>
          <tfoot>{totalRow('all', t('Toàn bộ'), data.total)}</tfoot>
        </table>
      </div>
    </>
  );
}

// Báo cáo chấm công và OT theo kỳ: đối chiếu trước khi chốt kỳ, phát hiện người gần chạm giới hạn OT.
export function AttendanceReportPage() {
  const { range, running, select } = usePeriodRange();
  const [departmentId, setDepartmentId] = useState('');
  const [workType, setWorkType] = useState('');
  const departments = useOptions('/departments', { status: 'ACTIVE' });
  const params = { ...range, departmentId, workType };
  const query = useFetch<PeriodReport>('/att/report/period', params);
  return (
    <>
      <PageHeader
        title={t('Báo cáo chấm công và làm thêm giờ')}
        note={t('{from} đến {to}{x}', { from: fmtDate(range.from), to: fmtDate(range.to), x: running ? t(', kỳ đang chạy, công tính đến hết hôm qua') : '' })}
        actions={
          <Button variant="outline" asChild>
            <a href={`/api${withQuery('/att/report/period/export', params)}`}>{t('Xuất Excel')}</a>
          </Button>
        }
      />
      <FilterBar>
        {select}
        <FilterSelect value={departmentId} onChange={setDepartmentId} options={departments} placeholder={t('Tất cả phòng ban')} className="w-full sm:w-60" />
        <FilterSelect value={workType} onChange={setWorkType} options={toOptions(WORK_TYPES)} placeholder={t('Mọi loại hình')} className="w-full sm:w-44" />
      </FilterBar>
      <DataBlock query={query} rows={6}>
        {(data) =>
          !data.people.length ? (
            <EmptyBlock>{t('Không có nhân viên nào trong phạm vi bạn được xem.')}</EmptyBlock>
          ) : (
            <div className="space-y-4">
              <KpiStrip
                items={[
                  {
                    label: t('Công thực tế'),
                    value: fmtNumber(data.total.actual),
                    note: t('trên {standard} công chuẩn{x}', { standard: fmtNumber(data.total.standard), x: data.total.standardShifts ? t('; bán thời gian {workedShifts}/{standardShifts} ca', { workedShifts: data.total.workedShifts, standardShifts: data.total.standardShifts }) : '' }),
                    icon: UserCheck,
                    tone: 'good',
                  },
                  {
                    label: t('Đi muộn, về sớm'),
                    value: data.total.lateCount + data.total.earlyCount,
                    note: t('{lateCount} muộn, {earlyCount} sớm', { lateCount: data.total.lateCount, earlyCount: data.total.earlyCount }),
                    icon: Clock,
                    tone: 'warn',
                  },
                  {
                    label: t('Thiếu chấm công'),
                    value: data.total.missing,
                    note: t('ca, cần xử lý trước khi chốt kỳ'),
                    icon: UserX,
                    tone: 'bad',
                  },
                  {
                    label: t('Giờ làm thêm thực tế'),
                    value: fmtNumber(data.total.otActual, 1),
                    note: t('{otApproved} giờ đã duyệt', { otApproved: fmtNumber(data.total.otApproved, 1) }),
                    icon: Timer,
                    tone: 'info',
                  },
                  {
                    label: t('Gần chạm giới hạn giờ làm thêm'),
                    value: data.total.nearLimit,
                    note: t('từ {percent}% giới hạn {month} giờ/tháng, {year} giờ/năm', { percent: data.limits.percent, month: data.limits.month, year: data.limits.year }),
                    icon: TriangleAlert,
                    tone: data.total.nearLimit ? 'bad' : 'good',
                  },
                ]}
              />
              <ReportExplorer
                id="cham-cong"
                title={t('Chấm công và làm thêm giờ')}
                facts={data.facts}
                dimensions={DIMENSIONS}
                measures={measuresOf(data.leaveTypes)}
                defaults={{
                  rows: 'department',
                  cols: 'period',
                  measure: 'otActual',
                  agg: 'sum',
                  kind: 'bar',
                }}
                table={
                  <div className="space-y-4">
                    {data.departments.length > 1 ? <DepartmentCompare departments={data.departments} /> : null}
                    <Panel title={t('Chi tiết theo phòng ban và từng người')}>
                      <ReportTable key={data.departments.map((d) => d.name).join()} data={data} />
                      <p className="text-muted-foreground mt-3 text-xs">
                        {t('Công tính theo ngày cho nhân viên toàn thời gian; bán thời gian tính theo ca có chấm công, ca định mức theo lịch trừ ngày lễ, có giới hạn giờ làm thêm tháng, năm riêng. Muộn, sớm, thiếu chấm công đếm theo ca. Vắng là công của ca vắng không phép đã chốt. Cột theo loại đơn là công của từng loại, gồm cả loại tính là đi làm. Làm thêm đã duyệt và làm thêm thực tế tính theo giờ trong kỳ; làm thêm giờ tháng {month} và làm thêm năm là giờ làm thêm thực tế cộng dồn đến {end} so với giới hạn trong Cấu hình chung, ô tô màu khi đạt {percent}% giới hạn trở lên.', { month: data.month.slice(5), end: fmtDate(data.end), percent: data.limits.percent })}
                      </p>
                    </Panel>
                  </div>
                }
              />
            </div>
          )
        }
      </DataBlock>
    </>
  );
}
