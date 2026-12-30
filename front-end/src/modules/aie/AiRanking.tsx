import { Download, RefreshCw, Sparkles } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { t } from '@i18n';
import { ConfirmDialog, FilterBar, FilterSelect } from '@/components/data/form';
import { DataBlock, Dash, ErrorBlock, LoadingRows, Panel, StatusBadge } from '@/components/data/page';
import { DataTable } from '@/components/data/table';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { api, withQuery, type ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fmtDate, fmtNumber } from '@/lib/format';
import { useAction, useFetch, useRefreshWhile } from '@/lib/hooks';
import { AI_STATUSES, BOARD_STAGES, EDUCATION_LEVELS, MATCH_LEVELS, stageLabel } from '@/lib/labels';
import { CriteriaFromJd } from './CriteriaFromJd';
import { RescoreDialog } from './RescoreDialog';

export const AI_NOTE = t('Kết quả AI chỉ mang tính tham khảo'); // BR-AIE-12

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
  profileSummary: string | null;
  levels: Record<string, string | null>;
  notes: Record<string, { reason: string; evidence: string[] }>;
  known: number | null;
  needsCheck: boolean;
  yearsExperience: number | null;
  educationLevel: string | null;
  school: string | null;
  major: string | null;
  currentCompany: string | null;
  currentTitle: string | null;
  availableDate: string | null;
  // Chỉ HR và Ban giám đốc nhận được; người khác API trả null.
  expectedSalary: number | null;
  source: string | null;
}

interface RankTable {
  criteria: string[];
  rows: RankRow[];
}

const WARNING_OPTIONS = [
  { value: 'yes', label: t('Có cảnh báo') },
  { value: 'no', label: t('Không cảnh báo') },
];

export const isBusy = (status: string | null) => status === 'QUEUED' || status === 'PROCESSING';

export function AiStatus({ status }: { status: string | null }) {
  if (!status) return <Dash />;
  const known = AI_STATUSES[status];
  return <StatusBadge tone={known.tone} label={known.label} />;
}

const joined = (...parts: (string | null)[]) => parts.filter(Boolean).join(' · ') || <Dash />;

// Chạm vào mức để xem lý do và câu trích ngay trên bảng, không phải mở từng hồ sơ (chốt 13/12/2026).
function LevelCell({ level, note, name }: { level: string; note?: { reason: string; evidence: string[] }; name: string }) {
  const badge = <StatusBadge tone={MATCH_LEVELS[level].tone} label={MATCH_LEVELS[level].label} />;
  if (!note) return badge;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" aria-label={t('Lý do và dẫn chứng: {name}', { name })} className="cursor-pointer rounded-full focus-visible:ring-2 focus-visible:outline-none" onClick={(e) => e.stopPropagation()}>{badge}</button>
      </PopoverTrigger>
      <PopoverContent className="w-80 space-y-2 text-sm" onClick={(e) => e.stopPropagation()}>
        <p className="font-medium">{name}</p>
        <p>{note.reason}</p>
        {note.evidence.length ? note.evidence.map((text) => <p key={text} className="text-muted-foreground border-l-2 pl-2 text-xs">“{text}”</p>) : <p className="text-muted-foreground text-xs">{t('CV không có dòng nào nhắc tới tiêu chí này.')}</p>}
      </PopoverContent>
    </Popover>
  );
}

