import { List, SquareKanban } from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { FilterSelect } from '@/components/data/form';
import { DataBlock, Dash, PageHeader, Panel, StatusBadge, ViewSwitch } from '@/components/data/page';
import { DataTable } from '@/components/data/table';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/lib/auth';
import { fmtDate } from '@/lib/format';
import { useFetch } from '@/lib/hooks';
import { BOARD_STAGES, ENDED_STAGES, OUTCOMES, stageLabel } from '@/lib/labels';
import { AiScore, OutcomeTag, PipelineBoard } from './PipelineBoard';

interface ApplicationRow {
  id: number;
  fullName: string;
  email: string | null;
  phone: string | null;
  source: string | null;
  jobId: number;
  jobTitle: string;
  stage: string;
  previousStage: string | null;
  stageAt: string;
  aiScore: number | null;
  aiStale: boolean;
  interviewScore: number | null;
  outcome: string | null;
  createdAt: string;
}

const STAGE_ORDER = [...BOARD_STAGES, ...ENDED_STAGES];
const STAGES = STAGE_ORDER.map((value) => ({ value, label: stageLabel(value) }));

const VIEWS = [
  { value: 'kanban', label: 'Kanban', icon: SquareKanban },
  { value: 'list', label: 'Danh sách', icon: List },
];

const GROUPS: Record<string, { label: string; of: (r: ApplicationRow) => string; order?: (r: ApplicationRow) => number }> = {
  stage: { label: 'Giai đoạn', of: (r) => stageLabel(r.stage), order: (r) => STAGE_ORDER.indexOf(r.stage) },
  job: { label: 'Vị trí', of: (r) => r.jobTitle },
  source: { label: 'Nguồn', of: (r) => r.source ?? 'Chưa rõ nguồn' },
};

function ApplicationList({ rows, group }: { rows: ApplicationRow[]; group: string }) {
  const navigate = useNavigate();
  const grouping = GROUPS[group];
  const sorted = grouping ? [...rows].sort((a, b) => (grouping.order ? grouping.order(a) - grouping.order(b) : grouping.of(a).localeCompare(grouping.of(b), 'vi'))) : rows;
  return (
    <DataTable
      rows={sorted}
      rowKey={(r) => r.id}
      onRowClick={(r) => navigate(`/tuyen-dung/ho-so/${r.id}`)}
      groupBy={grouping?.of}
      empty="Không có hồ sơ phù hợp với bộ lọc."
      columns={[
        { header: 'Họ tên', cell: (r) => r.fullName, primary: true },
        { header: 'Vị trí', cell: (r) => r.jobTitle },
        { header: 'Liên hệ', cell: (r) => r.email ?? r.phone ?? <Dash />, hideOnMobile: true },
        { header: 'Điểm AI', cell: (r) => <AiScore score={r.aiScore} stale={r.aiStale} />, align: 'right' },
        { header: 'Điểm PV', cell: (r) => r.interviewScore ?? <Dash />, align: 'right' },
        { header: 'Ngày nộp', cell: (r) => <span className="num">{fmtDate(r.createdAt.slice(0, 10))}</span>, hideOnMobile: true },
        { header: 'Ở giai đoạn từ', cell: (r) => <span className="num">{fmtDate(r.stageAt.slice(0, 10))}</span>, hideOnMobile: true },
        { header: 'Giai đoạn', cell: (r) => <StatusBadge code={r.stage} label={stageLabel(r.stage)} /> },
        { header: 'Kết quả', cell: (r) => <OutcomeTag outcome={r.outcome} /> },
      ]}
    />
  );
}

export function CandidatesPage() {
  const { can } = useAuth();
  const [params, setParams] = useSearchParams();
  const boardViews = can('rec.pipeline');
  const isHr = can('rec.pipeline', 'update');
  const views = boardViews ? VIEWS : VIEWS.filter((v) => v.value === 'list');
  const view = views.some((v) => v.value === params.get('view')) ? params.get('view')! : views[0].value;
  const get = (key: string) => params.get(key) ?? '';
  const set = (patch: Record<string, string>) =>
    setParams((current) => {
      const next = new URLSearchParams(current);
      for (const [key, value] of Object.entries(patch)) {
        if (value) next.set(key, value);
        else next.delete(key);
      }
      return next;
    }, { replace: true });

  // Kanban đã chia theo giai đoạn nên bỏ lọc giai đoạn.
  const stage = view === 'list' ? get('stage') : '';
  const query = useFetch<ApplicationRow[]>('/rec/candidates', { q: get('q'), jobId: get('jobId'), source: get('source'), stage, outcome: get('outcome') });
  const { data: jobs } = useFetch<{ id: number; title: string }[]>('/rec/jobs');
  const { data: settings } = useFetch<{ key: string; value: string[] }[]>(isHr ? '/settings/rec' : null);
  const sources = (settings?.find((s) => s.key === 'rec.sources')?.value ?? []).map((value) => ({ value, label: value }));
  const count = query.data ? `${query.data.length} hồ sơ${query.data.length >= 300 ? ', hiển thị 300 hồ sơ mới nhất, hãy lọc theo vị trí để xem đủ' : ''}` : undefined;

  return (
    <>
      <PageHeader title="Ứng viên" note={count} />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Input className="h-8 w-full sm:w-72" placeholder="Tìm theo tên, email, số điện thoại" aria-label="Tìm ứng viên" value={get('q')} onChange={(e) => set({ q: e.target.value })} />
        <FilterSelect value={get('jobId')} onChange={(jobId) => set({ jobId })} options={(jobs ?? []).map((j) => ({ value: String(j.id), label: j.title }))} placeholder="Tất cả vị trí" />
        {isHr ? <FilterSelect value={get('source')} onChange={(source) => set({ source })} options={sources} placeholder="Tất cả nguồn" /> : null}
        {/* Tag kết quả tách khỏi giai đoạn: lọc được, chẳng hạn, người đã Đạt mà chưa gửi offer (chốt 13/12/2026). */}
        <FilterSelect value={get('outcome')} onChange={(outcome) => set({ outcome })} options={Object.entries(OUTCOMES).map(([value, o]) => ({ value, label: o.label }))} placeholder="Mọi kết quả" />
        {view === 'list' ? (
          <>
            <FilterSelect value={stage} onChange={(value) => set({ stage: value })} options={STAGES} placeholder="Tất cả giai đoạn" />
            <FilterSelect value={get('group')} onChange={(group) => set({ group })} options={Object.entries(GROUPS).map(([value, g]) => ({ value, label: `Nhóm theo ${g.label.toLowerCase()}` }))} placeholder="Không nhóm" />
          </>
        ) : null}
        {views.length > 1 ? (
          <div className="ml-auto">
            <ViewSwitch value={view} onChange={(value) => set({ view: value })} options={views} />
          </div>
        ) : null}
      </div>
      <DataBlock query={query} rows={8}>
        {(rows) => {
          if (view === 'kanban') return <PipelineBoard applications={rows} showJob={!get('jobId')} empty="Không có hồ sơ phù hợp với bộ lọc." />;
          return (
            <Panel>
              <ApplicationList rows={rows} group={get('group')} />
            </Panel>
          );
        }}
      </DataBlock>
    </>
  );
}
