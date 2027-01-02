import { CalendarClock, LayoutGrid, List, Plus, UserRound } from 'lucide-react';
import { useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { t } from '@i18n';
import { FilterBar, FilterSelect, FormDialog, type Field, type FormValues } from '@/components/data/form';
import { DataBlock, Dash, EmptyBlock, PageHeader, Panel, StatusBadge, ViewSwitch } from '@/components/data/page';
import { DataTable } from '@/components/data/table';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { daysBetween, fmtDate, fmtSalaryRange, todayText } from '@/lib/format';
import { useAction, useEmployeeOptions, useFetch, useOptions } from '@/lib/hooks';
import { EDUCATION_LEVELS, JOB_STATUSES, jobStatusLabel, stageLabel, toOptions, WORK_TYPES } from '@/lib/labels';
import { cn } from '@/lib/utils';
import { RequestsPanel, waitingForJob, type RequestRow } from './RequestsPanel';

export interface JobRow {
  id: number;
  code: string;
  title: string;
  departmentId: number;
  positionId: number;
  departmentName: string;
  positionName: string;
  ownerName: string | null;
  quantity: number;
  deadline: string | null;
  status: string;
  description: string | null;
  requirements: string | null;
  benefits: string | null;
  ownerId: number | null;
  requestId: number | null;
  workType: string;
  workplace: string | null;
  salaryMin: number | null;
  salaryMax: number | null;
  experience: string | null;
  educationLevel: string | null;
  stageCounts: Record<string, number>;
}

const ACTIVE_STAGES = ['NEW', 'SCREENING', 'INTERVIEW', 'OFFER'];
const VIEWS = [
  { value: 'cards', label: t('Thẻ'), icon: LayoutGrid },
  { value: 'list', label: t('Danh sách'), icon: List },
];

const totalOf = (job: JobRow) => Object.values(job.stageCounts).reduce((sum, n) => sum + n, 0);

export function useJobFields(): Field[] {
  const departments = useOptions('/departments', { status: 'ACTIVE' });
  const positions = useOptions('/positions', { status: 'ACTIVE' });
  const owners = useEmployeeOptions();
  const { data: requests } = useFetch<RequestRow[]>('/rec/requests');
  const general = t('Thông tin chung');
  const condition = t('Điều kiện làm việc');
  const jd = t('Mô tả công việc (JD)');
  return [
    { name: 'title', label: t('Tiêu đề'), required: true, full: true, section: general },
    { name: 'requestId', label: t('Từ yêu cầu tuyển dụng'), type: 'select', options: (requests ?? []).filter(waitingForJob).map((r) => ({ value: String(r.id), label: `${r.code}: ${r.positionName}, ${r.departmentName}` })), section: general },
    { name: 'quantity', label: t('Số lượng'), type: 'number', required: true, section: general },
    { name: 'departmentId', label: t('Phòng ban'), type: 'select', required: true, options: departments, section: general },
    { name: 'positionId', label: t('Chức danh'), type: 'select', required: true, options: positions, section: general },
    { name: 'ownerId', label: t('Người phụ trách'), type: 'select', options: owners, section: general },
    { name: 'deadline', label: t('Hạn nhận hồ sơ'), type: 'date', section: general },
    { name: 'workType', label: t('Loại hình'), type: 'select', required: true, options: toOptions(WORK_TYPES), section: condition },
    { name: 'workplace', label: t('Nơi làm việc'), placeholder: t('VD: Tầng 5, 12 Duy Tân, Hà Nội'), section: condition },
    { name: 'salaryMin', label: t('Mức lương từ (đồng)'), type: 'number', help: t('Bỏ trống cả hai ô là "Thỏa thuận"'), section: condition },
    { name: 'salaryMax', label: t('Mức lương đến (đồng)'), type: 'number', section: condition },
    { name: 'experience', label: t('Kinh nghiệm yêu cầu'), placeholder: t('VD: Tối thiểu 2 năm'), section: condition },
    { name: 'educationLevel', label: t('Trình độ tối thiểu'), type: 'select', options: toOptions(EDUCATION_LEVELS), section: condition },
    { name: 'description', label: t('Mô tả công việc'), type: 'textarea', full: true, section: jd },
    { name: 'requirements', label: t('Yêu cầu ứng viên'), type: 'textarea', full: true, section: jd },
    { name: 'benefits', label: t('Quyền lợi'), type: 'textarea', full: true, section: jd },
  ];
}

export function Deadline({ date, open }: { date: string | null; open: boolean }) {
  if (!date) return <Dash />;
  const left = daysBetween(todayText(), date);
  return (
    <span className={open && left < 0 ? 'text-destructive' : undefined}>
      <span className="num">{fmtDate(date)}</span>
      {open ? <span className="text-muted-foreground">, {left < 0 ? t('quá hạn') : left === 0 ? t('hết hạn hôm nay') : t('còn {left} ngày', { left })}</span> : null}
    </span>
  );
}

// Trên thẻ: ngày thường là chữ, chỉ quá hạn và sắp hết hạn mới có tag màu.
const SOON_DAYS = 7;
function DeadlineTag({ job }: { job: JobRow }) {
  if (!job.deadline || job.status !== 'OPEN') return null;
  const left = daysBetween(todayText(), job.deadline);
  if (left < 0) return <StatusBadge tone="bad" label={t('Quá hạn')} />;
  if (left === 0) return <StatusBadge tone="warn" label={t('Hết hạn hôm nay')} />;
  return left <= SOON_DAYS ? <StatusBadge tone="warn" label={t('Còn {left} ngày', { left })} /> : null;
}

// REC F02.4: mỗi vị trí một thẻ, có số hồ sơ theo giai đoạn và tiến độ tuyển.
function JobCard({ job, onOpen }: { job: JobRow; onOpen: () => void }) {
  const hired = job.stageCounts.HIRED ?? 0;
  return (
    <button type="button" onClick={onOpen} className="bg-card hover:border-primary/40 flex h-full w-full flex-col gap-3 rounded-xl border p-4 shadow-xs transition-[border-color,box-shadow] duration-150 hover:shadow-md text-left">
      <div className="flex w-full items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="line-clamp-2 font-semibold" title={job.title}>{job.title}</div>
          <div className="text-muted-foreground truncate text-xs">
            <span className="code">{job.code}</span>, {job.departmentName}
          </div>
        </div>
        <StatusBadge code={job.status} label={jobStatusLabel(job.status)} />
      </div>
      <div className="flex w-full flex-wrap items-center gap-2">
        <span className="tone-none inline-flex h-6 items-center rounded-full px-2.5 text-xs font-medium">{WORK_TYPES[job.workType]}</span>
        <span className="font-medium">{fmtSalaryRange(job.salaryMin, job.salaryMax)}</span>
      </div>
      <div className="text-muted-foreground flex min-h-6 w-full flex-wrap items-center gap-x-4 gap-y-1 text-xs">
        {job.ownerName ? <span className="inline-flex min-w-0 items-center gap-1.5" title={t('Người phụ trách')}><UserRound aria-hidden className="size-3.5 flex-none" /><span className="truncate">{job.ownerName}</span></span> : null}
        {job.deadline ? <span className="inline-flex items-center gap-1.5" title={t('Hạn nhận hồ sơ')}><CalendarClock aria-hidden className="size-3.5 flex-none" /><span className="num">{fmtDate(job.deadline)}</span><DeadlineTag job={job} /></span> : null}
      </div>
      <div className="w-full">
        <div className="mb-1 flex justify-between text-xs">
          <span>{t('Đã tuyển')}</span>
          <span className="num">{hired}/{job.quantity}</span>
        </div>
        <div className="bg-muted h-1.5 w-full overflow-hidden rounded-full" role="progressbar" aria-valuemin={0} aria-valuemax={job.quantity} aria-valuenow={hired} aria-label={t('Tiến độ tuyển')}>
          <div className="h-full bg-[var(--accent-data)]" style={{ width: `${Math.min(100, (hired / job.quantity) * 100)}%` }} />
        </div>
      </div>
      <ul className="mt-auto grid w-full grid-cols-4 gap-1 border-t pt-3">
        {ACTIVE_STAGES.map((stage) => (
          <li key={stage} className="min-w-0 text-center">
            <div className={cn('num text-lg', job.stageCounts[stage] ? 'font-semibold' : 'text-muted-foreground/60')}>{job.stageCounts[stage] ?? 0}</div>
            <div className="text-muted-foreground truncate text-xs">{stageLabel(stage)}</div>
          </li>
        ))}
      </ul>
    </button>
  );
}

const NEW_JOB: FormValues = { quantity: 1, workType: 'FULL_TIME' };
const fromRequest = (r: RequestRow): FormValues => ({ ...NEW_JOB, title: r.positionName, requestId: String(r.id), departmentId: String(r.departmentId), positionId: String(r.positionId), quantity: r.quantity - r.allocated, description: r.description ?? '', requirements: r.requirements ?? '', benefits: r.benefits ?? '' });

// Chọn "Từ nhu cầu" trong form thì điền sẵn phòng ban, chức danh, số người còn lại, khỏi nhập lại.
function useRequestPrefill() {
  const { data: requests } = useFetch<RequestRow[]>('/rec/requests');
  const last = useRef<unknown>(undefined);
  const [patch, setPatch] = useState<FormValues | null>(null);
  const onChange = (values: FormValues) => {
    if (values.requestId === last.current) return;
    const first = last.current === undefined;
    last.current = values.requestId;
    const request = requests?.find((r) => String(r.id) === values.requestId);
    if (request && !first) setPatch({ departmentId: String(request.departmentId), positionId: String(request.positionId), quantity: request.quantity - request.allocated, title: values.title || request.positionName });
  };
  return { onChange, patch };
}

export function JobsPage() {
  const { can } = useAuth();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [creating, setCreating] = useState<FormValues | null>(null);
  const query = useFetch<JobRow[]>('/rec/jobs');
  const prefill = useRequestPrefill();
  const fields = useJobFields();
  const create = useAction((v: FormValues) => api.post<JobRow>('/rec/jobs', v), { refresh: '/rec/jobs', success: t('Đã mở vị trí ở trạng thái Nháp.'), onDone: (row: JobRow) => navigate(`/tuyen-dung/vi-tri/${row.id}`) });
  const view = params.get('view') === 'list' ? 'list' : 'cards';
  const status = params.get('status') ?? '';
  const set = (key: string, value: string) =>
    setParams((current) => {
      const next = new URLSearchParams(current);
      if (value) next.set(key, value);
      else next.delete(key);
      return next;
    }, { replace: true });
  const open = (job: JobRow) => navigate(`/tuyen-dung/vi-tri/${job.id}`);
  // Mặc định ẩn vị trí đã đóng để vị trí đang tuyển lên đầu.
  const visible = (rows: JobRow[]) => rows.filter((r) => (status ? r.status === status : r.status !== 'CLOSED'));

  return (
    <>
      <PageHeader title={t('Vị trí tuyển dụng')} note={query.data ? t('{n} vị trí', { n: visible(query.data).length }) : undefined} actions={can('rec.job', 'create') ? <Button onClick={() => setCreating(NEW_JOB)}><Plus />{t('Mở vị trí')}</Button> : null} />
      {can('rec.request') ? <RequestsPanel onOpenJob={(r) => setCreating(fromRequest(r))} /> : null}
      <FilterBar>
        <FilterSelect value={status} onChange={(value) => set('status', value)} options={toOptions(JOB_STATUSES)} placeholder={t('Chưa đóng')} />
        <div className="flex justify-end sm:ml-auto">
          <ViewSwitch value={view} onChange={(value) => set('view', value === 'cards' ? '' : value)} options={VIEWS} />
        </div>
      </FilterBar>
      <DataBlock query={query} rows={6}>
        {(all) => {
          const rows = visible(all);
          if (view === 'cards') {
            return rows.length ? (
              <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {rows.map((job) => <li key={job.id}><JobCard job={job} onOpen={() => open(job)} /></li>)}
              </ul>
            ) : (
              <EmptyBlock>{t('Chưa có vị trí phù hợp.')}</EmptyBlock>
            );
          }
          return (
            <Panel>
              <DataTable
                rows={rows}
                rowKey={(r) => r.id}
                onRowClick={open}
                empty={t('Chưa có vị trí phù hợp.')}
                columns={[
                  { header: t('Vị trí'), cell: (r) => r.title, primary: true },
                  { header: t('Phòng ban'), cell: (r) => r.departmentName },
                  { header: t('Người phụ trách'), cell: (r) => r.ownerName ?? <Dash />, hideOnMobile: true },
                  { header: t('Hồ sơ@@menu'), cell: (r) => totalOf(r), align: 'right' },
                  { header: t('Đã tuyển'), cell: (r) => `${r.stageCounts.HIRED ?? 0}/${r.quantity}`, align: 'right' },
                  { header: t('Hạn'), cell: (r) => <Deadline date={r.deadline} open={r.status === 'OPEN'} /> },
                  { header: t('Trạng thái'), cell: (r) => <StatusBadge code={r.status} label={jobStatusLabel(r.status)} /> },
                ]}
              />
            </Panel>
          );
        }}
      </DataBlock>
      <FormDialog open={Boolean(creating)} onOpenChange={(o) => !o && setCreating(null)} title={t('Mở vị trí tuyển dụng')} wide busy={create.isPending} initial={creating ?? undefined} fields={fields} onChange={prefill.onChange} patch={prefill.patch} onSubmit={(v) => create.mutate(v)} />
    </>
  );
}
