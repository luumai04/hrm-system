import { Circle, CircleCheck, List, Plus, Search, SquareKanban, Trash2 } from 'lucide-react';
import { useEffect, useState, type Dispatch, type SetStateAction } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { t } from '@i18n';
import { ConfirmDialog, FilterSelect, FormDialog, type FormValues } from '@/components/data/form';
import { DataBlock, Dash, EmptyBlock, KeyValues, PageHeader, Panel, SaveBar, StatusBadge, ViewSwitch } from '@/components/data/page';
import { RowActions } from '@/components/data/table';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fmtSalaryRange } from '@/lib/format';
import { useAction, useFetch } from '@/lib/hooks';
import { CRITERION_KINDS, EDUCATION_LEVELS, jobStatusLabel, toOptions, WORK_TYPES } from '@/lib/labels';
import { leave } from '@/lib/unsaved';
import { cn } from '@/lib/utils';
import { AiRanking } from '@/modules/aie/AiRanking';
import { TalentPool } from '@/modules/aie/TalentPool';
import { RescoreDialog } from '@/modules/aie/RescoreDialog';
import { SuggestCriteria } from '@/modules/aie/SuggestCriteria';
import { AddCandidate } from './AddCandidate';
import { CriteriaRows, totalWeight, fromSuggestion, type Criterion } from './CriteriaRows';
import { Deadline, useJobFields, type JobRow } from './JobsPage';
import { PipelineBoard, SortByAi, type BoardCard } from './PipelineBoard';

interface JobQuestion {
  question: string;
  expected: string | null;
}

interface JobDetail extends JobRow {
  criteria: Criterion[];
  questions: JobQuestion[];
}

const CANDIDATE_VIEWS = [
  { value: 'kanban', label: t('Kanban'), icon: SquareKanban },
  { value: 'table', label: t('Bảng'), icon: List },
];

