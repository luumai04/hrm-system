import { List, SquareKanban } from 'lucide-react';
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { t } from '@i18n';
import { FilterBar, FilterSelect } from '@/components/data/form';
import { DataBlock, Dash, PageHeader, Panel, StatusBadge, ViewSwitch } from '@/components/data/page';
import { DataTable } from '@/components/data/table';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/lib/auth';
import { fmtDate, fmtNumber } from '@/lib/format';
import { useFetch } from '@/lib/hooks';
import { BOARD_STAGES, ENDED_STAGES, OUTCOMES, stageLabel } from '@/lib/labels';
import { AiScore, PipelineBoard, SortByAi, SubStatusTag, type SubStatus } from './PipelineBoard';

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
  offerAccepted: boolean;
  subStatus: SubStatus | null;
  createdAt: string;
}

const STAGE_ORDER = [...BOARD_STAGES, ...ENDED_STAGES];
const STAGES = STAGE_ORDER.map((value) => ({ value, label: stageLabel(value) }));

const VIEWS = [
  { value: 'kanban', label: t('Kanban'), icon: SquareKanban },
  { value: 'list', label: t('Danh sách'), icon: List },
];

const GROUPS: Record<string, { label: string; of: (r: ApplicationRow) => string; order?: (r: ApplicationRow) => number }> = {
  stage: { label: t('Giai đoạn'), of: (r) => stageLabel(r.stage), order: (r) => STAGE_ORDER.indexOf(r.stage) },
  job: { label: t('Vị trí'), of: (r) => r.jobTitle },
  source: { label: t('Nguồn'), of: (r) => r.source ?? t('Chưa rõ nguồn') },
};

function ApplicationList({ rows, group }: { rows: ApplicationRow[]; group: string }) {
  const navigate = useNavigate();
  const grouping = GROUPS[group];
  const sorted = grouping ? [...rows].sort((a, b) => (grouping.order ? grouping.order(a) - grouping.order(b) : grouping.of(a).localeCompare(grouping.of(b), 'vi'))) : rows;
  return (
    <DataTable
      rows={sorted}
      pageSize={20}
      rowKey={(r) => r.id}
      onRowClick={(r) => navigate(`/tuyen-dung/ho-so/${r.id}`)}
      groupBy={grouping?.of}
      empty={t('Không có hồ sơ phù hợp với bộ lọc.')}
      columns={[
        {
          header: t('Họ tên'),
          primary: true,
          cell: (r) => (
            <>
              <span className="block">{r.fullName}</span>
              {r.email ?? r.phone ? <span className="text-muted-foreground block text-xs font-normal">{r.email ?? r.phone}</span> : null}
            </>
          ),
        },
        { header: t('Vị trí'), cell: (r) => r.jobTitle, wrap: true },
        { header: t('Điểm AI'), cell: (r) => <AiScore score={r.aiScore} stale={r.aiStale} />, align: 'right' },
        { header: t('Điểm PV'), cell: (r) => (r.interviewScore === null ? <Dash /> : fmtNumber(r.interviewScore, 1)), align: 'right' },
        { header: t('Ngày nộp'), cell: (r) => <span className="num">{fmtDate(r.createdAt.slice(0, 10))}</span>, hideOnMobile: true },
        { header: t('Giai đoạn'), cell: (r) => (
            <span className="flex flex-wrap items-center gap-x-2 sm:flex-col sm:items-start sm:gap-0.5">
              <StatusBadge code={r.stage} label={stageLabel(r.stage)} />
              <span className="num text-muted-foreground text-xs">{t('từ {date}', { date: fmtDate(r.stageAt.slice(0, 10)) })}</span>
            </span>
          ) },
        { header: t('Trạng thái'), cell: (r) => <SubStatusTag value={r.subStatus} /> },
      ]}
    />
  );
}

export function CandidatesPage() {
  const { can } = useAuth();
  const [params, setParams] = useSearchParams();
  const [sortAi, setSortAi] = useState(false);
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
  const sources = (settings?.find((s) => s.key === 'rec.sources')?.value ?? []).map((value) => ({ value, label: t(value) }));
  const count = query.data ? t('{n} hồ sơ{x}', { n: query.data.length, x: query.data.length >= 300 ? t(', hiển thị 300 hồ sơ mới nhất, hãy lọc theo vị trí để xem đủ') : '' }) : undefined;

  return (
    <>
      <PageHeader title={t('Ứng viên@@menu')} note={count} actions={views.length > 1 ? <ViewSwitch value={view} onChange={(value) => set({ view: value })} options={views} /> : null} />
      <FilterBar>
        <Input className="h-8 max-sm:col-span-2 sm:w-72" placeholder={t('Tìm theo tên, email, số điện thoại')} aria-label={t('Tìm ứng viên')} value={get('q')} onChange={(e) => set({ q: e.target.value })} />
        <FilterSelect value={get('jobId')} onChange={(jobId) => set({ jobId })} options={(jobs ?? []).map((j) => ({ value: String(j.id), label: j.title }))} placeholder={t('Tất cả vị trí')} />
        {isHr ? <FilterSelect value={get('source')} onChange={(source) => set({ source })} options={sources} placeholder={t('Tất cả nguồn')} /> : null}
        {/* Tag kết quả tách khỏi giai đoạn: lọc được, chẳng hạn, người đã Đạt mà chưa gửi offer (chốt 13/12/2026). */}
        <FilterSelect value={get('outcome')} onChange={(outcome) => set({ outcome })} options={Object.entries(OUTCOMES).map(([value, o]) => ({ value, label: o.label }))} placeholder={t('Mọi kết quả')} />
        {view === 'list' ? (
          <>
            <FilterSelect value={stage} onChange={(value) => set({ stage: value })} options={STAGES} placeholder={t('Tất cả giai đoạn')} />
            <FilterSelect value={get('group')} onChange={(group) => set({ group })} options={Object.entries(GROUPS).map(([value, g]) => ({ value, label: t('Nhóm theo {label}', { label: g.label.toLowerCase() }) }))} placeholder={t('Không nhóm')} />
          </>
        ) : null}
        {view === 'kanban' ? <SortByAi on={sortAi} onChange={setSortAi} /> : null}
      </FilterBar>
      <DataBlock query={query} rows={8}>
        {(rows) => {
          if (view === 'kanban') return <PipelineBoard applications={rows} showJob={!get('jobId')} sortAi={sortAi} empty={t('Không có hồ sơ phù hợp với bộ lọc.')} />;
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
