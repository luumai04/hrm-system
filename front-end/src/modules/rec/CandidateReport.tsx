import { Fragment } from 'react';
import { EmptyBlock, Panel } from '@/components/data/page';
import { BOARD_STAGES, ENDED_STAGES, stageLabel } from '@/lib/labels';
import { cn } from '@/lib/utils';

export interface ReportRow {
  jobId: number;
  jobTitle: string;
  stage: string;
  previousStage: string | null;
}

const COLUMNS = [...BOARD_STAGES, ...ENDED_STAGES];
const FUNNEL = BOARD_STAGES.slice(1);

// Hồ sơ đã kết thúc tính tới giai đoạn trước khi kết thúc, để phễu không mất người bị loại giữa chừng.
const reachedIndex = (row: ReportRow) => FUNNEL.indexOf(ENDED_STAGES.includes(row.stage) ? (row.previousStage ?? '') : row.stage);

function Funnel({ rows }: { rows: ReportRow[] }) {
  const reached = FUNNEL.map((_, index) => rows.filter((r) => reachedIndex(r) >= index).length);
  return (
    <Panel title="Phễu tuyển dụng">
      <ol className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {FUNNEL.map((stage, index) => (
          <li key={stage} className="bg-muted rounded-lg px-3 py-2">
            <div className="text-muted-foreground text-xs">{stageLabel(stage)}</div>
            <div className="num mt-1 text-2xl">{reached[index]}</div>
            <div className="text-muted-foreground num text-xs">
              {index === 0 ? 'đã vào pipeline' : reached[index - 1] ? `${Math.round((reached[index] / reached[index - 1]) * 100)}% từ bước trước` : '–'}
            </div>
          </li>
        ))}
      </ol>
    </Panel>
  );
}

// Bảng pivot Vị trí × Giai đoạn; bấm ô để xem danh sách đúng vị trí và giai đoạn đó.
export function CandidateReport({ rows, onPick }: { rows: ReportRow[]; onPick: (jobId: number | null, stage: string | null) => void }) {
  if (!rows.length) return <EmptyBlock>Không có hồ sơ phù hợp với bộ lọc.</EmptyBlock>;
  const jobs = [...new Map(rows.map((r) => [r.jobId, r.jobTitle])).entries()].sort((a, b) => a[1].localeCompare(b[1], 'vi'));
  const count = (jobId: number | null, stage: string | null) => rows.filter((r) => (jobId === null || r.jobId === jobId) && (stage === null || r.stage === stage)).length;
  const cell = (jobId: number | null, stage: string | null, strong = false) => {
    const value = count(jobId, stage);
    return (
      <td className={cn('h-10 px-2 text-right', strong && 'font-medium')}>
        {value ? (
          <button type="button" className="num hover:text-[var(--accent-data)] hover:underline" onClick={() => onPick(jobId, stage)}>{value}</button>
        ) : (
          <span className="num text-muted-foreground">0</span>
        )}
      </td>
    );
  };
  return (
    <div className="space-y-6">
      <Funnel rows={rows} />
      <Panel title="Số hồ sơ theo vị trí và giai đoạn">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px]">
            <thead>
              <tr className="text-muted-foreground border-b text-xs">
                <th className="h-9 px-2 text-left font-normal">Vị trí</th>
                {COLUMNS.map((stage) => <th key={stage} className="px-2 text-right font-normal">{stageLabel(stage)}</th>)}
                <th className="px-2 text-right font-normal">Tổng</th>
              </tr>
            </thead>
            <tbody>
              {jobs.map(([jobId, title]) => (
                <tr key={jobId} className="border-rule border-b">
                  <th className="h-10 max-w-64 truncate px-2 text-left font-normal">{title}</th>
                  {COLUMNS.map((stage) => <Fragment key={stage}>{cell(jobId, stage)}</Fragment>)}
                  {cell(jobId, null, true)}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="font-medium">
                <th className="h-10 px-2 text-left">Tổng</th>
                {COLUMNS.map((stage) => <Fragment key={stage}>{cell(null, stage, true)}</Fragment>)}
                {cell(null, null, true)}
              </tr>
            </tfoot>
          </table>
        </div>
      </Panel>
    </div>
  );
}
