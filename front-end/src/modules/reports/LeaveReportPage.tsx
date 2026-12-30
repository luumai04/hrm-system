import { CalendarCheck, CalendarOff, ChevronRight, Hourglass, TriangleAlert } from 'lucide-react';
import { Fragment, useMemo, useState } from 'react';
import { t } from '@i18n';
import { FilterBar, FilterSelect } from '@/components/data/form';
import { toOptions, WORK_TYPES } from '@/lib/labels';
import { DataBlock, Dash, EmptyBlock, KpiStrip, PageHeader, Panel, StatusBadge } from '@/components/data/page';
import { Count } from '@/components/data/bars';
import { Button } from '@/components/ui/button';
import { distinctOf, sumOf, type Dimension, type Measure } from '@/components/report/pivot';
import { ReportExplorer } from '@/components/report/ReportExplorer';
import { api } from '@/lib/api';
import { fmtDate, fmtNumber, todayText } from '@/lib/format';
import { useAction, useFetch, useOptions } from '@/lib/hooks';
import { cn } from '@/lib/utils';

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
  { key: 'days', label: t('Số ngày nghỉ'), unit: t('ngày'), digits: 1, additive: true, value: sumOf((f) => f.days) },
  { key: 'people', label: t('Số người nghỉ'), unit: t('người'), digits: 0, value: distinctOf((f) => f.employee) },
];

const AWAY_MEASURES: Measure<LeaveFact>[] = [
  { key: 'days', label: t('Số ngày'), unit: t('ngày'), digits: 1, additive: true, value: sumOf((f) => f.days) },
  { key: 'people', label: t('Số người'), unit: t('người'), digits: 0, value: distinctOf((f) => f.employee) },
];

const days = (value: number) => <Count value={value} />;

const SUMS = ['granted', 'carry', 'used', 'held', 'available'] as const;
const sumsOf = (rows: BalanceRow[]) => Object.fromEntries(SUMS.map((key) => [key, rows.reduce((sum, r) => sum + r[key], 0)])) as Record<(typeof SUMS)[number], number>;

