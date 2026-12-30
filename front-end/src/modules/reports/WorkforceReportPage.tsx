import { ArrowLeftRight, Percent, UserMinus, UserPlus, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { t } from '@i18n';
import { BarRow, Count } from '@/components/data/bars';
import { FilterBar } from '@/components/data/form';
import { DataBlock, Dash, KpiStrip, PageHeader, Panel, StatusBadge } from '@/components/data/page';
import { DataTable } from '@/components/data/table';
import { ReportExplorer } from '@/components/report/ReportExplorer';
import { stockOf, sumOf, type Dimension, type Measure } from '@/components/report/pivot';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';
import { fmtDate, fmtNumber } from '@/lib/format';
import { useAction, useFetch } from '@/lib/hooks';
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
    label: t('Tháng'),
    value: (f) => f.month,
    format: monthLabel,
    time: true,
  },
  { key: 'department', label: t('Phòng ban'), value: (f) => f.department },
  { key: 'workType', label: t('Loại hình làm việc'), value: (f) => f.workType, format: (v) => t(v) },
  {
    key: 'employeeType',
    label: t('Loại nhân viên'),
    value: (f) => f.employeeType,
    format: (v) => t(v),
  },
  {
    key: 'tenure',
    label: t('Thâm niên'),
    value: (f) => f.tenure,
    format: (v) => t(v),
    order: (a, b) => TENURE.indexOf(a) - TENURE.indexOf(b),
  },
  { key: 'employee', label: t('Nhân viên'), value: (f) => f.employee },
];

