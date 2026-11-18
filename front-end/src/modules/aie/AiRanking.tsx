import { GitCompareArrows, RefreshCw, Sparkles } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ConfirmDialog, FilterSelect } from '@/components/data/form';
import { DataBlock, Dash, ErrorBlock, LoadingRows, Panel, StatusBadge } from '@/components/data/page';
import { DataTable } from '@/components/data/table';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useAction, useFetch, useRefreshWhile } from '@/lib/hooks';
import { AI_STATUSES, BOARD_STAGES, MATCH_LEVELS, stageLabel } from '@/lib/labels';

export const AI_NOTE = 'Kết quả AI chỉ mang tính tham khảo'; // BR-AIE-12

interface RankRow {
  applicationId: number;
  fullName: string;
  stage: string;
  status: string | null;
  stale: boolean;
  score: number | null;
  matched: number | null;
  total: number | null;
  warnings: string[];
  rank: number | null;
}

interface CompareResult {
  candidates: { applicationId: number; fullName: string; score: number | null; warnings: string[] }[];
  criteria: { name: string; cells: ({ level: string; score: number } | null)[] }[];
}

const WARNING_OPTIONS = [
  { value: 'yes', label: 'Có cảnh báo' },
  { value: 'no', label: 'Không cảnh báo' },
];
const MAX_COMPARE = 4;

export const isBusy = (status: string | null) => status === 'QUEUED' || status === 'PROCESSING';

export function AiStatus({ status }: { status: string | null }) {
  if (!status) return <Dash />;
  const known = AI_STATUSES[status];
  return <StatusBadge tone={known.tone} label={known.label} />;
}

function CompareDialog({ ids, onClose }: { ids: number[] | null; onClose: () => void }) {
  const query = useFetch<CompareResult>(ids ? '/aie/compare' : null, ids ? { ids: ids.join(',') } : undefined);
  return (
    <Dialog open={Boolean(ids)} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>So sánh ứng viên</DialogTitle>
        </DialogHeader>
        {query.isLoading ? <LoadingRows /> : null}
        {query.error ? <ErrorBlock message={query.error.message} /> : null}
        {query.data ? (
          <div className="max-h-[70vh] overflow-auto">
            <DataTable
              rows={[...query.data.criteria]}
              rowKey={(row) => row.name}
              empty="Các ứng viên đã chọn chưa có kết quả."
              columns={[
                { header: 'Tiêu chí', cell: (row) => row.name, primary: true, wrap: true },
                ...query.data.candidates.map((candidate, index) => ({
                  header: `${candidate.fullName}${candidate.score === null ? '' : ` (${candidate.score})`}`,
                  wrap: true,
                  cell: (row: CompareResult['criteria'][number]) => {
                    const cell = row.cells[index];
                    return cell ? <StatusBadge tone={MATCH_LEVELS[cell.level].tone} label={`${cell.score} · ${MATCH_LEVELS[cell.level].label}`} /> : <Dash />;
                  },
                })),
              ]}
            />
          </div>
        ) : null}
        <p className="text-muted-foreground text-xs">{AI_NOTE}.</p>
      </DialogContent>
    </Dialog>
  );
}

