import { ArrowLeftRight, Percent, UserMinus, UserPlus, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { BarRow } from '@/components/data/bars';
import { DataBlock, Dash, KpiStrip, PageHeader, Panel, StatusBadge } from '@/components/data/page';
import { DataTable } from '@/components/data/table';
import { ReportExplorer } from '@/components/report/ReportExplorer';
import { stockOf, sumOf, type Dimension, type Measure } from '@/components/report/pivot';
import { fmtDate, fmtNumber } from '@/lib/format';
import { useFetch } from '@/lib/hooks';
import { CONTRACT_TYPES } from '@/lib/labels';
import { usePeriodRange } from './PeriodSelect';

interface Counted {
  label: string;
  count: number;
}

interface PersonRow {
  employeeId: number;
  code: string;
  fullName: string;
  departmentName: string;
  employeeType: 'PROBATION' | 'OFFICIAL';
  date: string;
}

interface WorkforceReport {
  from: string;
  to: string;
  end: string;
  totals: {
    start: number;
    end: number;
    joined: number;
    left: number;
    transfers: number;
    turnoverRate: number | null;
  };
  departments: {
    name: string;
    start: number;
    end: number;
    joined: number;
    left: number;
    moveIn: number;
    moveOut: number;
    turnoverRate: number | null;
  }[];
  structure: {
    departments: Counted[];
    workTypes: Counted[];
    tenure: Counted[];
  };
  joiners: PersonRow[];
  leavers: (PersonRow & { reason: string | null })[];
  facts: WorkforceFact[];
  expiring: {
    id: number;
    number: string;
    type: string;
    status: string;
    employeeId: number;
    code: string;
    fullName: string;
    departmentName: string;
    endDate: string;
    daysLeft: number;
  }[];
}

// Một người ở một phòng ban trong một tháng; các cột số là 0 hoặc 1 (xem back-end WorkforceFact).
interface WorkforceFact {
  month: string;
  department: string;
  employee: string;
  workType: string;
  employeeType: string;
  tenure: string;
  start: number;
  end: number;
  joined: number;
  left: number;
  moveIn: number;
  moveOut: number;
}

const TENURE = ['Dưới 1 năm', '1 đến dưới 3 năm', '3 đến dưới 5 năm', 'Từ 5 năm'];
export const monthLabel = (month: string) => `${month.slice(5, 7)}/${month.slice(0, 4)}`;

const DIMENSIONS: Dimension<WorkforceFact>[] = [
  {
    key: 'month',
    label: 'Tháng',
    value: (f) => f.month,
    format: monthLabel,
    time: true,
  },
  { key: 'department', label: 'Phòng ban', value: (f) => f.department },
  { key: 'workType', label: 'Full-time, Part-time', value: (f) => f.workType },
  {
    key: 'employeeType',
    label: 'Loại nhân viên',
    value: (f) => f.employeeType,
  },
  {
    key: 'tenure',
    label: 'Thâm niên',
    value: (f) => f.tenure,
    order: (a, b) => TENURE.indexOf(a) - TENURE.indexOf(b),
  },
  { key: 'employee', label: 'Nhân viên', value: (f) => f.employee },
];

const startOf = stockOf<WorkforceFact>((f) => f.start, 'first');
const endOf = stockOf<WorkforceFact>((f) => f.end, 'last');
const MEASURES: Measure<WorkforceFact>[] = [
  {
    key: 'end',
    label: 'Cuối kỳ',
    unit: 'người',
    digits: 0,
    additive: true,
    value: endOf,
  },
  {
    key: 'start',
    label: 'Đầu kỳ',
    unit: 'người',
    digits: 0,
    additive: true,
    value: startOf,
  },
  {
    key: 'joined',
    label: 'Vào',
    unit: 'người',
    digits: 0,
    additive: true,
    value: sumOf((f) => f.joined),
  },
  {
    key: 'left',
    label: 'Nghỉ',
    unit: 'người',
    digits: 0,
    additive: true,
    value: sumOf((f) => f.left),
  },
  {
    key: 'moveIn',
    label: 'Chuyển đến',
    unit: 'lần',
    digits: 0,
    additive: true,
    value: sumOf((f) => f.moveIn),
  },
  {
    key: 'moveOut',
    label: 'Chuyển đi',
    unit: 'lần',
    digits: 0,
    additive: true,
    value: sumOf((f) => f.moveOut),
  },
  {
    key: 'turnover',
    label: 'Tỷ lệ nghỉ việc',
    unit: '%',
    digits: 1,
    // Nghỉ / quân số bình quân (đầu + cuối) / 2, cùng công thức với bảng theo phòng ban.
    value: (facts, agg, ctx) => {
      const average = (startOf(facts, agg, ctx) + endOf(facts, agg, ctx)) / 2;
      return average ? Math.round((facts.reduce((sum, f) => sum + f.left, 0) / average) * 1000) / 10 : null;
    },
  },
];

const pct = (value: number | null) => (value === null ? '–' : `${fmtNumber(value, 1)}%`);
const EMPLOYEE_TYPES = { PROBATION: 'Thử việc', OFFICIAL: 'Chính thức' };

function Structure({ title, rows, total }: { title: string; rows: Counted[]; total: number }) {
  const max = Math.max(...rows.map((r) => r.count), 0);
  return (
    <Panel title={title}>
      <ul className="space-y-2.5">
        {rows.map((r) => (
          <BarRow key={r.label} label={r.label} value={r.count} max={max} text={`${r.count} · ${pct(total ? (r.count / total) * 100 : null)}`} hint={`${r.label}: ${r.count} người`} />
        ))}
      </ul>
    </Panel>
  );
}

const number = (value: number) => <span className="num">{value}</span>;

function PersonLink({ row }: { row: { employeeId: number; fullName: string; code: string } }) {
  return (
    <Link className="text-primary hover:underline" to={`/nhan-vien/${row.employeeId}`}>
      {row.fullName} <span className="text-muted-foreground">{row.code}</span>
    </Link>
  );
}

// Báo cáo nhân sự theo kỳ công: quy mô, biến động, cơ cấu và hợp đồng (HR, Ban giám đốc).
export function WorkforceReportPage() {
  const { range, running, select } = usePeriodRange();
  const query = useFetch<WorkforceReport>('/reports/workforce', range);
  return (
    <>
      <PageHeader title="Báo cáo nhân sự" note={`${fmtDate(range.from)} đến ${fmtDate(range.to)}${running ? ', kỳ đang chạy, tính đến hôm nay' : ''}`} />
      <div className="mb-4">{select}</div>
      <DataBlock query={query} rows={6}>
        {(r) => (
          <div className="space-y-4">
            <KpiStrip
              items={[
                {
                  label: 'Đầu kỳ',
                  value: r.totals.start,
                  icon: Users,
                  tone: 'info',
                },
                {
                  label: 'Vào',
                  value: r.totals.joined,
                  icon: UserPlus,
                  tone: 'good',
                },
                {
                  label: 'Nghỉ',
                  value: r.totals.left,
                  icon: UserMinus,
                  tone: 'off',
                },
                {
                  label: 'Điều chuyển',
                  value: r.totals.transfers,
                  note: 'lần có hiệu lực trong kỳ',
                  icon: ArrowLeftRight,
                  tone: 'info',
                },
                {
                  label: 'Cuối kỳ',
                  value: r.totals.end,
                  note: 'đầu kỳ + vào − nghỉ',
                  icon: Users,
                  tone: 'info',
                },
                {
                  label: 'Tỷ lệ nghỉ việc',
                  value: pct(r.totals.turnoverRate),
                  note: 'nghỉ / quân số bình quân',
                  icon: Percent,
                  tone: 'warn',
                },
              ]}
            />
            <ReportExplorer
              id="nhan-su"
              title="Nhân sự"
              facts={r.facts}
              dimensions={DIMENSIONS}
              measures={MEASURES}
              defaults={{
                rows: 'department',
                cols: 'month',
                measure: 'end',
                agg: 'sum',
                kind: 'bar',
              }}
              table={
                <div className="space-y-4">
                  <Panel title="Biến động theo phòng ban">
                    <DataTable
                      rows={r.departments}
                      rowKey={(d) => d.name}
                      columns={[
                        {
                          header: 'Phòng ban',
                          primary: true,
                          cell: (d) => d.name,
                        },
                        {
                          header: 'Đầu kỳ',
                          align: 'right',
                          cell: (d) => number(d.start),
                        },
                        {
                          header: 'Vào',
                          align: 'right',
                          cell: (d) => number(d.joined),
                        },
                        {
                          header: 'Nghỉ',
                          align: 'right',
                          cell: (d) => number(d.left),
                        },
                        {
                          header: 'Chuyển đến',
                          align: 'right',
                          cell: (d) => number(d.moveIn),
                        },
                        {
                          header: 'Chuyển đi',
                          align: 'right',
                          cell: (d) => number(d.moveOut),
                        },
                        {
                          header: 'Cuối kỳ',
                          align: 'right',
                          cell: (d) => <span className="num font-medium">{d.end}</span>,
                        },
                        {
                          header: 'Tỷ lệ nghỉ việc',
                          align: 'right',
                          cell: (d) => <span className="num">{pct(d.turnoverRate)}</span>,
                        },
                      ]}
                    />
                    <p className="text-muted-foreground mt-3 text-xs">Cuối kỳ = đầu kỳ + vào − nghỉ + chuyển đến − chuyển đi. Người nghỉ việc tính từ ngày sau ngày làm việc cuối.</p>
                  </Panel>
                  <div className="grid gap-4 lg:grid-cols-3">
                    <Structure title="Cơ cấu theo phòng ban" rows={r.structure.departments} total={r.totals.end} />
                    <Structure title="Full-time, Part-time" rows={r.structure.workTypes} total={r.totals.end} />
                    <Structure title="Cơ cấu thâm niên" rows={r.structure.tenure} total={r.totals.end} />
                  </div>
                  <div className="space-y-4">
                    <Panel title={`Người vào trong kỳ (${r.joiners.length})`}>
                      <DataTable
                        rows={r.joiners}
                        rowKey={(p) => p.employeeId}
                        empty="Không có ai vào trong kỳ."
                        columns={[
                          {
                            header: 'Nhân viên',
                            primary: true,
                            cell: (p) => <PersonLink row={p} />,
                          },
                          {
                            header: 'Phòng ban',
                            cell: (p) => p.departmentName,
                          },
                          {
                            header: 'Loại',
                            cell: (p) => EMPLOYEE_TYPES[p.employeeType],
                          },
                          {
                            header: 'Ngày vào',
                            cell: (p) => <span className="num">{fmtDate(p.date)}</span>,
                          },
                        ]}
                      />
                    </Panel>
                    <Panel title={`Người nghỉ trong kỳ (${r.leavers.length})`}>
                      <DataTable
                        rows={r.leavers}
                        rowKey={(p) => p.employeeId}
                        empty="Không có ai nghỉ trong kỳ."
                        columns={[
                          {
                            header: 'Nhân viên',
                            primary: true,
                            cell: (p) => <PersonLink row={p} />,
                          },
                          {
                            header: 'Phòng ban',
                            cell: (p) => p.departmentName,
                          },
                          {
                            header: 'Ngày nghỉ',
                            cell: (p) => <span className="num">{fmtDate(p.date)}</span>,
                          },
                          {
                            header: 'Lý do',
                            wrap: true,
                            cell: (p) => p.reason ?? <Dash />,
                          },
                        ]}
                      />
                    </Panel>
                  </div>
                  <Panel
                    title={`Hợp đồng và thử việc sắp hết hạn trong 90 ngày (${r.expiring.length})`}
                    actions={
                      <Link className="text-primary text-sm font-medium hover:underline" to="/hop-dong">
                        Hợp đồng
                      </Link>
                    }
                  >
                    <DataTable
                      rows={r.expiring}
                      rowKey={(c) => c.id}
                      empty="Không có hợp đồng nào sắp hết hạn."
                      columns={[
                        {
                          header: 'Nhân viên',
                          primary: true,
                          cell: (c) => <PersonLink row={c} />,
                        },
                        { header: 'Phòng ban', cell: (c) => c.departmentName },
                        {
                          header: 'Loại',
                          cell: (c) => CONTRACT_TYPES[c.type] ?? c.type,
                        },
                        {
                          header: 'Số hợp đồng',
                          cell: (c) => <span className="num">{c.number}</span>,
                        },
                        {
                          header: 'Hết hạn',
                          cell: (c) => <span className="num">{fmtDate(c.endDate)}</span>,
                        },
                        {
                          header: 'Còn lại',
                          cell: (c) => (c.status === 'EXPIRED' ? <StatusBadge label={`Đã hết hạn ${-c.daysLeft} ngày, chưa ký mới`} tone="bad" /> : <span className="num">{c.daysLeft} ngày</span>),
                        },
                      ]}
                    />
                  </Panel>
                </div>
              }
            />
          </div>
        )}
      </DataBlock>
    </>
  );
}
