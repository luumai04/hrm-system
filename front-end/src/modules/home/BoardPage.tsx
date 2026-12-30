import { ArrowDown, ArrowUp, CalendarClock, Minus } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { t } from '@i18n';
import { DataBlock, Panel } from '@/components/data/page';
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
  if (value === null || before === null) return <span>{t('chưa có số kỳ trước')}</span>;
  const change = Math.round((value - before) * 100) / 100;
  const Icon = change > 0 ? ArrowUp : change < 0 ? ArrowDown : Minus;
  const good = better === 'none' || change === 0 ? null : change > 0 === (better === 'up');
  return (
    <span className="inline-flex flex-wrap items-center gap-x-1.5">
      <span className={cn('num inline-flex h-5 items-center gap-0.5 rounded-full px-1.5 font-medium', good === null ? 'tone-none' : good ? 'tone-good' : 'tone-bad')}>
        <Icon aria-hidden className="size-3" />
        {change === 0 ? t('Không đổi') : `${change > 0 ? '+' : '−'}${fmtNumber(Math.abs(change), 1)}${unit}`}
      </span>
      <span>{t('kỳ trước')} {unit === '%' ? pct(before) : fmtNumber(before, 1)}</span>
    </span>
  );
}

// Tám chỉ số trong một khung, ngăn bằng kẻ mảnh; hàng dưới gồm OT bình quân và ba số tình trạng hiện tại.
function Indicators({ data }: { data: BoardData }) {
  const { company: c } = data;
  // Kỳ trước không có công nào nghĩa là chưa có dữ liệu chấm công, so với 0 sẽ ra mức tăng giả.
  const b = c.before.workRate ? c.before : { ...c.before, workRate: null, absenceRate: null, otPerPerson: null };
  const items: { label: string; value: string | number; note: ReactNode }[] = [
    { label: t('Tổng nhân sự'), value: c.headcount, note: <Delta value={c.headcount} before={b.headcount} better="none" unit="" /> },
    { label: t('Tỷ lệ nghỉ việc'), value: pct(c.turnoverRate), note: <Delta value={c.turnoverRate} before={b.turnoverRate} better="down" unit="%" /> },
    { label: t('Công / định mức'), value: pct(c.workRate), note: <Delta value={c.workRate} before={b.workRate} better="up" unit="%" /> },
    { label: t('Tỷ lệ vắng'), value: pct(c.absenceRate), note: <Delta value={c.absenceRate} before={b.absenceRate} better="down" unit="%" /> },
    { label: t('Làm thêm bình quân (giờ/người)'), value: hours(c.otPerPerson), note: <Delta value={c.otPerPerson} before={b.otPerPerson} better="none" unit="" /> },
    { label: t('Vị trí đang mở'), value: c.openJobs, note: t('hiện tại') },
    { label: t('Hợp đồng hết hạn trong 90 ngày'), value: c.contractsExpiring, note: data.expiredContracts ? t('và {expiredContracts} đã hết hạn chưa ký mới', { expiredContracts: data.expiredContracts }) : t('hiện tại') },
    { label: t('Đơn chờ duyệt quá hạn'), value: c.overdue, note: t('quá 2 ngày làm việc, {pending} đơn đang chờ', { pending: data.pending }) },
  ];
  return (
    <div className="@container -m-4">
    <dl className="bg-rule grid grid-cols-2 gap-px overflow-hidden rounded-b-xl @lg:grid-cols-4">
      {items.map((i) => (
        <div key={i.label} className="bg-card flex flex-col p-4">
          <dt className="text-muted-foreground text-xs font-medium">{i.label}</dt>
          <dd className="num mt-2 text-[22px] leading-none font-semibold sm:text-[26px]">{i.value}</dd>
          <dd className="text-muted-foreground mt-2 text-xs">{i.note}</dd>
        </div>
      ))}
    </dl>
    </div>
  );
}

// Bảng thật, cột phòng ban ghim bên trái, vì lãnh đạo xem trên điện thoại vẫn cần biết từng số là chỉ số nào.
const COLUMNS: { header: string; cell: (d: Figures) => string | number }[] = [
  { header: t('Nhân sự@@số người'), cell: (d) => d.headcount },
  { header: t('Tỷ lệ nghỉ việc'), cell: (d) => pct(d.turnoverRate) },
  { header: t('Công / định mức'), cell: (d) => pct(d.workRate) },
  { header: t('Làm thêm bình quân (giờ)'), cell: (d) => hours(d.otPerPerson) },
  { header: t('Tỷ lệ vắng'), cell: (d) => pct(d.absenceRate) },
  { header: t('Vị trí mở'), cell: (d) => d.openJobs },
  { header: t('HĐ hết hạn ≤ 90 ngày'), cell: (d) => d.contractsExpiring },
  { header: t('Đơn quá hạn'), cell: (d) => d.overdue },
];

