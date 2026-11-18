import { AlertTriangle, BriefcaseBusiness, CalendarClock, CalendarOff, ChevronRight, ClipboardList, Clock, FileClock, Timer, UserCheck, UserMinus, UserPlus, Users, UserX } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { FilterSelect } from '@/components/data/form';
import { DataBlock, KpiStrip, Panel } from '@/components/data/page';
import { fmtDate, fmtNumber, monthRange, todayText } from '@/lib/format';
import { useFetch } from '@/lib/hooks';

interface Period {
  id: number;
  startDate: string;
  endDate: string;
}

interface WorkTotals {
  standard: number;
  actual: number;
  late: number;
  early: number;
  missing: number;
  absent: number;
  paidLeave: number;
  unpaidLeave: number;
  ot: number;
}

interface Headcount {
  active: number;
  official: number;
  probation: number;
  joined: number;
  left: number;
}

interface BoardData {
  from: string;
  to: string;
  people: Headcount & { before: Headcount };
  work: WorkTotals & { before: WorkTotals };
  pending: number;
  contracts: { expiring: number; expired: number };
  hiring: { openJobs: number; target: number; hired: number };
  departments: (Headcount & WorkTotals & { name: string })[];
}

function Group({ title, link, children }: { title: string; link?: { to: string; label: string }; children: ReactNode }) {
  return (
    <section aria-label={title} className="space-y-2">
      <div className="flex items-baseline justify-between gap-2">
        <h2>{title}</h2>
        {link ? (
          <Link className="text-primary inline-flex items-center gap-0.5 text-sm font-medium hover:underline" to={link.to}>
            {link.label} <ChevronRight aria-hidden className="size-4" />
          </Link>
        ) : null}
      </div>
      {children}
    </section>
  );
}

const before = (value: number) => `kỳ trước ${fmtNumber(value)}`;

// Bảng thật, cột phòng ban ghim bên trái, vì lãnh đạo xem trên điện thoại vẫn cần biết từng số là chỉ số nào.
const COLUMNS: { header: string; cell: (d: Headcount & WorkTotals) => number }[] = [
  { header: 'Nhân sự', cell: (d) => d.active },
  { header: 'Vào mới', cell: (d) => d.joined },
  { header: 'Nghỉ việc', cell: (d) => d.left },
  { header: 'Công thực tế', cell: (d) => d.actual },
  { header: 'Công chuẩn', cell: (d) => d.standard },
  { header: 'Đi muộn', cell: (d) => d.late },
  { header: 'Về sớm', cell: (d) => d.early },
  { header: 'Thiếu chấm công', cell: (d) => d.missing },
  { header: 'Vắng', cell: (d) => d.absent },
  { header: 'Nghỉ có lương', cell: (d) => d.paidLeave },
  { header: 'Không lương', cell: (d) => d.unpaidLeave },
  { header: 'OT (giờ)', cell: (d) => d.ot },
];