// F05: HR đọc bảng này để quyết định xem hồ sơ nào trước, nên hạng và cảnh báo nằm cạnh nhau.
export function AiRanking({ jobId }: { jobId: number }) {
  const { can, hasRole } = useAuth();
  const navigate = useNavigate();
  const query = useFetch<RankRow[]>(`/aie/jobs/${jobId}/ranking`);
  const [stage, setStage] = useState('');
  const [warning, setWarning] = useState('');
  const [picked, setPicked] = useState<number[]>([]);
  const [comparing, setComparing] = useState<number[] | null>(null);
  const [rerunning, setRerunning] = useState(false);
  const rerun = useAction(() => api.post<{ queued: number }>(`/aie/jobs/${jobId}/run`), { refresh: ['/aie', '/rec'], success: 'Đã đưa hồ sơ vào hàng đợi đánh giá.', onDone: () => setRerunning(false) });
  const canRun = can('aie.result', 'update');
  const canCompare = hasRole('HR') || hasRole('BOARD');
  const rows = query.data;
  const pending = (rows ?? []).filter((r) => isBusy(r.status)).length;
  useRefreshWhile(pending > 0, query.refetch);

  const visible = useMemo(() => (rows ?? []).filter((r) => (!stage || r.stage === stage) && (!warning || (warning === 'yes') === r.warnings.length > 0)), [rows, stage, warning]);
  const toggle = (id: number) => setPicked((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id].slice(-MAX_COMPARE)));

  return (
    <Panel
      title={<span className="inline-flex items-center gap-1.5"><Sparkles aria-hidden className="text-primary size-4" />Xếp hạng AI</span>}
      actions={canRun ? <Button size="sm" variant="outline" onClick={() => setRerunning(true)}><RefreshCw />Chạy lại cả vị trí</Button> : null}
    >
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <FilterSelect value={stage} onChange={setStage} options={BOARD_STAGES.map((value) => ({ value, label: stageLabel(value) }))} placeholder="Mọi giai đoạn" className="w-44" />
        <FilterSelect value={warning} onChange={setWarning} options={WARNING_OPTIONS} placeholder="Mọi cảnh báo" className="w-44" />
        {canCompare ? (
          <Button size="sm" variant="outline" disabled={picked.length < 2} onClick={() => setComparing(picked)}>
            <GitCompareArrows />So sánh{picked.length ? ` (${picked.length})` : ''}
          </Button>
        ) : null}
        {pending ? <span className="text-muted-foreground text-xs">{pending} hồ sơ đang chờ đánh giá, bảng tự cập nhật.</span> : null}
      </div>
      <DataBlock query={query}>
        {() => (
          <DataTable
            rows={visible}
            rowKey={(r) => r.applicationId}
            empty="Chưa có hồ sơ nào phù hợp."
            onRowClick={(r) => navigate(`/tuyen-dung/ho-so/${r.applicationId}`)}
            columns={[
              ...(canCompare
                ? [{
                    header: <span className="sr-only">Chọn để so sánh</span>,
                    width: '36px',
                    cell: (r: RankRow) => (
                      <span onClick={(e) => e.stopPropagation()}>
                        <Checkbox aria-label={`Chọn ${r.fullName} để so sánh`} checked={picked.includes(r.applicationId)} disabled={r.score === null} onCheckedChange={() => toggle(r.applicationId)} />
                      </span>
                    ),
                  }]
                : []),
              { header: 'Hạng', cell: (r) => (r.rank === null ? <Dash /> : <b className="num">{r.rank}</b>), width: '56px', align: 'right' },
              { header: 'Ứng viên', cell: (r) => <Link className="hover:underline" to={`/tuyen-dung/ho-so/${r.applicationId}`} onClick={(e) => e.stopPropagation()}>{r.fullName}</Link>, primary: true },
              { header: 'Giai đoạn', cell: (r) => <StatusBadge code={r.stage} label={stageLabel(r.stage)} /> },
              { header: 'Điểm', cell: (r) => (r.score === null ? <Dash /> : <b className="num">{r.score}</b>), align: 'right' },
              { header: 'Đáp ứng', cell: (r) => (r.total === null ? <Dash /> : <span className="num">{r.matched}/{r.total}</span>), align: 'right' },
              { header: 'Cảnh báo', cell: (r) => (r.warnings.length ? <StatusBadge tone="bad" label={`Chưa đạt: ${r.warnings.join(', ')}`} /> : <Dash />), wrap: true },
              { header: 'Trạng thái', cell: (r) => <span className="inline-flex flex-wrap gap-1"><AiStatus status={r.status} />{r.stale ? <StatusBadge tone="warn" label="Cần đánh giá lại" /> : null}</span> },
            ]}
          />
        )}
      </DataBlock>
      <p className="text-muted-foreground mt-3 text-xs">{AI_NOTE}. Hồ sơ đã loại hoặc ứng viên rút không được xếp hạng.</p>
      <CompareDialog ids={comparing} onClose={() => setComparing(null)} />
      <ConfirmDialog
        open={rerunning}
        onOpenChange={setRerunning}
        title="Chạy lại cả vị trí"
        description="Mỗi hồ sơ đang mở có một lượt đánh giá mới. Kết quả cũ, kể cả phần HR đã điều chỉnh hoặc xác nhận, chuyển thành lịch sử."
        confirmLabel="Chạy lại"
        busy={rerun.isPending}
        onConfirm={() => rerun.mutate()}
      />
    </Panel>
  );
}
