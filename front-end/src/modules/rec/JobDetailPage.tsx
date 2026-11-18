import { List, Plus, SquareKanban, Trash2, Upload } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { ConfirmDialog, FilterSelect, FormDialog, toFormData, type FormValues } from '@/components/data/form';
import { DataBlock, Dash, EmptyBlock, KeyValues, PageHeader, Panel, StatusBadge, ViewSwitch } from '@/components/data/page';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fmtSalaryRange } from '@/lib/format';
import { useAction, useFetch } from '@/lib/hooks';
import { CRITERION_KINDS, EDUCATION_LEVELS, toOptions, WORK_TYPES } from '@/lib/labels';
import { cn } from '@/lib/utils';
import { AiRanking } from '@/modules/aie/AiRanking';
import { TalentPool } from '@/modules/aie/TalentPool';
import { SuggestCriteria } from '@/modules/aie/SuggestCriteria';
import { candidateProfileFields } from './candidateFields';
import { Deadline, jobStatusLabel, useJobFields, type JobRow } from './JobsPage';
import { PipelineBoard, type BoardCard } from './PipelineBoard';

interface Criterion {
  name: string;
  groupName: string;
  level: string;
  weight: number;
  kind: 'REQUIRED' | 'PREFERRED';
}

interface JobDetail extends JobRow {
  criteria: Criterion[];
}

const PIPELINE_VIEWS = [
  { value: 'kanban', label: 'Kanban', icon: SquareKanban },
  { value: 'table', label: 'Bảng', icon: List },
];

// F08.1: Kanban hoặc bảng.
function Pipeline({ jobId }: { jobId: number }) {
  const [view, setView] = useState<'kanban' | 'table'>('kanban');
  const query = useFetch<{ applications: BoardCard[] }>(`/rec/jobs/${jobId}/pipeline`);
  return (
    <>
      <div className="mb-2 flex justify-end">
        <ViewSwitch value={view} onChange={(v) => setView(v as 'kanban' | 'table')} options={PIPELINE_VIEWS} />
      </div>
      <DataBlock query={query}>{(data) => <PipelineBoard applications={data.applications} showJob={false} view={view} empty="Chưa có hồ sơ nào. Bấm Thêm ứng viên hoặc Tải nhiều CV để bắt đầu." />}</DataBlock>
    </>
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
          <div key={index} className="grid gap-2 sm:grid-cols-[2fr_1fr_2fr_70px_110px_auto]">
            <Input aria-label="Tên tiêu chí" placeholder="Tên tiêu chí" disabled={!canEdit} value={row.name} onChange={(e) => change(index, { name: e.target.value })} />
            <FilterSelect value={row.groupName} onChange={(groupName) => change(index, { groupName })} options={groupOptions} placeholder="Nhóm" className="w-full" />
            <Input aria-label="Mức yêu cầu" placeholder="Mức yêu cầu" disabled={!canEdit} value={row.level} onChange={(e) => change(index, { level: e.target.value })} />
            <Input aria-label="Trọng số" type="number" disabled={!canEdit} value={row.weight} onChange={(e) => change(index, { weight: Number(e.target.value) })} />
            <FilterSelect value={row.kind} onChange={(kind) => change(index, { kind: (kind || 'PREFERRED') as Criterion['kind'] })} options={toOptions(CRITERION_KINDS)} placeholder="Loại" className="w-full" />
            {canEdit ? <Button variant="ghost" size="icon" aria-label="Xóa tiêu chí" onClick={() => setRows((list) => list.filter((_, i) => i !== index))}><Trash2 /></Button> : null}
          </div>
        ))}
      </div>
      {canEdit ? <Button variant="outline" size="sm" className="mt-3" onClick={() => setRows([...rows, { name: '', groupName: '', level: '', weight: 0, kind: 'PREFERRED' }])}><Plus />Thêm tiêu chí</Button> : null}
      {canEdit && can('aie.result', 'update') ? <SuggestCriteria jobId={job.id} onPick={(picked) => setRows((list) => [...list, ...picked])} /> : null}
      {!rows.length && !canEdit ? <EmptyBlock>Chưa có bộ tiêu chí.</EmptyBlock> : null}
    </Panel>
  );
}

