import { Circle, CircleCheck, List, MoreHorizontal, Plus, Search, SquareKanban, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { ConfirmDialog, FilterSelect, FormDialog, type FormValues } from '@/components/data/form';
import { DataBlock, Dash, EmptyBlock, KeyValues, PageHeader, Panel, StatusBadge, ViewSwitch } from '@/components/data/page';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fmtSalaryRange } from '@/lib/format';
import { useAction, useFetch } from '@/lib/hooks';
import { CRITERION_KINDS, EDUCATION_LEVELS, toOptions, WORK_TYPES } from '@/lib/labels';
import { cn } from '@/lib/utils';
import { AiRanking } from '@/modules/aie/AiRanking';
import { TalentPool } from '@/modules/aie/TalentPool';
import { SuggestCriteria } from '@/modules/aie/SuggestCriteria';
import { AddCandidate } from './AddCandidate';
import { Deadline, jobStatusLabel, useJobFields, type JobRow } from './JobsPage';
import { PipelineBoard, type BoardCard } from './PipelineBoard';

interface Criterion {
  name: string;
  groupName: string;
  level: string;
  weight: number;
  kind: 'REQUIRED' | 'PREFERRED';
  // Chỉ đánh giá khi phỏng vấn, AI bỏ qua khi chấm CV (chốt 13/12/2026).
  interviewOnly: boolean;
}

interface JobQuestion {
  question: string;
  expected: string | null;
}

interface JobDetail extends JobRow {
  criteria: Criterion[];
  questions: JobQuestion[];
}

const CANDIDATE_VIEWS = [
  { value: 'kanban', label: 'Kanban', icon: SquareKanban },
  { value: 'table', label: 'Bảng', icon: List },
];

