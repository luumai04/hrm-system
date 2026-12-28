import { ChevronRight, Clock, Timer, TriangleAlert, UserCheck, UserX } from 'lucide-react';
import { Fragment, useState } from 'react';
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
const periodLabel = (start: string) => (start.endsWith('-01') ? `${start.slice(5, 7)}/${start.slice(0, 4)}` : `Kỳ từ ${fmtDate(start)}`);

const DIMENSIONS: Dimension<AttendanceFact>[] = [
  {
    key: 'period',
    label: 'Kỳ công',
    value: (f) => f.period,
    format: periodLabel,
    time: true,
  },
  { key: 'department', label: 'Phòng ban', value: (f) => f.department },
  { key: 'employee', label: 'Nhân viên', value: (f) => f.employee },
];

const AVG = 'Trung bình mỗi người mỗi kỳ';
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
    additive('otActual', 'Làm thêm thực tế', 'giờ', (f) => f.otActual, 1),
    additive('otApproved', 'Làm thêm đã duyệt', 'giờ', (f) => f.otApproved, 1),
    additive('actual', 'Công thực tế', 'công', (f) => f.actual),
    additive('standard', 'Công chuẩn', 'công', (f) => f.standard),
    {
      key: 'workRate',
      label: 'Công / định mức',
      unit: '%',
      digits: 1,
      value: ratioOf(
        (f) => f.actual,
        (f) => f.standard,
      ),
    },
    additive('lateCount', 'Đi muộn', 'lần', (f) => f.lateCount, 0),
    additive('earlyCount', 'Về sớm', 'lần', (f) => f.earlyCount, 0),
    additive('missing', 'Thiếu chấm công', 'ca', (f) => f.missing, 0),
    additive('absentValue', 'Vắng không phép', 'công', (f) => f.absentValue),
    ...leaveTypes.map((t) => additive(`leave.${t.code}`, t.name, 'công', (f) => f.leaveByCode[t.code] ?? 0)),
    {
      key: 'people',
      label: 'Số người',
      unit: 'người',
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
    label: 'Gần chạm giới hạn',
    tone: 'warn',
    cell: 'bg-[var(--warn-bg)] text-[var(--warn-ink)]',
  },
  OVER: {
    label: 'Vượt giới hạn',
    tone: 'bad',
    cell: 'bg-[var(--bad-bg)] text-[var(--bad-ink)]',
  },
};