function AddCandidate({ jobId, open, onOpenChange }: { jobId: number; open: boolean; onOpenChange: (open: boolean) => void }) {
  const { data: settings } = useFetch<{ key: string; value: string[] }[]>(open ? '/settings/rec' : null);
  const [duplicate, setDuplicate] = useState<{ values: FormValues; message: string; candidateId?: number } | null>(null);
  const pendingValues = useRef<FormValues>({});
  const sources = (settings?.find((s) => s.key === 'rec.sources')?.value ?? []).map((value) => ({ value, label: value }));
  const refresh = '/rec';
  const done = () => {
    onOpenChange(false);
    setDuplicate(null);
  };
  const create = useAction((v: FormValues) => api.post(`/rec/jobs/${jobId}/candidates`, toFormData(v)), {
    refresh,
    success: 'Đã thêm ứng viên.',
    onDone: done,
    onError: (error: ApiError) => {
      if (error.code !== 'MSG-REC-02') return false;
      setDuplicate({ values: pendingValues.current, message: error.message, candidateId: error.details?.candidateId });
      return true;
    },
  });
  const attach = useAction(() => api.post(`/rec/jobs/${jobId}/candidates/existing`, toFormData({ candidateId: duplicate?.candidateId, cv: duplicate?.values.cv })), { refresh, success: 'Đã dùng hồ sơ có sẵn.', onDone: done });
  const submit = (values: FormValues) => {
    pendingValues.current = values;
    create.mutate(values);
  };
  return (
    <>
      <FormDialog
        open={open}
        onOpenChange={onOpenChange}
        title="Thêm ứng viên"
        wide
        busy={create.isPending}
        fields={[
          { name: 'fullName', label: 'Họ và tên', required: true, full: true, section: 'Liên hệ và CV' },
          { name: 'email', label: 'Email', type: 'email', help: 'Cần có email hoặc số điện thoại', section: 'Liên hệ và CV' },
          { name: 'phone', label: 'Số điện thoại', section: 'Liên hệ và CV' },
          { name: 'source', label: 'Nguồn', type: 'select', required: true, options: sources, section: 'Liên hệ và CV' },
          { name: 'cv', label: 'CV', type: 'file', required: true, accept: '.pdf,.docx', help: 'PDF hoặc DOCX', section: 'Liên hệ và CV' },
          ...candidateProfileFields,
          { name: 'note', label: 'Ghi chú nội bộ', type: 'textarea', full: true, help: 'Chỉ HR thấy', section: 'Ghi chú' },
          { name: 'consent', label: 'Ứng viên đồng ý xử lý dữ liệu cá nhân', type: 'bool', full: true, section: 'Ghi chú' },
        ]}
        onSubmit={submit}
      />
      <ConfirmDialog
        open={Boolean(duplicate)}
        onOpenChange={() => setDuplicate(null)}
        title="Ứng viên có thể bị trùng"
        description={duplicate?.message ?? ''}
        confirmLabel="Dùng hồ sơ có sẵn"
        busy={attach.isPending}
        onConfirm={() => attach.mutate()}
      />
    </>
  );
}