function DepartmentTable({ data }: { data: BoardData }) {
  const total = { ...data.people, ...data.work };
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[1040px] border-separate border-spacing-0 text-sm">
        <thead>
          <tr className="text-muted-foreground text-xs">
            <th scope="col" className="bg-card sticky left-0 z-10 border-b p-2 text-left font-medium">Phòng ban</th>
            {COLUMNS.map((c) => <th key={c.header} scope="col" className="border-b p-2 text-right font-medium">{c.header}</th>)}
          </tr>
        </thead>
        <tbody>
          {data.departments.map((d) => (
            <tr key={d.name}>
              <th scope="row" className="bg-card border-rule sticky left-0 z-10 border-b p-2 text-left font-medium">{d.name}</th>
              {COLUMNS.map((c) => <td key={c.header} className="num border-rule border-b p-2 text-right">{fmtNumber(c.cell(d))}</td>)}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" className="bg-card sticky left-0 z-10 p-2 text-left font-semibold">Toàn công ty</th>
            {COLUMNS.map((c) => <td key={c.header} className="num p-2 text-right font-semibold">{fmtNumber(c.cell(total))}</td>)}
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

function Figures({ data }: { data: BoardData }) {
  const { people, work, contracts, hiring } = data;
  return (
    <div className="space-y-6">
      <Group title="Nhân sự" link={{ to: '/nhan-vien', label: 'Nhân viên' }}>
        <KpiStrip
          items={[
            { label: 'Đang làm việc', value: people.active, note: `${people.official} chính thức, ${people.probation} thử việc`, icon: Users, tone: 'info' },
            { label: 'Vào mới', value: people.joined, note: before(people.before.joined), icon: UserPlus, tone: 'good' },
            { label: 'Nghỉ việc', value: people.left, note: before(people.before.left), icon: UserMinus, tone: 'off' },
          ]}
        />
      </Group>
      <Group title="Chấm công" link={{ to: '/cham-cong/bang-cong', label: 'Bảng công' }}>
        <KpiStrip
          items={[
            { label: 'Công thực tế', value: fmtNumber(work.actual), note: `trên ${fmtNumber(work.standard)} công chuẩn`, icon: UserCheck, tone: 'good' },
            { label: 'Đi muộn', value: work.late, note: before(work.before.late), icon: Clock, tone: 'warn' },
            { label: 'Về sớm', value: work.early, note: before(work.before.early), icon: Clock, tone: 'warn' },
            { label: 'Thiếu chấm công', value: work.missing, note: before(work.before.missing), icon: UserX, tone: 'bad' },
            { label: 'Vắng', value: work.absent, note: before(work.before.absent), icon: UserX, tone: 'bad' },
          ]}
        />
      </Group>
      <Group title="Nghỉ phép, OT" link={{ to: '/don-tu', label: 'Đơn từ' }}>
        <KpiStrip
          items={[
            { label: 'Nghỉ có lương', value: fmtNumber(work.paidLeave), note: before(work.before.paidLeave), icon: CalendarOff, tone: 'off' },
            { label: 'Nghỉ không lương', value: fmtNumber(work.unpaidLeave), note: before(work.before.unpaidLeave), icon: CalendarOff, tone: 'off' },
            { label: 'Giờ OT', value: fmtNumber(work.ot), note: before(work.before.ot), icon: Timer, tone: 'info' },
            { label: 'Đơn đang chờ duyệt', value: data.pending, icon: ClipboardList, tone: 'warn' },
          ]}
        />
      </Group>
      <Group title="Hợp đồng, tuyển dụng" link={{ to: '/hop-dong', label: 'Hợp đồng' }}>
        <KpiStrip
          items={[
            { label: 'Hợp đồng sắp hết hạn', value: contracts.expiring, icon: FileClock, tone: 'warn' },
            { label: 'Đã hết hạn', value: contracts.expired, note: 'chưa ký mới', icon: AlertTriangle, tone: 'bad' },
            { label: 'Vị trí đang tuyển', value: hiring.openJobs, icon: BriefcaseBusiness, tone: 'info' },
            { label: 'Đã tuyển', value: hiring.hired, note: `trên ${hiring.target} chỉ tiêu`, icon: UserCheck, tone: 'good' },
          ]}
        />
      </Group>
      <Panel title="Theo phòng ban"><DepartmentTable data={data} /></Panel>
    </div>
  );
}

// Phần "Số liệu công ty" của Ban giám đốc trên trang Tổng quan: số liệu theo kỳ công, so kỳ trước, chia phòng ban.
export function BoardFigures() {
  const [periodId, setPeriodId] = useState('');
  const periods = useFetch<Period[]>('/att/periods');
  const today = todayText();
  const period = periods.data?.find((p) => String(p.id) === periodId) ?? periods.data?.find((p) => p.startDate <= today && p.endDate >= today);
  const range = period ? { from: period.startDate, to: period.endDate } : monthRange(today);
  const query = useFetch<BoardData>('/home/board', range);
  const options = (periods.data ?? []).map((p) => ({ value: String(p.id), label: `${fmtDate(p.startDate)} – ${fmtDate(p.endDate)}` }));
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-muted-foreground text-sm">{`${fmtDate(range.from)} đến ${fmtDate(range.to)}${range.to >= today ? ', kỳ đang chạy, số liệu tính đến hôm nay' : ''}`}</p>
        <FilterSelect value={periodId} onChange={setPeriodId} options={options} placeholder="Kỳ hiện tại" className="w-60" />
      </div>
      <DataBlock query={query} rows={8}>{(data) => <Figures data={data} />}</DataBlock>
      <p className="text-muted-foreground flex items-center gap-1.5 text-xs">
        <CalendarClock aria-hidden className="size-4" />
        Công và OT lấy từ bảng công của nhân viên đang làm việc; kỳ đang chạy so với kỳ trước đã đủ ngày nên chỉ để tham khảo.
      </p>
    </div>
  );
}
