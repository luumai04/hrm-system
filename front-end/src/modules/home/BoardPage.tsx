import { ArrowDown, ArrowUp, BriefcaseBusiness, CalendarClock, ClipboardList, FileClock, Minus, Timer, UserCheck, UserMinus, Users, UserX, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { DataBlock, KpiStrip, Panel } from '@/components/data/page';
import type { Dimension, Measure } from '@/components/report/pivot';
import { ReportExplorer } from '@/components/report/ReportExplorer';
import { fmtDate, fmtNumber } from '@/lib/format';
import { useFetch } from '@/lib/hooks';
import { cn } from '@/lib/utils';
import { usePeriod } from '../reports/PeriodSelect';

interface Figures {
  headcount: number;
  turnoverRate: number | null;
  workRate: number | null;
  absenceRate: number | null;
  otPerPerson: number | null;
  openJobs: number;
  contractsExpiring: number;
  overdue: number;
}

interface BoardData {
  from: string;
  to: string;
  running: boolean;
  through: string | null;
  previous: { from: string; to: string };
  company: Figures & { before: Pick<Figures, 'headcount' | 'turnoverRate' | 'workRate' | 'absenceRate' | 'otPerPerson'> };
  departments: (Figures & { name: string })[];
  pending: number;
  expiredContracts: number;
}

const pct = (value: number | null) => (value === null ? '–' : `${fmtNumber(value, 1)}%`);
const hours = (value: number | null) => (value === null ? '–' : fmtNumber(value, 1));

// Chiều tốt của chỉ số: tăng là tốt, giảm là tốt, hoặc chỉ để tham khảo. Màu đi kèm mũi tên và số nên không chỉ dựa vào màu.
type Better = 'up' | 'down' | 'none';

function Delta({ value, before, better, unit }: { value: number | null; before: number | null; better: Better; unit: string }) {
  if (value === null || before === null) return <span>chưa có số kỳ trước</span>;
  const change = Math.round((value - before) * 100) / 100;
  const Icon = change > 0 ? ArrowUp : change < 0 ? ArrowDown : Minus;
  const good = better === 'none' || change === 0 ? null : change > 0 === (better === 'up');
  return (
    <span className="inline-flex flex-wrap items-center gap-x-1.5">
      <span className={cn('inline-flex items-center gap-0.5 font-medium', good === null ? 'text-muted-foreground' : good ? 'text-[var(--good-ink)]' : 'text-[var(--bad-ink)]')}>
        <Icon aria-hidden className="size-3.5" />
        {change === 0 ? 'Không đổi' : `${change > 0 ? '+' : '−'}${fmtNumber(Math.abs(change), 1)}${unit}`}
      </span>
      <span>kỳ trước {unit === '%' ? pct(before) : fmtNumber(before, 1)}</span>
    </span>
  );
}

type Tone = 'info' | 'good' | 'warn' | 'bad' | 'off';

function Indicators({ data }: { data: BoardData }) {
  const { company: c } = data;
  const b = c.before;
  const item = (label: string, value: string | number, icon: LucideIcon, tone: Tone, note: ReactNode) => ({ label, value, icon, tone, note });
  return (
    <KpiStrip
      items={[
        item('Tổng nhân sự', c.headcount, Users, 'info', <Delta value={c.headcount} before={b.headcount} better="none" unit="" />),
        item('Tỷ lệ nghỉ việc', pct(c.turnoverRate), UserMinus, 'off', <Delta value={c.turnoverRate} before={b.turnoverRate} better="down" unit="%" />),
        item('Công / định mức', pct(c.workRate), UserCheck, 'good', <Delta value={c.workRate} before={b.workRate} better="up" unit="%" />),
        item('OT bình quân (giờ/người)', hours(c.otPerPerson), Timer, 'info', <Delta value={c.otPerPerson} before={b.otPerPerson} better="none" unit="" />),
        item('Tỷ lệ vắng', pct(c.absenceRate), UserX, 'bad', <Delta value={c.absenceRate} before={b.absenceRate} better="down" unit="%" />),
        item('Vị trí đang mở', c.openJobs, BriefcaseBusiness, 'info', 'tình trạng hiện tại'),
        item('Hợp đồng hết hạn trong 90 ngày', c.contractsExpiring, FileClock, 'warn', data.expiredContracts ? `và ${data.expiredContracts} đã hết hạn chưa ký mới` : 'tình trạng hiện tại'),
        item('Đơn chờ duyệt quá hạn', c.overdue, ClipboardList, c.overdue ? 'bad' : 'good', `quá 2 ngày làm việc, ${data.pending} đơn đang chờ`),
      ]}
    />
  );
}

// Bảng thật, cột phòng ban ghim bên trái, vì lãnh đạo xem trên điện thoại vẫn cần biết từng số là chỉ số nào.
const COLUMNS: { header: string; cell: (d: Figures) => string | number }[] = [
  { header: 'Nhân sự', cell: (d) => d.headcount },
  { header: 'Tỷ lệ nghỉ việc', cell: (d) => pct(d.turnoverRate) },
  { header: 'Công / định mức', cell: (d) => pct(d.workRate) },
  { header: 'OT bình quân (giờ)', cell: (d) => hours(d.otPerPerson) },
  { header: 'Tỷ lệ vắng', cell: (d) => pct(d.absenceRate) },
  { header: 'Vị trí mở', cell: (d) => d.openJobs },
  { header: 'HĐ hết hạn ≤ 90 ngày', cell: (d) => d.contractsExpiring },
  { header: 'Đơn quá hạn', cell: (d) => d.overdue },
];

type DepartmentRow = Figures & { name: string };

// Chế độ Biểu đồ: một thanh mỗi phòng ban cho chỉ số đã chọn. Mỗi phòng có đúng một dòng nên chỉ số lấy thẳng từ dòng đó.
const DEPARTMENT: Dimension<DepartmentRow>[] = [{ key: 'department', label: 'Phòng ban', value: (d) => d.name }];
const pick = (field: keyof Figures) => (rows: DepartmentRow[]) => (rows.length === 1 ? rows[0][field] : rows.reduce((sum, r) => sum + (r[field] ?? 0), 0));
const FIGURES: Measure<DepartmentRow>[] = [
  { key: 'headcount', label: 'Nhân sự', unit: 'người', digits: 0, value: pick('headcount') },
  { key: 'turnoverRate', label: 'Tỷ lệ nghỉ việc', unit: '%', digits: 1, value: pick('turnoverRate') },
  { key: 'workRate', label: 'Công / định mức', unit: '%', digits: 1, value: pick('workRate') },
  { key: 'otPerPerson', label: 'OT bình quân', unit: 'giờ/người', digits: 1, value: pick('otPerPerson') },
  { key: 'absenceRate', label: 'Tỷ lệ vắng', unit: '%', digits: 1, value: pick('absenceRate') },
  { key: 'openJobs', label: 'Vị trí đang mở', digits: 0, value: pick('openJobs') },
  { key: 'contractsExpiring', label: 'Hợp đồng hết hạn ≤ 90 ngày', digits: 0, value: pick('contractsExpiring') },
  { key: 'overdue', label: 'Đơn chờ duyệt quá hạn', digits: 0, value: pick('overdue') },
];

function DepartmentTable({ data }: { data: BoardData }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[860px] border-separate border-spacing-0 text-sm">
        <thead>
          <tr className="text-muted-foreground text-xs">
            <th scope="col" className="bg-card sticky left-0 z-10 border-b p-2 text-left font-medium">
              Phòng ban
            </th>
            {COLUMNS.map((c) => (
              <th key={c.header} scope="col" className="border-b p-2 text-right font-medium">
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.departments.map((d) => (
            <tr key={d.name}>
              <th scope="row" className="bg-card border-rule sticky left-0 z-10 border-b p-2 text-left font-medium">
                {d.name}
              </th>
              {COLUMNS.map((c) => (
                <td key={c.header} className="num border-rule border-b p-2 text-right">
                  {c.cell(d)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" className="bg-card sticky left-0 z-10 p-2 text-left font-semibold">
              Toàn công ty
            </th>
            {COLUMNS.map((c) => (
              <td key={c.header} className="num p-2 text-right font-semibold">
                {c.cell(data.company)}
              </td>
            ))}
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

// Phần "Tổng quan điều hành" của Ban giám đốc trên trang Tổng quan: 8 chỉ số so với kỳ trước, bảng phòng ban × chỉ số.
export function BoardFigures() {
  const { range, select } = usePeriod();
  const query = useFetch<BoardData>('/home/board', range);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-muted-foreground text-sm">{`${fmtDate(range.from)} đến ${fmtDate(range.to)}`}</p>
        {select}
      </div>
      <DataBlock query={query} rows={8}>
        {(data) => (
          <div className="space-y-4">
            <Indicators data={data} />
            <ReportExplorer
              id="tong-quan-dieu-hanh"
              title="Tổng quan điều hành"
              facts={data.departments}
              dimensions={DEPARTMENT}
              measures={FIGURES}
              modes={['table', 'chart']}
              defaults={{ rows: 'department', cols: null, measure: 'headcount', agg: 'sum', kind: 'bar' }}
              table={
                <Panel
                  title="Theo phòng ban"
                  actions={
                    <Link className="text-primary text-sm font-medium hover:underline" to="/bao-cao/nhan-su">
                      Báo cáo nhân sự
                    </Link>
                  }
                >
                  <DepartmentTable data={data} />
                </Panel>
              }
            />
            <p className="text-muted-foreground flex items-start gap-1.5 text-xs">
              <CalendarClock aria-hidden className="mt-0.5 size-4 flex-none" />
              <span>
                {data.running
                  ? data.through
                    ? `Kỳ đang chạy: công và OT tính từ đầu kỳ đến hết ${fmtDate(data.through)}, so với cùng số ngày đầu kỳ trước (${fmtDate(data.previous.from)} – ${fmtDate(data.previous.to)}).`
                    : 'Kỳ vừa bắt đầu, chưa có số công. Công và OT sẽ có từ ngày mai.'
                  : `So với kỳ trước (${fmtDate(data.previous.from)} – ${fmtDate(data.previous.to)}).`}{' '}
                Vắng gồm vắng không phép, nghỉ không lương và nghỉ phép có lương; loại đơn tính là đi làm (làm việc từ xa, đào tạo, hội nghị) không tính là vắng. Vị trí đang mở, hợp đồng và đơn quá hạn là tình trạng hiện tại nên không có số kỳ trước.
              </span>
            </p>
          </div>
        )}
      </DataBlock>
    </div>
  );
}