// Dòng tổng từng phòng, bấm để mở từng người, giống báo cáo chấm công.
function BalanceTable({ rows }: { rows: BalanceRow[] }) {
  const departments = [...new Set(rows.map((r) => r.departmentName))].sort((a, b) => a.localeCompare(b, 'vi')).map((name) => [name, rows.filter((r) => r.departmentName === name)] as const);
  const [open, setOpen] = useState<Set<string>>(() => new Set(departments.length === 1 ? [departments[0][0]] : []));
  const toggle = (name: string) => setOpen((current) => (current.has(name) ? new Set([...current].filter((n) => n !== name)) : new Set([...current, name])));
  const allOpen = open.size >= departments.length;
  const cell = 'num border-rule border-b p-2 text-right whitespace-nowrap';
  // Điện thoại chỉ giữ Đã dùng và Còn lại.
  const minor = (key: string) => (key === 'used' || key === 'available' ? '' : 'max-sm:hidden');
  const heads = { granted: t('Được cấp'), carry: t('Chuyển từ năm trước'), used: t('Đã dùng'), held: t('Chờ duyệt'), available: t('Còn lại') };
  const totals = (list: BalanceRow[]) => {
    const sums = sumsOf(list);
    const expiring = list.filter((b) => b.carryExpiring).length;
    return (
      <>
        {SUMS.map((key) => <td key={key} className={cn(cell, minor(key))}>{days(sums[key])}</td>)}
        <td className={cn(cell, 'max-sm:hidden')}>{expiring ? t('{n} người sắp hết hạn', { n: expiring }) : null}</td>
      </>
    );
  };
  return (
    <Panel
      title={t('Số dư phép theo phòng ban và từng người')}
      actions={departments.length > 1 ? <Button variant="outline" size="sm" onClick={() => setOpen(new Set(allOpen ? [] : departments.map(([name]) => name)))}>{allOpen ? t('Thu gọn tất cả') : t('Mở tất cả')}</Button> : null}
    >
      {!rows.length ? <EmptyBlock>{t('Chưa có số dư phép nào trong năm này.')}</EmptyBlock> : (
        <div className="overflow-x-auto">
          <table className="w-full border-separate border-spacing-0 text-sm">
            <thead>
              <tr className="text-muted-foreground text-xs">
                <th scope="col" className="border-b p-2 text-left font-medium">{t('Nhân viên')}</th>
                {SUMS.map((key) => <th key={key} scope="col" className={cn('border-b p-2 text-right font-medium', minor(key))}>{heads[key]}</th>)}
                <th scope="col" className="border-b p-2 text-right font-medium max-sm:hidden">{t('Phép năm trước chuyển sang còn lại')}</th>
              </tr>
            </thead>
            <tbody>
              {departments.map(([name, people]) => (
                <Fragment key={name}>
                  <tr className="bg-muted/60 font-medium">
                    <th scope="row" className="border-rule border-b p-2 text-left">
                      <button type="button" className="focus-visible:ring-ring flex min-h-6 items-center gap-1.5 rounded text-left outline-none focus-visible:ring-2 max-md:min-h-11" aria-expanded={open.has(name)} onClick={() => toggle(name)}>
                        <ChevronRight aria-hidden className={cn('size-4 flex-none transition-transform duration-150', open.has(name) && 'rotate-90')} />
                        <span>{name} <span className="text-muted-foreground font-normal">{t('{people} người', { people: people.length })}</span></span>
                      </button>
                    </th>
                    {totals(people)}
                  </tr>
                  {open.has(name)
                    ? people.map((b) => (
                        <tr key={b.employeeId}>
                          <th scope="row" className="border-rule border-b p-2 text-left font-normal">
                            {b.fullName} <span className="text-muted-foreground">{b.code}</span>
                          </th>
                          {SUMS.map((key) => <td key={key} className={cn(cell, minor(key), key === 'available' && 'font-medium')}>{days(b[key])}</td>)}
                          <td className={cn(cell, 'max-sm:hidden')}>
                            {b.carryLeft ? (
                              <span className="inline-flex items-center justify-end gap-2">
                                {t('{carryLeft} đến {carryExpiry}', { carryLeft: fmtNumber(b.carryLeft), carryExpiry: fmtDate(b.carryExpiry) })}
                                {b.carryExpiring ? <StatusBadge label={t('Sắp hết hạn')} tone="warn" /> : null}
                              </span>
                            ) : <Dash />}
                          </td>
                        </tr>
                      ))
                    : null}
                </Fragment>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-muted font-semibold">
                <th scope="row" className="p-2 text-left">{t('Toàn bộ')} <span className="text-muted-foreground font-normal">{t('{people} người', { people: rows.length })}</span></th>
                {totals(rows)}
              </tr>
            </tfoot>
          </table>
        </div>
      )}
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
  const exporter = useAction(() => {
    const header = [t('Mã'), t('Họ tên'), t('Phòng ban'), t('Được cấp'), t('Chuyển từ năm trước'), t('Đã dùng'), t('Chờ duyệt'), t('Còn lại'), t('Phép năm trước chuyển sang còn lại'), t('Hạn dùng')];
    const rows = query.data!.balances.map((b) => [b.code, b.fullName, b.departmentName, b.granted, b.carry, b.used, b.held, b.available, b.carryLeft, b.carryLeft ? fmtDate(b.carryExpiry) : null]);
    return api.download('/reports/table-export', { title: t('Số dư phép'), header, rows }, `bao-cao-phep-${year}.xlsx`);
  });
  const years = [thisYear + 1, thisYear, thisYear - 1, thisYear - 2].map((y) => ({ value: String(y), label: t('Năm {y}', { y }) }));
  // Trục tháng luôn đủ 12 tháng để thấy cả tháng không ai nghỉ.
  const dimensions = useMemo<Dimension<LeaveFact>[]>(
    () => [
      { key: 'month', label: t('Tháng'), value: (f) => f.month, format: (m) => `T${Number(m.slice(5, 7))}`, time: true, domain: Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`) },
      { key: 'type', label: t('Loại đơn'), value: (f) => f.typeCode, format: (code) => [...(query.data?.facts ?? []), ...(query.data?.away.facts ?? [])].find((f) => f.typeCode === code)?.type ?? code, order: (a, b) => (SLOTS[a] ?? 99) - (SLOTS[b] ?? 99) || a.localeCompare(b) },
      { key: 'department', label: t('Phòng ban'), value: (f) => f.department },
      { key: 'employee', label: t('Nhân viên'), value: (f) => f.employee },
    ],
    [year, query.data],
  );
  return (
    <>
      <PageHeader title={t('Báo cáo phép và vắng mặt')} actions={<Button variant="outline" disabled={!query.data?.balances.length || exporter.isPending} onClick={() => exporter.mutate()}>{t('Xuất Excel')}</Button>} />
      <FilterBar>
        <FilterSelect value={year} onChange={setYear} options={years} placeholder={t('Năm')} className="w-full sm:w-36" />
        <FilterSelect value={departmentId} onChange={setDepartmentId} options={departments} placeholder={t('Tất cả phòng ban')} className="w-full sm:w-60" />
        <FilterSelect value={workType} onChange={setWorkType} options={toOptions(WORK_TYPES)} placeholder={t('Mọi loại hình')} className="w-full sm:w-44" />
      </FilterBar>
      <DataBlock query={query} rows={6}>
        {(data) => (
          <div className="space-y-4">
            <KpiStrip
              items={[
                { label: t('Phép được cấp'), value: fmtNumber(data.totals.granted), note: t('ngày, gồm điều chỉnh'), icon: CalendarCheck, tone: 'info' },
                { label: t('Đã dùng'), value: fmtNumber(data.totals.used), note: t('ngày, gồm phép năm trước chuyển sang'), icon: CalendarOff, tone: 'off' },
                { label: t('Còn lại'), value: fmtNumber(data.totals.available), note: t('ngày, đã trừ đơn chờ duyệt'), icon: Hourglass, tone: 'good' },
                { label: t('Phép năm trước chuyển sang sắp hết hạn'), value: data.totals.carryExpiring, note: t('người cần dùng sớm'), icon: TriangleAlert, tone: data.totals.carryExpiring ? 'warn' : 'good' },
              ]}
            />
            <ReportExplorer
              id="phep"
              title={t('Phép và vắng mặt')}
              facts={data.facts}
              dimensions={dimensions}
              measures={MEASURES}
              defaults={{ rows: 'month', cols: 'type', measure: 'days', agg: 'sum', kind: 'bar' }}
              colorOf={(dimension, value) => (dimension === 'type' ? (SLOTS[value] ? `var(--series-${SLOTS[value]})` : 'var(--series-other)') : null)}
              table={<BalanceTable key={`${year}-${departmentId}`} rows={data.balances} />}
            />
            <section className="space-y-2" aria-labelledby="away-title">
              <h2 id="away-title" className="font-semibold">{t('Làm việc ngoài văn phòng')}</h2>
              <ReportExplorer
                id="ngoai-van-phong"
                title={t('Làm việc ngoài văn phòng')}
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