// F05: bảng tổng hợp kết quả AI của mọi hồ sơ trong vị trí; HR so sánh ứng viên ngay trên bảng (mỗi tiêu chí một cột), không chấm lại (chốt 13/12/2026).
export function AiRanking({ jobId }: { jobId: number }) {
  const { can, hasRole, actsAsHr } = useAuth();
  const navigate = useNavigate();
  const query = useFetch<RankTable>(`/aie/jobs/${jobId}/ranking`);
  const [stage, setStage] = useState('');
  const [warning, setWarning] = useState('');
  const [rerunning, setRerunning] = useState(false);
  const [needCriteria, setNeedCriteria] = useState(false);
  const [rescoring, setRescoring] = useState(false);
  const onError = (error: ApiError) => {
    if (error.code !== 'MSG-AIE-03') return false;
    setRerunning(false);
    setNeedCriteria(true);
    return true;
  };
  const rerun = useAction(() => api.post<{ queued: number }>(`/aie/jobs/${jobId}/run`), { refresh: ['/aie', '/rec'], success: t('Đã đưa hồ sơ vào hàng đợi phân tích.'), onDone: () => setRerunning(false), onError });
  // AC-02.20: chỉ phân tích hồ sơ chưa có kết quả.
  const runNew = useAction(() => api.post<{ queued: number }>(`/aie/jobs/${jobId}/run`, { onlyNew: true }), {
    refresh: ['/aie', '/rec'],
    onDone: (r: { queued: number }) => toast.success(r.queued ? t('Đã đưa {queued} hồ sơ vào hàng đợi phân tích.', { queued: r.queued }) : t('Không còn hồ sơ nào chưa phân tích.')),
    onError,
  });
  const canRun = can('aie.result', 'update');
  const seesPrivate = actsAsHr || hasRole('BOARD');
  const rows = query.data?.rows;
  const criteria = query.data?.criteria ?? [];
  const pending = (rows ?? []).filter((r) => isBusy(r.status)).length;
  const fresh = (rows ?? []).filter((r) => r.status === null || r.status === 'FAILED').length;
  const stale = (rows ?? []).filter((r) => r.stale && r.score !== null && !isBusy(r.status)).length;
  useRefreshWhile(pending > 0, query.refetch);

  const visible = useMemo(() => (rows ?? []).filter((r) => (!stage || r.stage === stage) && (!warning || (warning === 'yes') === r.warnings.length > 0)), [rows, stage, warning]);
  const exportUrl = `/api${withQuery(`/aie/jobs/${jobId}/ranking/export`, { stage: stage || undefined, warning: warning || undefined })}`;

  return (
    <Panel
      title={<span className="inline-flex items-center gap-1.5"><Sparkles aria-hidden className="text-primary size-4" />{t('Bảng tổng hợp ứng viên')}</span>}
      actions={
        canRun ? (
          <span className="flex flex-wrap justify-end gap-2">
            {fresh ? <Button size="sm" disabled={runNew.isPending} onClick={() => runNew.mutate()}><Sparkles />{t('Phân tích {fresh} hồ sơ mới', { fresh })}</Button> : null}
            {stale ? <Button size="sm" variant="outline" onClick={() => setRescoring(true)}><RefreshCw />{t('Chấm lại {stale} hồ sơ cũ', { stale })}</Button> : null}
            <Button size="sm" variant="outline" onClick={() => setRerunning(true)}><RefreshCw />{t('Chạy lại cả vị trí')}</Button>
          </span>
        ) : null
      }
    >
      <FilterBar>
        <FilterSelect value={stage} onChange={setStage} options={BOARD_STAGES.map((value) => ({ value, label: stageLabel(value) }))} placeholder={t('Mọi giai đoạn')} className="w-44" />
        <FilterSelect value={warning} onChange={setWarning} options={WARNING_OPTIONS} placeholder={t('Mọi cảnh báo')} className="w-44" />
        <Button size="sm" variant="outline" asChild>
          <a href={exportUrl}><Download />{t('Xuất Excel')}</a>
        </Button>
        {pending ? <span className="text-muted-foreground text-xs max-sm:col-span-2">{t('{pending} hồ sơ đang chờ đánh giá, bảng tự cập nhật.', { pending })}</span> : null}
      </FilterBar>
      <DataBlock query={query}>
        {() => (
          <DataTable
            rows={visible}
            rowKey={(r) => r.applicationId}
            empty={t('Chưa có hồ sơ nào phù hợp.')}
            onRowClick={(r) => navigate(`/tuyen-dung/ho-so/${r.applicationId}`)}
            columns={[
              { header: t('Hạng'), cell: (r) => (r.rank === null ? <Dash /> : <b className="num">{r.rank}</b>), width: '56px', align: 'right' },
              {
                header: t('Ứng viên'),
                primary: true,
                wrap: true,
                pinned: true,
                cell: (r) => (
                  <span className="block max-w-md">
                    <Link className="hover:underline" to={`/tuyen-dung/ho-so/${r.applicationId}`} onClick={(e) => e.stopPropagation()}>{r.fullName}</Link>
                    {r.profileSummary ? <span className="text-muted-foreground line-clamp-2 text-xs font-normal" title={r.profileSummary}>{r.profileSummary}</span> : null}
                  </span>
                ),
              },
              { header: t('Giai đoạn'), cell: (r) => <StatusBadge code={r.stage} label={stageLabel(r.stage)} /> },
              { header: t('Điểm'), cell: (r) => (r.score === null ? <Dash /> : <b className="num">{fmtNumber(r.score, 1)}</b>), align: 'right' },
              { header: t('Đáp ứng'), cell: (r) => (r.total === null ? <Dash /> : <span className="num">{r.matched}/{r.total}</span>), align: 'right' },
              {
                header: t('Có dữ liệu'),
                cell: (r) => (r.total === null ? <Dash /> : <span className="inline-flex items-center gap-1.5"><span className="num">{r.known}/{r.total}</span>{r.needsCheck ? <StatusBadge tone="warn" label={t('Cần xác minh')} /> : null}</span>),
              },
              { header: t('Cảnh báo'), cell: (r) => (r.warnings.length ? <span className="text-destructive text-xs">{t('Chưa đạt: {warnings}', { warnings: r.warnings.join(', ') })}</span> : <Dash />), wrap: true },
              ...criteria.map((name) => ({
                header: <span className="block max-w-36 whitespace-normal" title={name}>{name}</span>,
                hideOnMobile: true,
                cell: (r: RankRow) => {
                  const level = r.levels[name];
                  return level ? <LevelCell level={level} note={r.notes[name]} name={name} /> : <Dash />;
                },
              })),
              { header: t('Kinh nghiệm'), hideOnMobile: true, align: 'right', cell: (r) => (r.yearsExperience === null ? <Dash /> : <span className="num">{t('{yearsExperience} năm', { yearsExperience: fmtNumber(r.yearsExperience, 1) })}</span>) },
              { header: t('Học vấn'), hideOnMobile: true, wrap: true, cell: (r) => joined(r.educationLevel ? EDUCATION_LEVELS[r.educationLevel] : null, r.school, r.major) },
              { header: t('Công việc hiện tại'), hideOnMobile: true, wrap: true, cell: (r) => joined(r.currentTitle, r.currentCompany) },
              ...(seesPrivate
                ? [
                    { header: t('Lương mong muốn'), hideOnMobile: true, align: 'right' as const, cell: (r: RankRow) => (r.expectedSalary === null ? <Dash /> : <span className="num">{fmtNumber(r.expectedSalary, 0)}</span>) },
                    { header: t('Nguồn'), hideOnMobile: true, cell: (r: RankRow) => (r.source ? t(r.source) : <Dash />) },
                  ]
                : []),
              { header: t('Có thể đi làm'), hideOnMobile: true, cell: (r) => (r.availableDate ? fmtDate(r.availableDate) : <Dash />) },
              { header: t('Trạng thái'), cell: (r) => <span className="inline-flex flex-wrap gap-1">{r.status ? <AiStatus status={r.status} /> : <StatusBadge tone="none" label={t('Chưa phân tích')} />}{r.stale ? <StatusBadge tone="warn" label={t('Cần đánh giá lại')} /> : null}</span> },
            ]}
          />
        )}
      </DataBlock>
      <p className="text-muted-foreground mt-3 text-xs">{t('{AI_NOTE}. Hồ sơ không trúng tuyển hoặc đã rút không được xếp hạng. Bảng rộng thì cuộn ngang để xem từng tiêu chí; chạm vào mức để xem lý do và câu trích. Tiêu chí "Không đủ thông tin" tính 0 điểm; "Cần xác minh" khi tiêu chí bắt buộc thiếu dữ liệu hoặc dưới 70% tiêu chí có dữ liệu.', { AI_NOTE })}</p>
      <CriteriaFromJd jobId={jobId} open={needCriteria} onClose={() => setNeedCriteria(false)} onSaved={() => runNew.mutate()} />
      <RescoreDialog jobId={jobId} open={rescoring} onClose={() => setRescoring(false)} />
      <ConfirmDialog
        open={rerunning}
        onOpenChange={setRerunning}
        title={t('Chạy lại cả vị trí')}
        description={t('Mỗi hồ sơ đang mở có một lượt đánh giá mới. Kết quả cũ, kể cả phần HR đã điều chỉnh hoặc xác nhận, chuyển thành lịch sử.')}
        confirmLabel={t('Chạy lại')}
        busy={rerun.isPending}
        onConfirm={() => rerun.mutate()}
      />
    </Panel>
  );
}