const startOf = stockOf<WorkforceFact>((f) => f.start, 'first');
const endOf = stockOf<WorkforceFact>((f) => f.end, 'last');
const MEASURES: Measure<WorkforceFact>[] = [
  {
    key: 'end',
    label: t('Cuối kỳ'),
    unit: t('người'),
    digits: 0,
    additive: true,
    value: endOf,
  },
  {
    key: 'start',
    label: t('Đầu kỳ'),
    unit: t('người'),
    digits: 0,
    additive: true,
    value: startOf,
  },
  {
    key: 'joined',
    label: t('Vào@@nhân sự'),
    unit: t('người'),
    digits: 0,
    additive: true,
    value: sumOf((f) => f.joined),
  },
  {
    key: 'left',
    label: t('Nghỉ@@nhân sự'),
    unit: t('người'),
    digits: 0,
    additive: true,
    value: sumOf((f) => f.left),
  },
  {
    key: 'moveIn',
    label: t('Chuyển đến'),
    unit: t('lần'),
    digits: 0,
    additive: true,
    value: sumOf((f) => f.moveIn),
  },
  {
    key: 'moveOut',
    label: t('Chuyển đi'),
    unit: t('lần'),
    digits: 0,
    additive: true,
    value: sumOf((f) => f.moveOut),
  },
  {
    key: 'turnover',
    label: t('Tỷ lệ nghỉ việc'),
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
const EMPLOYEE_TYPES = { PROBATION: t('Thử việc'), OFFICIAL: t('Chính thức') };

// Tên phòng ban là dữ liệu công ty nên giữ nguyên, chỉ dịch nhãn của hệ thống.
const translated = (rows: Counted[]) => rows.map((r) => ({ ...r, label: t(r.label) }));

function Structure({ title, rows, total }: { title: string; rows: Counted[]; total: number }) {
  const max = Math.max(...rows.map((r) => r.count), 0);
  return (
    <Panel title={title}>
      <ul className="space-y-2.5">
        {rows.map((r) => (
          <BarRow key={r.label} label={r.label} value={r.count} max={max} text={`${r.count} · ${pct(total ? (r.count / total) * 100 : null)}`} hint={t('{label}: {count} người', { label: r.label, count: r.count })} />
        ))}
      </ul>
    </Panel>
  );
}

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
  const exporter = useAction(() => {
    const header = [t('Phòng ban'), t('Đầu kỳ'), t('Vào@@nhân sự'), t('Nghỉ@@nhân sự'), t('Chuyển đến'), t('Chuyển đi'), t('Cuối kỳ'), t('Tỷ lệ nghỉ việc (%)')];
    const rows = query.data!.departments.map((d) => [d.name, d.start, d.joined, d.left, d.moveIn, d.moveOut, d.end, d.turnoverRate]);
    return api.download('/reports/table-export', { title: t('Nhân sự'), header, rows }, `bao-cao-nhan-su-${range.from}-${range.to}.xlsx`);
  });
  return (
    <>
      <PageHeader title={t('Báo cáo nhân sự')} note={t('{from} đến {to}{x}', { from: fmtDate(range.from), to: fmtDate(range.to), x: running ? t(', kỳ đang chạy, tính đến hôm nay') : '' })} actions={<Button variant="outline" disabled={!query.data || exporter.isPending} onClick={() => exporter.mutate()}>{t('Xuất Excel')}</Button>} />
      <FilterBar>{select}</FilterBar>
      <DataBlock query={query} rows={6}>
        {(r) => (
          <div className="space-y-4">
            <KpiStrip
              items={[
                {
                  label: t('Nhân sự cuối kỳ'),
                  value: r.totals.end,
                  note: t('đầu kỳ {start} người', { start: r.totals.start }),
                  icon: Users,
                  tone: 'info',
                },
                {
                  label: t('Vào@@nhân sự'),
                  value: r.totals.joined,
                  note: t('người mới trong kỳ'),
                  icon: UserPlus,
                  tone: 'good',
                },
                {
                  label: t('Nghỉ@@nhân sự'),
                  value: r.totals.left,
                  note: t('người nghỉ trong kỳ'),
                  icon: UserMinus,
                  tone: 'off',
                },
                {
                  label: t('Điều chuyển@@menu'),
                  value: r.totals.transfers,
                  note: t('lần có hiệu lực trong kỳ'),
                  icon: ArrowLeftRight,
                  tone: 'info',
                },
                {
                  label: t('Tỷ lệ nghỉ việc'),
                  value: pct(r.totals.turnoverRate),
                  note: t('nghỉ / số nhân sự bình quân'),
                  icon: Percent,
                  tone: 'warn',
                },
              ]}
            />
            <ReportExplorer
              id="nhan-su"
              title={t('Nhân sự')}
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
                  <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
                    <Structure title={t('Nhân sự theo phòng ban')} rows={r.structure.departments} total={r.totals.end} />
                    <div className="space-y-4">
                      <Structure title={t('Loại hình làm việc')} rows={translated(r.structure.workTypes)} total={r.totals.end} />
                      <Structure title={t('Thâm niên')} rows={translated(r.structure.tenure)} total={r.totals.end} />
                    </div>
                  </div>
                  <Panel title={t('Biến động theo phòng ban')}>
                    <DataTable
                      rows={r.departments}
                      rowKey={(d) => d.name}
                      columns={[
                        {
                          header: t('Phòng ban'),
                          primary: true,
                          cell: (d) => d.name,
                        },
                        {
                          header: t('Đầu kỳ'),
                          align: 'right',
                          hideOnMobile: true,
                          cell: (d) => <Count value={d.start} />,
                        },
                        {
                          header: t('Vào@@nhân sự'),
                          align: 'right',
                          hideOnMobile: true,
                          cell: (d) => <Count value={d.joined} />,
                        },
                        {
                          header: t('Nghỉ@@nhân sự'),
                          align: 'right',
                          hideOnMobile: true,
                          cell: (d) => <Count value={d.left} />,
                        },
                        {
                          header: t('Chuyển đến'),
                          align: 'right',
                          hideOnMobile: true,
                          cell: (d) => <Count value={d.moveIn} />,
                        },
                        {
                          header: t('Chuyển đi'),
                          align: 'right',
                          hideOnMobile: true,
                          cell: (d) => <Count value={d.moveOut} />,
                        },
                        {
                          header: t('Cuối kỳ'),
                          align: 'right',
                          cell: (d) => (
                            <>
                              <span className="num font-medium">{d.end}</span>{' '}
                              <span className="sm:hidden">
                                {t('người, {joined} vào, {left} nghỉ', { joined: d.joined, left: d.left })}
                              </span>
                            </>
                          ),
                        },
                        {
                          header: t('Tỷ lệ nghỉ việc'),
                          align: 'right',
                          hideOnMobile: true,
                          cell: (d) => <span className={d.turnoverRate ? 'num' : 'num text-muted-foreground/80'}>{pct(d.turnoverRate)}</span>,
                        },
                      ]}
                    />
                    <p className="text-muted-foreground mt-3 text-xs">{t('Cuối kỳ = đầu kỳ + vào − nghỉ + chuyển đến − chuyển đi. Người nghỉ việc tính từ ngày sau ngày làm việc cuối.')}</p>
                  </Panel>
                  <div className="grid items-start gap-4 xl:grid-cols-2">
                    <Panel title={t('Người vào trong kỳ ({n})', { n: r.joiners.length })}>
                      <DataTable
                        rows={r.joiners}
                        rowKey={(p) => p.employeeId}
                        empty={t('Không có ai vào trong kỳ.')}
                        columns={[
                          {
                            header: t('Nhân viên'),
                            primary: true,
                            cell: (p) => <PersonLink row={p} />,
                          },
                          {
                            header: t('Phòng ban'),
                            cell: (p) => p.departmentName,
                          },
                          {
                            header: t('Loại'),
                            cell: (p) => EMPLOYEE_TYPES[p.employeeType],
                          },
                          {
                            header: t('Ngày vào'),
                            cell: (p) => <span className="num">{fmtDate(p.date)}</span>,
                          },
                        ]}
                      />
                    </Panel>
                    <Panel title={t('Người nghỉ trong kỳ ({n})', { n: r.leavers.length })}>
                      <DataTable
                        rows={r.leavers}
                        rowKey={(p) => p.employeeId}
                        empty={t('Không có ai nghỉ trong kỳ.')}
                        columns={[
                          {
                            header: t('Nhân viên'),
                            primary: true,
                            cell: (p) => <PersonLink row={p} />,
                          },
                          {
                            header: t('Phòng ban'),
                            cell: (p) => p.departmentName,
                          },
                          {
                            header: t('Ngày nghỉ'),
                            cell: (p) => <span className="num">{fmtDate(p.date)}</span>,
                          },
                          {
                            header: t('Lý do'),
                            wrap: true,
                            cell: (p) => p.reason ?? <Dash />,
                          },
                        ]}
                      />
                    </Panel>
                  </div>
                  <Panel
                    title={t('Hợp đồng và thử việc sắp hết hạn trong 90 ngày ({n})', { n: r.expiring.length })}
                    actions={
                      <Link className="text-primary text-sm font-medium hover:underline" to="/hop-dong">
                        {t('Hợp đồng@@menu')}
                      </Link>
                    }
                  >
                    <DataTable
                      rows={r.expiring}
                      rowKey={(c) => c.id}
                      empty={t('Không có hợp đồng nào sắp hết hạn.')}
                      columns={[
                        {
                          header: t('Nhân viên'),
                          primary: true,
                          cell: (c) => <PersonLink row={c} />,
                        },
                        { header: t('Phòng ban'), cell: (c) => c.departmentName },
                        {
                          header: t('Loại'),
                          cell: (c) => CONTRACT_TYPES[c.type] ?? c.type,
                        },
                        {
                          header: t('Số hợp đồng'),
                          cell: (c) => <span className="num">{c.number}</span>,
                        },
                        {
                          header: t('Hết hạn'),
                          cell: (c) => <span className="num">{fmtDate(c.endDate)}</span>,
                        },
                        {
                          header: t('Còn lại'),
                          cell: (c) => (c.status === 'EXPIRED' ? <StatusBadge label={t('Đã hết hạn {x} ngày, chưa ký mới', { x: -c.daysLeft })} tone="bad" /> : <span className="num">{t('{daysLeft} ngày', { daysLeft: c.daysLeft })}</span>),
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
