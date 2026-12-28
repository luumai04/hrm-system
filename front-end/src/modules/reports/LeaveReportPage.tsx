import { CalendarCheck, CalendarOff, Hourglass, TriangleAlert } from 'lucide-react';
import { useMemo, useState } from 'react';
import { FilterSelect } from '@/components/data/form';
import { toOptions, WORK_TYPES } from '@/lib/labels';
import { DataBlock, KpiStrip, PageHeader, Panel, StatusBadge } from '@/components/data/page';
import { Count } from '@/components/data/bars';
import { DataTable } from '@/components/data/table';
import { distinctOf, sumOf, type Dimension, type Measure } from '@/components/report/pivot';
import { ReportExplorer } from '@/components/report/ReportExplorer';
import { fmtDate, fmtNumber, todayText } from '@/lib/format';
import { useFetch, useOptions } from '@/lib/hooks';
import { FilterBar } from './PeriodSelect';

interface BalanceRow {
  employeeId: number;
  code: string;
  fullName: string;
  departmentName: string;
  granted: number;
  carry: number;
  used: number;
  held: number;
  available: number;
  carryLeft: number;
  carryExpiry: string | null;
  carryExpiring: boolean;
}

// Một người, một tháng, một loại đơn (Onsite tính theo ngày làm việc).
interface LeaveFact {
  month: string;
  typeCode: string;
  type: string;
  department: string;
  employee: string;
  days: number;
}

interface LeaveReport {
  year: number;
  balances: BalanceRow[];
  totals: { granted: number; used: number; available: number; carryExpiring: number };
  facts: LeaveFact[];
  // Làm việc ngoài văn phòng: loại tính là đi làm (làm từ xa, đào tạo...) và Onsite, không tính là nghỉ.
  away: { facts: LeaveFact[] };
}

// Màu đi theo loại đơn, không theo thứ hạng: lọc phòng ban làm mất một loại thì các loại còn lại giữ màu.
// Thứ tự ô theo bảng màu đã kiểm tra (index.css); loại do HR thêm dùng màu xám "khác".
const SLOTS: Record<string, number> = { P: 1, KL: 2, VR: 3, OM: 4, WFH: 5, DT: 6, HN: 7, ONSITE: 8 };

const MEASURES: Measure<LeaveFact>[] = [
  { key: 'days', label: 'Số ngày nghỉ', unit: 'ngày', digits: 1, additive: true, value: sumOf((f) => f.days) },
  { key: 'people', label: 'Số người nghỉ', unit: 'người', digits: 0, value: distinctOf((f) => f.employee) },
];

const AWAY_MEASURES: Measure<LeaveFact>[] = [
  { key: 'days', label: 'Số ngày', unit: 'ngày', digits: 1, additive: true, value: sumOf((f) => f.days) },
  { key: 'people', label: 'Số người', unit: 'người', digits: 0, value: distinctOf((f) => f.employee) },
];

const days = (value: number) => <Count value={value} />;

function BalanceTable({ rows }: { rows: BalanceRow[] }) {
  return (
    <Panel title="Số dư phép từng người">
      <DataTable
        rows={rows}
        rowKey={(b) => b.employeeId}
        empty="Chưa có số dư phép nào trong năm này."
        columns={[
          {
            header: 'Nhân viên',
            primary: true,
            cell: (b) => (
              <>
                {b.fullName} <span className="text-muted-foreground">{b.code}</span>
              </>
            ),
          },
          { header: 'Phòng ban', cell: (b) => b.departmentName },
          { header: 'Được cấp', align: 'right', hideOnMobile: true, cell: (b) => days(b.granted) },
          { header: 'Chuyển từ năm trước', align: 'right', hideOnMobile: true, cell: (b) => days(b.carry) },
          { header: 'Đã dùng', align: 'right', hideOnMobile: true, cell: (b) => days(b.used) },
          { header: 'Chờ duyệt', align: 'right', hideOnMobile: true, cell: (b) => days(b.held) },
          {
            header: 'Còn lại',
            align: 'right',
            cell: (b) => (
              <>
                <span className="sm:hidden">Còn </span>
                <span className="num font-medium">{fmtNumber(b.available)}</span>
                <span className="sm:hidden"> ngày, đã dùng {fmtNumber(b.used)}</span>
              </>
            ),
          },
          {
            header: 'Phép năm trước chuyển sang còn lại',
            align: 'right',
            hideOnMobile: true,
            cell: (b) =>
              b.carryLeft ? (
                <span className="inline-flex items-center justify-end gap-2">
                  <span className="num">
                    {fmtNumber(b.carryLeft)} đến {fmtDate(b.carryExpiry)}
                  </span>
                  {b.carryExpiring ? <StatusBadge label="Sắp hết hạn" tone="warn" /> : null}
                </span>
              ) : (
                <span className="text-muted-foreground">–</span>
              ),
          },
        ]}
      />
    </Panel>
  );
}