type DepartmentRow = Figures & { name: string };

// Chế độ Biểu đồ: một thanh mỗi phòng ban cho chỉ số đã chọn. Mỗi phòng có đúng một dòng nên chỉ số lấy thẳng từ dòng đó.
const DEPARTMENT: Dimension<DepartmentRow>[] = [{ key: 'department', label: t('Phòng ban'), value: (d) => d.name }];
const pick = (field: keyof Figures) => (rows: DepartmentRow[]) => (rows.length === 1 ? rows[0][field] : rows.reduce((sum, r) => sum + (r[field] ?? 0), 0));
const FIGURES: Measure<DepartmentRow>[] = [
  { key: 'headcount', label: t('Nhân sự@@số người'), unit: t('người'), digits: 0, value: pick('headcount') },
  { key: 'turnoverRate', label: t('Tỷ lệ nghỉ việc'), unit: '%', digits: 1, value: pick('turnoverRate') },
  { key: 'workRate', label: t('Công / định mức'), unit: '%', digits: 1, value: pick('workRate') },
  { key: 'otPerPerson', label: t('Làm thêm bình quân'), unit: t('giờ/người'), digits: 1, value: pick('otPerPerson') },
  { key: 'absenceRate', label: t('Tỷ lệ vắng'), unit: '%', digits: 1, value: pick('absenceRate') },
  { key: 'openJobs', label: t('Vị trí đang mở'), digits: 0, value: pick('openJobs') },
  { key: 'contractsExpiring', label: t('Hợp đồng hết hạn ≤ 90 ngày'), digits: 0, value: pick('contractsExpiring') },
  { key: 'overdue', label: t('Đơn chờ duyệt quá hạn'), digits: 0, value: pick('overdue') },
];

function DepartmentTable({ data }: { data: BoardData }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[860px] border-separate border-spacing-0 text-sm">
        <thead>
          <tr className="text-muted-foreground text-xs">
            <th scope="col" className="bg-card sticky left-0 z-10 border-b p-2 text-left font-medium">
              {t('Phòng ban')}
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
              {t('Toàn công ty')}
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

// Trang Tổng quan của Ban giám đốc: children đặt khung 8 chỉ số vào cột chính, bảng phòng ban × chỉ số nằm dưới cùng và rộng cả trang.
export function BoardFigures({ children }: { children: (figures: ReactNode) => ReactNode }) {
  const { range, select } = usePeriod();
  const query = useFetch<BoardData>('/home/board', range);
  const figures = (
      <Panel
        title={
          <>
            {t('Số liệu công ty')}
            <span className="text-muted-foreground ml-2 text-xs font-normal">{t('{from} đến {to}', { from: fmtDate(range.from), to: fmtDate(range.to) })}</span>
          </>
        }
        actions={select}
      >
        <DataBlock query={query} rows={4}>{(data) => <Indicators data={data} />}</DataBlock>
      </Panel>
  );
  return (
    <div className="space-y-4">
      {children(figures)}
      {query.data ? <BoardDetails data={query.data} /> : null}
    </div>
  );
}

function BoardDetails({ data }: { data: BoardData }) {
  return (
    <div className="space-y-4">
      <ReportExplorer
        id="tong-quan-dieu-hanh"
        title={t('Tổng quan điều hành')}
        facts={data.departments}
        dimensions={DEPARTMENT}
        measures={FIGURES}
        modes={['table', 'chart']}
        defaults={{ rows: 'department', cols: null, measure: 'headcount', agg: 'sum', kind: 'bar' }}
        table={
          <Panel
            title={t('Theo phòng ban')}
            actions={
              <Link className="text-primary text-sm font-medium hover:underline" to="/bao-cao/nhan-su">
                {t('Báo cáo nhân sự')}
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
              ? t('Kỳ đang chạy: công và làm thêm giờ tính từ đầu kỳ đến hết {through}, so với cùng số ngày đầu kỳ trước ({from} – {to}).', { through: fmtDate(data.through), from: fmtDate(data.previous.from), to: fmtDate(data.previous.to) })
              : t('Kỳ vừa bắt đầu, chưa có số công. Công và làm thêm giờ sẽ có từ ngày mai.')
            : t('So với kỳ trước ({from} – {to}).', { from: fmtDate(data.previous.from), to: fmtDate(data.previous.to) })}{' '}
          {t('Vắng gồm vắng không phép, nghỉ không lương và nghỉ phép có lương; loại đơn tính là đi làm (làm việc từ xa, đào tạo, hội nghị) không tính là vắng. Vị trí đang mở, hợp đồng và đơn quá hạn là tình trạng hiện tại nên không có số kỳ trước.')}
        </span>
      </p>
    </div>
  );
}