// F08.1, F05: một tab Ứng viên. Kanban để chuyển giai đoạn, Bảng để so sánh (có quyền AI thì là bảng tổng hợp AI).
function Candidates({ jobId, view, onView }: { jobId: number; view: string; onView: (view: string) => void }) {
  const { can } = useAuth();
  const [talent, setTalent] = useState(false);
  const query = useFetch<{ applications: BoardCard[] }>(view === 'table' && can('aie.result') ? null : `/rec/jobs/${jobId}/pipeline`);
  return (
    <>
      <div className="mb-2 flex flex-wrap items-center justify-end gap-2">
        {can('rec.report') && can('aie.result') ? <Button variant="outline" size="sm" onClick={() => setTalent(true)}><Search />Tìm trong kho hồ sơ</Button> : null}
        <ViewSwitch value={view} onChange={onView} options={CANDIDATE_VIEWS} />
      </div>
      {view === 'table' && can('aie.result') ? (
        <AiRanking jobId={jobId} />
      ) : (
        <DataBlock query={query}>{(data) => <PipelineBoard applications={data.applications} showJob={false} view={view === 'table' ? 'table' : 'kanban'} empty="Chưa có hồ sơ nào. Bấm Thêm ứng viên để tải một hoặc nhiều CV." />}</DataBlock>
      )}
      <Dialog open={talent} onOpenChange={setTalent}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-5xl">
          <DialogHeader>
            <DialogTitle>Tìm trong kho hồ sơ</DialogTitle>
            <DialogDescription>Ứng viên đã Loại hoặc Rút ở vị trí khác có thể hợp với vị trí này.</DialogDescription>
          </DialogHeader>
          {talent ? <TalentPool jobId={jobId} /> : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

// Vị trí Nháp: nói rõ còn thiếu gì trước khi Mở tuyển (điều kiện của BR-REC-04 ở back-end).
function OpenChecklist({ job, canOpen, opening, onOpen }: { job: JobDetail; canOpen: boolean; opening: boolean; onOpen: () => void }) {
  const total = job.criteria.reduce((sum, c) => sum + Number(c.weight), 0);
  const steps = [
    { label: 'Đủ 3 phần JD: mô tả công việc, yêu cầu ứng viên, quyền lợi', done: Boolean(job.description?.trim() && job.requirements?.trim() && job.benefits?.trim()) },
    { label: `Bộ tiêu chí có tổng trọng số 100% (đang ${total}%)`, done: job.criteria.length > 0 && total === 100 },
  ];
  return (
    <Panel title="Trước khi mở tuyển" actions={canOpen ? <Button size="sm" disabled={opening || steps.some((s) => !s.done)} onClick={onOpen}>Mở tuyển</Button> : null}>
      <ul className="space-y-1.5">
        {steps.map((s) => (
          <li key={s.label} className="flex items-center gap-2">
            {s.done ? <CircleCheck aria-hidden className="text-primary size-4" /> : <Circle aria-hidden className="text-muted-foreground size-4" />}
            <span className={s.done ? 'text-muted-foreground' : undefined}>{s.label}</span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

// Câu hỏi chung: mọi ứng viên của vị trí được hỏi như nhau, chép vào phiếu khi HR giao phiếu (chốt 13/12/2026).
function JobQuestions({ job }: { job: JobDetail }) {
  const { can } = useAuth();
  const canEdit = can('rec.criteria', 'update');
  const [rows, setRows] = useState<JobQuestion[]>(job.questions);
  useEffect(() => setRows(job.questions), [job.questions]);
  const save = useAction(() => api.put(`/rec/jobs/${job.id}/questions`, rows.map((r) => ({ question: r.question, expected: r.expected || null }))), { refresh: `/rec/jobs/${job.id}`, success: 'Đã lưu câu hỏi chung.' });
  const change = (index: number, patch: Partial<JobQuestion>) => setRows((list) => list.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  return (
    <Panel title="Câu hỏi chung" actions={canEdit ? <Button size="sm" disabled={save.isPending} onClick={() => save.mutate()}>Lưu câu hỏi</Button> : null}>
      <p className="text-muted-foreground mb-2 text-xs">Hỏi mọi ứng viên của vị trí để so sánh công bằng. Câu hỏi được chép vào phiếu phỏng vấn khi HR giao phiếu; người phỏng vấn vẫn sửa được trên phiếu của mình.</p>
      <ol className="space-y-2">
        {rows.map((row, index) => (
          <li key={index} className="grid gap-2 sm:grid-cols-[24px_3fr_2fr_auto] sm:items-start">
            <span className="num text-muted-foreground pt-2 text-xs">{index + 1}.</span>
            <Textarea aria-label="Câu hỏi" className="min-h-9" rows={1} placeholder="Câu hỏi" disabled={!canEdit} value={row.question} onChange={(e) => change(index, { question: e.target.value })} />
            <Textarea aria-label="Ý cần nghe" className="min-h-9" rows={1} placeholder="Ý cần nghe (không bắt buộc)" disabled={!canEdit} value={row.expected ?? ''} onChange={(e) => change(index, { expected: e.target.value })} />
            {canEdit ? <Button variant="ghost" size="icon" aria-label="Xóa câu hỏi" onClick={() => setRows((list) => list.filter((_, i) => i !== index))}><Trash2 /></Button> : null}
          </li>
        ))}
      </ol>
      {canEdit ? <Button variant="outline" size="sm" className="mt-3" onClick={() => setRows([...rows, { question: '', expected: null }])}><Plus />Thêm câu hỏi</Button> : null}
      {!rows.length && !canEdit ? <EmptyBlock>Chưa có câu hỏi chung.</EmptyBlock> : null}
    </Panel>
  );
}

function CriteriaEditor({ job }: { job: JobDetail }) {
  const { can } = useAuth();
  const canEdit = can('rec.criteria', 'update');
  const [rows, setRows] = useState<Criterion[]>(job.criteria);
  const { data: groups } = useFetch<{ key: string; value: string[] }[]>(canEdit ? '/settings/rec' : null);
  const { data: jobs } = useFetch<JobRow[]>('/rec/jobs');
  const [copyFrom, setCopyFrom] = useState('');
  useEffect(() => setRows(job.criteria), [job.criteria]);
  const groupOptions = (groups?.find((g) => g.key === 'rec.criteria_groups')?.value ?? []).map((value) => ({ value, label: value }));
  const save = useAction(() => api.put(`/rec/jobs/${job.id}/criteria`, rows), { refresh: `/rec/jobs/${job.id}`, success: 'Đã lưu bộ tiêu chí.' });
  const copy = useAction(() => api.post(`/rec/jobs/${job.id}/criteria/copy`, { fromJobId: Number(copyFrom) }), { refresh: `/rec/jobs/${job.id}`, success: 'Đã sao chép bộ tiêu chí.' });
  const total = rows.reduce((sum, r) => sum + Number(r.weight), 0);
  const change = (index: number, patch: Partial<Criterion>) => setRows((list) => list.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  return (
    <Panel
      title={<span>Bộ tiêu chí <span className={cn('num text-sm font-normal', total === 100 ? 'text-muted-foreground' : 'text-destructive')}>tổng {total}%</span></span>}
      actions={canEdit ? <Button size="sm" disabled={save.isPending} onClick={() => save.mutate()}>Lưu bộ tiêu chí</Button> : null}
    >
      {!rows.length && canEdit ? (
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <FilterSelect value={copyFrom} onChange={setCopyFrom} options={(jobs ?? []).filter((j) => j.id !== job.id).map((j) => ({ value: String(j.id), label: j.title }))} placeholder="Sao chép từ vị trí khác" className="w-64" />
          <Button size="sm" variant="outline" disabled={!copyFrom} onClick={() => copy.mutate()}>Sao chép</Button>
        </div>
      ) : null}
      <div className="space-y-2">
        {rows.map((row, index) => (
          <div key={index} className="grid gap-2 sm:grid-cols-[2fr_1fr_2fr_70px_110px_80px_auto] sm:items-center">
            <Input aria-label="Tên tiêu chí" placeholder="Tên tiêu chí" disabled={!canEdit} value={row.name} onChange={(e) => change(index, { name: e.target.value })} />
            <FilterSelect value={row.groupName} onChange={(groupName) => change(index, { groupName })} options={groupOptions} placeholder="Nhóm" className="w-full" />
            <Input aria-label="Mức yêu cầu" placeholder="Mức yêu cầu" disabled={!canEdit} value={row.level} onChange={(e) => change(index, { level: e.target.value })} />
            <Input aria-label="Trọng số" type="number" disabled={!canEdit} value={row.weight} onChange={(e) => change(index, { weight: Number(e.target.value) })} />
            <FilterSelect value={row.kind} onChange={(kind) => change(index, { kind: (kind || 'PREFERRED') as Criterion['kind'] })} options={toOptions(CRITERION_KINDS)} placeholder="Loại" className="w-full" />
            <label className="flex items-center gap-1.5 text-sm" title="Chỉ đánh giá khi phỏng vấn, AI không chấm tiêu chí này từ CV">
              <Checkbox disabled={!canEdit} checked={row.interviewOnly} onCheckedChange={(v) => change(index, { interviewOnly: v === true })} />
              Chỉ PV
            </label>
            {canEdit ? <Button variant="ghost" size="icon" aria-label="Xóa tiêu chí" onClick={() => setRows((list) => list.filter((_, i) => i !== index))}><Trash2 /></Button> : null}
          </div>
        ))}
      </div>
      {canEdit ? <Button variant="outline" size="sm" className="mt-3" onClick={() => setRows([...rows, { name: '', groupName: '', level: '', weight: 0, kind: 'PREFERRED', interviewOnly: false }])}><Plus />Thêm tiêu chí</Button> : null}
      {canEdit && can('aie.result', 'update') ? <SuggestCriteria jobId={job.id} onPick={(picked) => setRows((list) => [...list, ...picked.map((p) => ({ ...p, interviewOnly: false }))])} /> : null}
      {rows.length ? <p className="text-muted-foreground mt-3 text-xs">Tiêu chí "Chỉ PV" (giao tiếp, thái độ...) chỉ chấm trong phiếu phỏng vấn; AI chấm CV trên các tiêu chí còn lại.</p> : null}
      {!rows.length && !canEdit ? <EmptyBlock>Chưa có bộ tiêu chí.</EmptyBlock> : null}
    </Panel>
  );
}

export function JobDetailPage() {
  const { can } = useAuth();
  const { id } = useParams();
  const [search, setSearch] = useSearchParams();
  const jobId = Number(id);
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [closing, setClosing] = useState(false);
  const query = useFetch<JobDetail>(`/rec/jobs/${jobId}`);
  const fields = useJobFields();
  const refresh = '/rec';
  const save = useAction((v: FormValues) => api.put(`/rec/jobs/${jobId}`, v), { refresh, success: 'Đã lưu vị trí.', onDone: () => setEditing(false) });
  const status = useAction((action: string) => api.post(`/rec/jobs/${jobId}/status`, { action }), { refresh, success: 'Đã đổi trạng thái.', onDone: () => setClosing(false) });
  const manage = can('rec.job', 'update');
  // Link cũ ?tab=ai (thông báo AI đã chấm xong) mở bảng so sánh.
  const view = search.get('view') === 'table' || search.get('tab') === 'ai' ? 'table' : 'kanban';
  const setParam = (key: string, value: string) =>
    setSearch((current) => {
      const next = new URLSearchParams(current);
      next.delete('tab');
      if (value) next.set(key, value);
      else next.delete(key);
      if (key === 'tab' && view === 'table') next.set('view', 'table');
      return next;
    }, { replace: true });
  return (
    <DataBlock query={query} rows={6}>
      {(job) => {
        const tab = search.get('tab') === 'setup' || (!search.get('tab') && !search.get('view') && job.status === 'DRAFT') ? 'setup' : 'candidates';
        const canOpen = manage && ['DRAFT', 'PAUSED'].includes(job.status);
        return (
          <>
            <PageHeader
              title={job.title}
              note={
                <span className="flex flex-wrap items-center gap-2">
                  <span className="code">{job.code}</span> {job.departmentName}, cần {job.quantity} người <StatusBadge code={job.status} label={jobStatusLabel(job.status)} />
                </span>
              }
              actions={
                manage ? (
                  <>
                    {job.status === 'OPEN' && can('rec.candidate', 'create') ? <Button size="sm" onClick={() => setAdding(true)}><Plus />Thêm ứng viên</Button> : null}
                    {canOpen ? <Button size="sm" disabled={status.isPending} onClick={() => status.mutate('OPEN')}>Mở tuyển</Button> : null}
                    {job.status !== 'CLOSED' ? (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="outline" size="icon" className="size-8" aria-label="Thao tác khác với vị trí"><MoreHorizontal /></Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onSelect={() => setEditing(true)}>Sửa thông tin và JD</DropdownMenuItem>
                          {job.status === 'OPEN' ? <DropdownMenuItem onSelect={() => status.mutate('PAUSE')}>Tạm dừng tuyển</DropdownMenuItem> : null}
                          <DropdownMenuItem onSelect={() => setClosing(true)}>Đóng vị trí</DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    ) : null}
                  </>
                ) : null
              }
            />
            <Tabs value={tab} onValueChange={(value) => setParam('tab', value === 'setup' ? 'setup' : 'candidates')}>
              <TabsList>
                <TabsTrigger value="candidates">Ứng viên</TabsTrigger>
                <TabsTrigger value="setup">Thiết lập vị trí</TabsTrigger>
              </TabsList>
              <TabsContent value="candidates">
                {can('rec.pipeline') || can('aie.result') ? <Candidates jobId={jobId} view={view} onView={(v) => setParam('view', v === 'table' ? 'table' : '')} /> : <EmptyBlock>Bạn chưa có quyền xem hồ sơ của vị trí này.</EmptyBlock>}
              </TabsContent>
              <TabsContent value="setup" className="space-y-4">
                {job.status === 'DRAFT' ? <OpenChecklist job={job} canOpen={manage} opening={status.isPending} onOpen={() => status.mutate('OPEN')} /> : null}
                <Panel title="Thông tin chung" actions={manage && job.status !== 'CLOSED' ? <Button size="sm" variant="outline" onClick={() => setEditing(true)}>Sửa</Button> : null}>
                  <KeyValues
                    items={[
                      { label: 'Chức danh', value: job.positionName },
                      { label: 'Người phụ trách', value: job.ownerName },
                      { label: 'Hạn nhận hồ sơ', value: job.deadline ? <Deadline date={job.deadline} open={job.status === 'OPEN'} /> : null },
                      { label: 'Hình thức', value: WORK_TYPES[job.workType] },
                      { label: 'Nơi làm việc', value: job.workplace },
                      { label: 'Mức lương', value: fmtSalaryRange(job.salaryMin, job.salaryMax) },
                      { label: 'Kinh nghiệm yêu cầu', value: job.experience },
                      { label: 'Trình độ tối thiểu', value: job.educationLevel ? EDUCATION_LEVELS[job.educationLevel] : null },
                    ]}
                  />
                </Panel>
                <Panel title="Mô tả công việc (JD)" actions={manage && job.status !== 'CLOSED' ? <Button size="sm" variant="outline" onClick={() => setEditing(true)}>Sửa JD</Button> : null}>
                  <dl className="space-y-3">
                    {[['Mô tả công việc', job.description], ['Yêu cầu ứng viên', job.requirements], ['Quyền lợi', job.benefits]].map(([label, value]) => (
                      <div key={label}>
                        <dt className="font-medium">{label}</dt>
                        <dd className="whitespace-pre-line">{value || <Dash />}</dd>
                      </div>
                    ))}
                  </dl>
                </Panel>
                <CriteriaEditor job={job} />
                <JobQuestions job={job} />
              </TabsContent>
            </Tabs>
            <FormDialog open={editing} onOpenChange={setEditing} title="Sửa vị trí" wide busy={save.isPending} initial={job as unknown as FormValues} fields={fields} onSubmit={(v) => save.mutate(v)} />
            <AddCandidate jobId={jobId} open={adding} onOpenChange={setAdding} />
            <ConfirmDialog open={closing} onOpenChange={setClosing} title="Đóng vị trí" description="Hồ sơ chưa kết thúc sẽ tự chuyển Loại với lý do Vị trí đã đóng, các vòng đã lên lịch bị hủy." confirmLabel="Đóng vị trí" busy={status.isPending} onConfirm={() => status.mutate('CLOSE')} />
          </>
        );
      }}
    </DataBlock>
  );
}