// Công của toàn thời gian, kèm số ca của bán thời gian nếu có.
const workAndShifts = (work: number, shifts: number) => (shifts ? `${fmtNumber(work)} · ${fmtNumber(shifts, 0)} ca` : fmtNumber(work));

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
  const perHead = (unit: string, pick: (d: Totals) => number) =>
    departments.map((d) => ({ name: d.name, value: pick(d) / d.people, text: `${fmtNumber(pick(d) / d.people, 1)}/người`, hint: `${d.name}: ${fmtNumber(pick(d), 0)} ${unit}, ${d.people} người` }));
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <DepartmentBars title="Đi muộn, về sớm theo phòng ban" note="Số lần trung bình mỗi người trong kỳ. Tổng số lần ở bảng chi tiết bên dưới." rows={perHead('lần', (d) => d.lateCount + d.earlyCount)} />
      <DepartmentBars title="Thiếu chấm công theo phòng ban" note="Số ca trung bình mỗi người trong kỳ. Tổng số ca ở bảng chi tiết bên dưới." rows={perHead('ca', (d) => d.missing)} />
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
  const totalRow = (key: string, label: string, t: Totals, name?: string) => (
    <tr key={key} className={cn('font-medium', name ? 'bg-muted/60' : 'bg-muted font-semibold')}>
      <th scope="row" colSpan={2} className="bg-muted sticky left-0 z-10 p-2 text-left whitespace-nowrap">
        {name ? (
          <button type="button" className="focus-visible:ring-ring flex min-h-6 cursor-pointer items-center gap-1.5 rounded outline-none focus-visible:ring-2" aria-expanded={open.has(name)} onClick={() => toggle(name)}>
            <ChevronRight aria-hidden className={cn('size-4 flex-none transition-transform duration-150', open.has(name) && 'rotate-90')} />
            {label} <span className="text-muted-foreground font-normal">{t.people} người</span>
          </button>
        ) : (
          <>
            {label} <span className="text-muted-foreground font-normal">{t.people} người</span>
          </>
        )}
      </th>
      <td className={cell}>{workAndShifts(t.standard, t.standardShifts)}</td>
      <td className={cell}>{workAndShifts(t.actual, t.workedShifts)}</td>
      <td className={cell}>{count(t.lateCount)}</td>
      <td className={cell}>{count(t.earlyCount)}</td>
      <td className={cell}>{count(t.missing)}</td>
      <td className={cell}>{count(t.absentValue)}</td>
      {data.leaveTypes.map((l) => (
        <td key={l.code} className={cell}>
          {count(t.leaveByCode[l.code] ?? 0)}
        </td>
      ))}
      <td className={cell}>{count(t.otApproved)}</td>
      <td className={cell}>{count(t.otActual)}</td>
      <td className={cell} colSpan={2} />
      <td className="border-rule border-b p-2 text-right whitespace-nowrap">{t.nearLimit ? `${t.nearLimit} người cần chú ý` : ''}</td>
    </tr>
  );
  return (
    <>
      {data.departments.length > 1 ? (
        <Button variant="outline" size="sm" className="mb-3" onClick={() => setOpen(new Set(allOpen ? [] : data.departments.map((d) => d.name)))}>
          {allOpen ? 'Thu gọn tất cả' : 'Mở tất cả phòng ban'}
        </Button>
      ) : null}
      <div className="overflow-x-auto">
        <table className="w-full border-separate border-spacing-0 text-sm">
          <thead>
            <tr className="text-muted-foreground text-xs">
              <th scope="col" className="bg-card sticky left-0 z-10 border-b p-2 text-left font-medium">
                Mã
              </th>
              {head('Họ tên', 'left')}
              {head('Định mức')}
              {head('Thực tế')}
              {head('Muộn')}
              {head('Sớm')}
              {head('Thiếu chấm công')}
              {head('Vắng')}
              {data.leaveTypes.map((l) => head(l.name))}
              {head('Làm thêm đã duyệt')}
              {head('Làm thêm thực tế')}
              {head(`Làm thêm tháng ${data.month.slice(5)}`)}
              {head('Làm thêm năm')}
              {head('Cảnh báo làm thêm giờ')}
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
                          {p.workType === 'PART_TIME' ? <span className="text-muted-foreground ml-1.5 text-xs">Bán thời gian</span> : null}
                        </td>
                        <td className={cell}>{p.workType === 'PART_TIME' ? `${p.standardShifts} ca` : count(p.standard)}</td>
                        <td className={cell}>{p.workType === 'PART_TIME' ? `${p.workedShifts} ca` : count(p.actual)}</td>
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
          <tfoot>{totalRow('all', 'Toàn bộ', data.total)}</tfoot>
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
        title="Báo cáo chấm công và làm thêm giờ"
        note={`${fmtDate(range.from)} đến ${fmtDate(range.to)}${running ? ', kỳ đang chạy, công tính đến hết hôm qua' : ''}`}
        actions={
          <Button variant="outline" asChild>
            <a href={`/api${withQuery('/att/report/period/export', params)}`}>Xuất Excel</a>
          </Button>
        }
      />
      <FilterBar>
        {select}
        <FilterSelect value={departmentId} onChange={setDepartmentId} options={departments} placeholder="Tất cả phòng ban" className="w-full sm:w-60" />
        <FilterSelect value={workType} onChange={setWorkType} options={toOptions(WORK_TYPES)} placeholder="Mọi loại hình" className="w-full sm:w-44" />
      </FilterBar>
      <DataBlock query={query} rows={6}>
        {(data) =>
          !data.people.length ? (
            <EmptyBlock>Không có nhân viên nào trong phạm vi bạn được xem.</EmptyBlock>
          ) : (
            <div className="space-y-4">
              <KpiStrip
                items={[
                  {
                    label: 'Công thực tế',
                    value: fmtNumber(data.total.actual),
                    note: `trên ${fmtNumber(data.total.standard)} công chuẩn${data.total.standardShifts ? `; bán thời gian ${data.total.workedShifts}/${data.total.standardShifts} ca` : ''}`,
                    icon: UserCheck,
                    tone: 'good',
                  },
                  {
                    label: 'Đi muộn, về sớm',
                    value: data.total.lateCount + data.total.earlyCount,
                    note: `${data.total.lateCount} muộn, ${data.total.earlyCount} sớm`,
                    icon: Clock,
                    tone: 'warn',
                  },
                  {
                    label: 'Thiếu chấm công',
                    value: data.total.missing,
                    note: 'ca, cần xử lý trước khi chốt kỳ',
                    icon: UserX,
                    tone: 'bad',
                  },
                  {
                    label: 'Giờ làm thêm thực tế',
                    value: fmtNumber(data.total.otActual, 1),
                    note: `${fmtNumber(data.total.otApproved, 1)} giờ đã duyệt`,
                    icon: Timer,
                    tone: 'info',
                  },
                  {
                    label: 'Gần chạm giới hạn giờ làm thêm',
                    value: data.total.nearLimit,
                    note: `từ ${data.limits.percent}% giới hạn ${data.limits.month} giờ/tháng, ${data.limits.year} giờ/năm`,
                    icon: TriangleAlert,
                    tone: data.total.nearLimit ? 'bad' : 'good',
                  },
                ]}
              />
              <ReportExplorer
                id="cham-cong"
                title="Chấm công và làm thêm giờ"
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
                    <Panel title="Chi tiết theo phòng ban và từng người">
                      <ReportTable key={data.departments.map((d) => d.name).join()} data={data} />
                      <p className="text-muted-foreground mt-3 text-xs">
                        Công tính theo ngày cho nhân viên toàn thời gian; bán thời gian tính theo ca có chấm công, ca định mức theo lịch trừ ngày lễ, có giới hạn giờ làm thêm tháng, năm riêng. Muộn, sớm, thiếu chấm công đếm theo ca. Vắng là công của ca vắng không phép đã chốt. Cột theo loại đơn là công của từng loại, gồm cả loại tính là đi làm. Làm thêm đã duyệt và làm thêm thực tế tính theo giờ trong kỳ; làm thêm giờ
                        tháng {data.month.slice(5)} và làm thêm năm là giờ làm thêm thực tế cộng dồn đến {fmtDate(data.end)} so với giới hạn trong Cấu hình chung, ô tô màu khi đạt {data.limits.percent}% giới hạn trở lên.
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