export function JobDetailPage() {
  const { can } = useAuth();
  const { id } = useParams();
  const [search] = useSearchParams();
  const jobId = Number(id);
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [bulk, setBulk] = useState(false);
  const [closing, setClosing] = useState(false);
  const query = useFetch<JobDetail>(`/rec/jobs/${jobId}`);
  const fields = useJobFields();
  const refresh = '/rec';
  const save = useAction((v: FormValues) => api.put(`/rec/jobs/${jobId}`, v), { refresh, success: 'Đã lưu vị trí.', onDone: () => setEditing(false) });
  const status = useAction((action: string) => api.post(`/rec/jobs/${jobId}/status`, { action }), { refresh, success: 'Đã đổi trạng thái.', onDone: () => setClosing(false) });
  const upload = useAction((v: FormValues) => api.post<unknown[]>(`/rec/jobs/${jobId}/candidates/bulk`, toFormData(v)), {
    refresh,
    onDone: (rows: unknown[]) => {
      setBulk(false);
      toast.success(`Đã tải ${rows.length} CV, hãy xác nhận từng hồ sơ.`);
    },
  });
  const manage = can('rec.job', 'update');
  return (
    <DataBlock query={query} rows={6}>
      {(job) => (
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
                  {job.status !== 'CLOSED' ? <Button variant="outline" size="sm" onClick={() => setEditing(true)}>Sửa JD</Button> : null}
                  {['DRAFT', 'PAUSED'].includes(job.status) ? <Button size="sm" onClick={() => status.mutate('OPEN')}>Mở tuyển</Button> : null}
                  {job.status === 'OPEN' ? <Button variant="outline" size="sm" onClick={() => status.mutate('PAUSE')}>Tạm dừng</Button> : null}
                  {job.status !== 'CLOSED' ? <Button variant="outline" size="sm" onClick={() => setClosing(true)}>Đóng vị trí</Button> : null}
                  {job.status === 'OPEN' && can('rec.candidate', 'create') ? (
                    <>
                      <Button variant="outline" size="sm" onClick={() => setBulk(true)}><Upload />Tải nhiều CV</Button>
                      <Button size="sm" onClick={() => setAdding(true)}><Plus />Thêm ứng viên</Button>
                    </>
                  ) : null}
                </>
              ) : null
            }
          />
          <Tabs defaultValue={search.get('tab') ?? 'pipeline'}>
            <TabsList>
              {can('rec.pipeline') ? <TabsTrigger value="pipeline">Pipeline</TabsTrigger> : null}
              {can('aie.result') ? <TabsTrigger value="ai">Xếp hạng AI</TabsTrigger> : null}
              {can('rec.report') && can('aie.result') ? <TabsTrigger value="talent">Kho hồ sơ</TabsTrigger> : null}
              <TabsTrigger value="jd">Mô tả công việc</TabsTrigger>
              <TabsTrigger value="criteria">Bộ tiêu chí</TabsTrigger>
            </TabsList>
            <TabsContent value="pipeline"><Pipeline jobId={jobId} /></TabsContent>
            {can('aie.result') ? <TabsContent value="ai"><AiRanking jobId={jobId} /></TabsContent> : null}
            {can('rec.report') && can('aie.result') ? <TabsContent value="talent"><TalentPool jobId={jobId} /></TabsContent> : null}
            <TabsContent value="jd" className="space-y-4">
              <Panel title="Thông tin chung">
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
              <Panel title="Mô tả công việc (JD)">
                <dl className="space-y-3">
                  {[['Mô tả công việc', job.description], ['Yêu cầu ứng viên', job.requirements], ['Quyền lợi', job.benefits]].map(([label, value]) => (
                    <div key={label}>
                      <dt className="font-medium">{label}</dt>
                      <dd className="whitespace-pre-line">{value || <Dash />}</dd>
                    </div>
                  ))}
                </dl>
              </Panel>
            </TabsContent>
            <TabsContent value="criteria"><CriteriaEditor job={job} /></TabsContent>
          </Tabs>
          <FormDialog open={editing} onOpenChange={setEditing} title="Sửa vị trí" wide busy={save.isPending} initial={job as unknown as FormValues} fields={fields} onSubmit={(v) => save.mutate(v)} />
          <AddCandidate jobId={jobId} open={adding} onOpenChange={setAdding} />
          <FormDialog open={bulk} onOpenChange={setBulk} title="Tải nhiều CV" description="Mỗi file tạo một hồ sơ Chờ xác nhận. Tối đa 50 file." fields={[{ name: 'files', label: 'CV', type: 'files', required: true, accept: '.pdf,.docx' }]} submitLabel="Tải lên" busy={upload.isPending} onSubmit={(v) => upload.mutate(v)} />
          <ConfirmDialog open={closing} onOpenChange={setClosing} title="Đóng vị trí" description="Hồ sơ chưa kết thúc sẽ tự chuyển Loại với lý do Vị trí đã đóng, các vòng đã lên lịch bị hủy." confirmLabel="Đóng vị trí" busy={status.isPending} onConfirm={() => status.mutate('CLOSE')} />
        </>
      )}
    </DataBlock>
  );
}