// Báo cáo phép và vắng mặt theo năm: tránh dồn phép, nhận ra mùa cao điểm nghỉ.
export function LeaveReportPage() {
  const thisYear = Number(todayText().slice(0, 4));
  const [year, setYear] = useState(String(thisYear));
  const [departmentId, setDepartmentId] = useState('');
  const [workType, setWorkType] = useState('');
  const departments = useOptions('/departments', { status: 'ACTIVE' });
  const query = useFetch<LeaveReport>('/lvo/report/leave', { year, departmentId, workType });
  const years = [thisYear + 1, thisYear, thisYear - 1, thisYear - 2].map((y) => ({ value: String(y), label: `Năm ${y}` }));
  // Trục tháng luôn đủ 12 tháng để thấy cả tháng không ai nghỉ.
  const dimensions = useMemo<Dimension<LeaveFact>[]>(
    () => [
      { key: 'month', label: 'Tháng', value: (f) => f.month, format: (m) => `T${Number(m.slice(5, 7))}`, time: true, domain: Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`) },
      { key: 'type', label: 'Loại đơn', value: (f) => f.typeCode, format: (code) => [...(query.data?.facts ?? []), ...(query.data?.away.facts ?? [])].find((f) => f.typeCode === code)?.type ?? code, order: (a, b) => (SLOTS[a] ?? 99) - (SLOTS[b] ?? 99) || a.localeCompare(b) },
      { key: 'department', label: 'Phòng ban', value: (f) => f.department },
      { key: 'employee', label: 'Nhân viên', value: (f) => f.employee },
    ],
    [year, query.data],
  );
  return (
    <>
      <PageHeader title="Báo cáo phép và vắng mặt" note="Số ngày nghỉ đã duyệt theo tháng và số dư phép từng người. Làm từ xa, đào tạo, công tác xem ở mục Làm việc ngoài văn phòng." />
      <FilterBar>
        <FilterSelect value={year} onChange={setYear} options={years} placeholder="Năm" className="w-full sm:w-36" />
        <FilterSelect value={departmentId} onChange={setDepartmentId} options={departments} placeholder="Tất cả phòng ban" className="w-full sm:w-60" />
        <FilterSelect value={workType} onChange={setWorkType} options={toOptions(WORK_TYPES)} placeholder="Mọi loại hình" className="w-full sm:w-44" />
      </FilterBar>
      <DataBlock query={query} rows={6}>
        {(data) => (
          <div className="space-y-4">
            <KpiStrip
              items={[
                { label: 'Phép được cấp', value: fmtNumber(data.totals.granted), note: 'ngày, gồm điều chỉnh', icon: CalendarCheck, tone: 'info' },
                { label: 'Đã dùng', value: fmtNumber(data.totals.used), note: 'ngày, gồm phép năm trước chuyển sang', icon: CalendarOff, tone: 'off' },
                { label: 'Còn lại', value: fmtNumber(data.totals.available), note: 'ngày, đã trừ đơn chờ duyệt', icon: Hourglass, tone: 'good' },
                { label: 'Phép năm trước chuyển sang sắp hết hạn', value: data.totals.carryExpiring, note: 'người cần dùng sớm', icon: TriangleAlert, tone: data.totals.carryExpiring ? 'warn' : 'good' },
              ]}
            />
            <ReportExplorer
              id="phep"
              title="Phép và vắng mặt"
              facts={data.facts}
              dimensions={dimensions}
              measures={MEASURES}
              defaults={{ mode: 'chart', rows: 'month', cols: 'type', measure: 'days', agg: 'sum', kind: 'bar' }}
              colorOf={(dimension, value) => (dimension === 'type' ? (SLOTS[value] ? `var(--series-${SLOTS[value]})` : 'var(--series-other)') : null)}
              table={<BalanceTable rows={data.balances} />}
            />
            <section className="space-y-2" aria-labelledby="away-title">
              <h2 id="away-title" className="font-semibold">Làm việc ngoài văn phòng</h2>
              <p className="text-muted-foreground text-sm">Ngày làm từ xa, đào tạo, hội nghị và công tác đã duyệt; công tác tính theo ngày làm việc của từng người.</p>
              <ReportExplorer
                id="ngoai-van-phong"
                title="Làm việc ngoài văn phòng"
                facts={data.away.facts}
                dimensions={dimensions}
                measures={AWAY_MEASURES}
                modes={['chart', 'pivot']}
                defaults={{ mode: 'chart', rows: 'month', cols: 'type', measure: 'days', agg: 'sum', kind: 'bar' }}
                colorOf={(dimension, value) => (dimension === 'type' ? (SLOTS[value] ? `var(--series-${SLOTS[value]})` : 'var(--series-other)') : null)}
                table={null}
              />
            </section>
          </div>
        )}
      </DataBlock>
    </>
  );
}