// F08.1, F05: một tab Ứng viên. Kanban để chuyển giai đoạn, Bảng để so sánh (có quyền AI thì là bảng tổng hợp AI).
function Candidates({ jobId, view, onView }: { jobId: number; view: string; onView: (view: string) => void }) {
  const { can } = useAuth();
  const [talent, setTalent] = useState(false);
  const [sortAi, setSortAi] = useState(false);
  const ranking = view === 'table' && can('aie.result');
  const query = useFetch<{ applications: BoardCard[] }>(ranking ? null : `/rec/jobs/${jobId}/pipeline`);
  return (
    <>
      <div className="mb-2 flex flex-wrap items-center justify-end gap-2">
        {can('rec.report') && can('aie.result') ? <Button variant="outline" size="sm" onClick={() => setTalent(true)}><Search />{t('Tìm trong kho hồ sơ')}</Button> : null}
        {ranking ? null : <SortByAi on={sortAi} onChange={setSortAi} />}
        <ViewSwitch value={view} onChange={onView} options={CANDIDATE_VIEWS} />
      </div>
      {ranking ? (
        <AiRanking jobId={jobId} />
      ) : (
        <DataBlock query={query}>{(data) => <PipelineBoard applications={data.applications} showJob={false} sortAi={sortAi} view={view === 'table' ? 'table' : 'kanban'} empty={t('Chưa có hồ sơ nào.')} />}</DataBlock>
      )}
      <Dialog open={talent} onOpenChange={setTalent}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-5xl">
          <DialogHeader>
            <DialogTitle>{t('Tìm trong kho hồ sơ')}</DialogTitle>
            <DialogDescription>{t('Ứng viên không trúng tuyển hoặc đã rút hồ sơ ở vị trí khác có thể hợp với vị trí này.')}</DialogDescription>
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
    { label: t('Đủ 3 phần JD: mô tả công việc, yêu cầu ứng viên, quyền lợi'), done: Boolean(job.description?.trim() && job.requirements?.trim() && job.benefits?.trim()) },
    { label: t('Bộ tiêu chí có tổng trọng số 100% (đang {total}%)', { total }), done: job.criteria.length > 0 && total === 100 },
  ];
  return (
    <Panel title={t('Trước khi mở tuyển')} actions={canOpen ? <Button size="sm" disabled={opening || steps.some((s) => !s.done)} onClick={onOpen}>{t('Mở tuyển')}</Button> : null}>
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
function JobQuestions({ rows, setRows, canEdit }: { rows: JobQuestion[]; setRows: Dispatch<SetStateAction<JobQuestion[]>>; canEdit: boolean }) {
  const change = (index: number, patch: Partial<JobQuestion>) => setRows((list) => list.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  return (
    <Panel title={t('Câu hỏi chung')}>
      <p className="text-muted-foreground mb-2 text-xs">{t('Câu hỏi được chép vào phiếu đánh giá phỏng vấn khi HR giao phiếu; người phỏng vấn vẫn sửa được trên phiếu của mình.')}</p>
      <ol className="space-y-2">
        {rows.map((row, index) => (
          <li key={index} className="grid gap-2 sm:grid-cols-[24px_3fr_2fr_auto] sm:items-start">
            <span className="num text-muted-foreground pt-2 text-xs">{index + 1}.</span>
            <Textarea aria-label={t('Câu hỏi')} className="min-h-9" rows={1} placeholder={t('Câu hỏi')} disabled={!canEdit} value={row.question} onChange={(e) => change(index, { question: e.target.value })} />
            <Textarea aria-label={t('Ý cần nghe')} className="min-h-9" rows={1} placeholder={t('Ý cần nghe (không bắt buộc)')} disabled={!canEdit} value={row.expected ?? ''} onChange={(e) => change(index, { expected: e.target.value })} />
            {canEdit ? <Button variant="ghost" size="icon" aria-label={t('Xóa câu hỏi')} onClick={() => setRows((list) => list.filter((_, i) => i !== index))}><Trash2 /></Button> : null}
          </li>
        ))}
      </ol>
      {canEdit ? <Button variant="outline" size="sm" className="mt-3" onClick={() => setRows([...rows, { question: '', expected: null }])}><Plus />{t('Thêm câu hỏi')}</Button> : null}
      {!rows.length && !canEdit ? <EmptyBlock>{t('Chưa có câu hỏi chung.')}</EmptyBlock> : null}
    </Panel>
  );
}

function CriteriaEditor({ job, rows, setRows, canEdit }: { job: JobDetail; rows: Criterion[]; setRows: Dispatch<SetStateAction<Criterion[]>>; canEdit: boolean }) {
  const { can } = useAuth();
  const { data: jobs } = useFetch<JobRow[]>('/rec/jobs');
  const [copyFrom, setCopyFrom] = useState('');
  const copy = useAction(() => api.post(`/rec/jobs/${job.id}/criteria/copy`, { fromJobId: Number(copyFrom) }), { refresh: `/rec/jobs/${job.id}`, success: t('Đã sao chép bộ tiêu chí.') });
  const total = totalWeight(rows);
  return (
    <Panel title={<span>{t('Bộ tiêu chí')} <span className={cn('num text-sm font-normal', total === 100 ? 'text-muted-foreground' : 'text-destructive')}>{t('tổng {total}%', { total })}</span></span>}>
      {!rows.length && canEdit ? (
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <FilterSelect value={copyFrom} onChange={setCopyFrom} options={(jobs ?? []).filter((j) => j.id !== job.id).map((j) => ({ value: String(j.id), label: j.title }))} placeholder={t('Sao chép từ vị trí khác')} className="w-64" />
          <Button size="sm" variant="outline" disabled={!copyFrom} onClick={() => copy.mutate()}>{t('Sao chép')}</Button>
        </div>
      ) : null}
      <CriteriaRows
        rows={rows}
        setRows={setRows}
        canEdit={canEdit}
        actions={canEdit && can('aie.result', 'update') ? <SuggestCriteria url={`/aie/jobs/${job.id}/suggest-criteria`} onPick={(picked) => setRows((list) => [...list, ...fromSuggestion(picked)])} /> : null}
      />
      {!rows.length && !canEdit ? <EmptyBlock>{t('Chưa có bộ tiêu chí.')}</EmptyBlock> : null}
    </Panel>
  );
}

// Bộ tiêu chí và câu hỏi chung cùng nằm ở thẻ Thiết lập nên lưu chung một nút; chỉ gửi phần đã sửa.
function JobSetup({ job }: { job: JobDetail }) {
  const { can } = useAuth();
  const canEdit = can('rec.criteria', 'update');
  const [criteria, setCriteria] = useState<Criterion[]>(job.criteria);
  const [questions, setQuestions] = useState<JobQuestion[]>(job.questions);
  const [rescoring, setRescoring] = useState(false);
  useEffect(() => setCriteria(job.criteria), [job.criteria]);
  useEffect(() => setQuestions(job.questions), [job.questions]);
  const changed = (now: unknown, saved: unknown) => JSON.stringify(now) !== JSON.stringify(saved);
  const criteriaChanged = changed(criteria, job.criteria);
  const questionsChanged = changed(questions, job.questions);
  const save = useAction(
    async () => {
      if (criteriaChanged) await api.put(`/rec/jobs/${job.id}/criteria`, criteria);
      if (questionsChanged) await api.put(`/rec/jobs/${job.id}/questions`, questions.map((q) => ({ question: q.question, expected: q.expected || null })));
    },
    { refresh: [`/rec/jobs/${job.id}`, '/aie'], success: t('Đã lưu thiết lập vị trí.'), onDone: () => setRescoring(criteriaChanged && can('aie.result', 'update')) },
  );
  return (
    <>
      <CriteriaEditor job={job} rows={criteria} setRows={setCriteria} canEdit={canEdit} />
      <JobQuestions rows={questions} setRows={setQuestions} canEdit={canEdit} />
      {canEdit ? (
        <SaveBar
          changes={criteriaChanged || questionsChanged}
          busy={save.isPending}
          onSave={() => save.mutate()}
          onReset={() => {
            setCriteria(job.criteria);
            setQuestions(job.questions);
          }}
        />
      ) : null}
      <RescoreDialog jobId={job.id} open={rescoring} onClose={() => setRescoring(false)} />
    </>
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
  const save = useAction((v: FormValues) => api.put(`/rec/jobs/${jobId}`, v), { refresh, success: t('Đã lưu vị trí.'), onDone: () => setEditing(false) });
  const status = useAction((action: string) => api.post(`/rec/jobs/${jobId}/status`, { action }), { refresh, success: t('Đã đổi trạng thái.'), onDone: () => setClosing(false) });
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
              back="/tuyen-dung/vi-tri"
              note={
                <span className="flex flex-wrap items-center gap-2">
                  <span className="code">{job.code}</span> {t('{departmentName}, cần {quantity} người', { departmentName: job.departmentName, quantity: job.quantity })} <StatusBadge code={job.status} label={jobStatusLabel(job.status)} />
                </span>
              }
              actions={
                manage ? (
                  <>
                    {job.status === 'OPEN' && can('rec.candidate', 'create') ? <Button onClick={() => setAdding(true)}><Plus />{t('Thêm ứng viên')}</Button> : null}
                    {canOpen ? <Button disabled={status.isPending} onClick={() => status.mutate('OPEN')}>{t('Mở tuyển')}</Button> : null}
                    {job.status !== 'CLOSED' ? (
                      <RowActions
                        header
                        label={t('Thao tác khác với vị trí')}
                        items={[
                          { label: t('Sửa thông tin và JD'), onSelect: () => setEditing(true) },
                          job.status === 'OPEN' && { label: t('Tạm dừng tuyển'), onSelect: () => status.mutate('PAUSE') },
                          { label: t('Đóng vị trí'), danger: true, onSelect: () => setClosing(true) },
                        ]}
                      />
                    ) : null}
                  </>
                ) : null
              }
            />
            <Tabs value={tab} onValueChange={(value) => leave(() => setParam('tab', value === 'setup' ? 'setup' : 'candidates'))}>
              <TabsList>
                <TabsTrigger value="candidates">{t('Ứng viên@@menu')}</TabsTrigger>
                <TabsTrigger value="setup">{t('Thiết lập vị trí')}</TabsTrigger>
              </TabsList>
              <TabsContent value="candidates">
                {can('rec.pipeline') || can('aie.result') ? <Candidates jobId={jobId} view={view} onView={(v) => setParam('view', v === 'table' ? 'table' : '')} /> : <EmptyBlock>{t('Bạn chưa có quyền xem hồ sơ của vị trí này.')}</EmptyBlock>}
              </TabsContent>
              <TabsContent value="setup" className="space-y-4">
                {job.status === 'DRAFT' ? <OpenChecklist job={job} canOpen={manage} opening={status.isPending} onOpen={() => status.mutate('OPEN')} /> : null}
                <Panel title={t('Thông tin chung')} actions={manage && job.status !== 'CLOSED' ? <Button size="sm" variant="outline" onClick={() => setEditing(true)}>{t('Sửa')}</Button> : null}>
                  <KeyValues
                    items={[
                      { label: t('Chức danh'), value: job.positionName },
                      { label: t('Người phụ trách'), value: job.ownerName },
                      { label: t('Hạn nhận hồ sơ'), value: job.deadline ? <Deadline date={job.deadline} open={job.status === 'OPEN'} /> : null },
                      { label: t('Loại hình'), value: WORK_TYPES[job.workType] },
                      { label: t('Nơi làm việc'), value: job.workplace },
                      { label: t('Mức lương'), value: fmtSalaryRange(job.salaryMin, job.salaryMax) },
                      { label: t('Kinh nghiệm yêu cầu'), value: job.experience },
                      { label: t('Trình độ tối thiểu'), value: job.educationLevel ? EDUCATION_LEVELS[job.educationLevel] : null },
                    ]}
                  />
                </Panel>
                <Panel title={t('Mô tả công việc (JD)')} actions={manage && job.status !== 'CLOSED' ? <Button size="sm" variant="outline" onClick={() => setEditing(true)}>{t('Sửa JD')}</Button> : null}>
                  <dl className="space-y-3">
                    {[[t('Mô tả công việc'), job.description], [t('Yêu cầu ứng viên'), job.requirements], [t('Quyền lợi'), job.benefits]].map(([label, value]) => (
                      <div key={label}>
                        <dt className="font-medium">{label}</dt>
                        <dd className="whitespace-pre-line">{value || <Dash />}</dd>
                      </div>
                    ))}
                  </dl>
                </Panel>
                <JobSetup job={job} />
              </TabsContent>
            </Tabs>
            <FormDialog open={editing} onOpenChange={setEditing} title={t('Sửa vị trí')} wide busy={save.isPending} initial={job as unknown as FormValues} fields={fields} onSubmit={(v) => save.mutate(v)} />
            <AddCandidate jobId={jobId} open={adding} onOpenChange={setAdding} />
            <ConfirmDialog open={closing} onOpenChange={setClosing} title={t('Đóng vị trí')} description={t('Hồ sơ chưa kết thúc sẽ tự chuyển Không trúng tuyển với lý do Vị trí đã đóng, các vòng đã lên lịch bị hủy.')} confirmLabel={t('Đóng vị trí')} danger busy={status.isPending} onConfirm={() => status.mutate('CLOSE')} />
          </>
        );
      }}
    </DataBlock>
  );
}
