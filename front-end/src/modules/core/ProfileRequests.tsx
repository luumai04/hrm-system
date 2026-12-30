import { ArrowRight, Paperclip } from 'lucide-react';
import { useState } from 'react';
import { t } from '@i18n';
import { FormDialog, ReasonDialog, toFormData, type FormValues } from '@/components/data/form';
import { Dash, DataBlock, Panel, StatusBadge } from '@/components/data/page';
import { Button } from '@/components/ui/button';
import { api, fileUrl } from '@/lib/api';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { useAction, useFetch } from '@/lib/hooks';
import { EDUCATION_LEVELS, MARITAL_STATUSES } from '@/lib/labels';
import { employeeFields } from './EmployeesPage';

// CORE-05: nhân viên đề nghị sửa thông tin Cá nhân, Liên hệ, Học vấn; HR duyệt rồi mới ghi vào hồ sơ.
export const PERSONAL_FIELDS = [
  'fullName',
  'gender',
  'birthDate',
  'birthPlace',
  'hometown',
  'nationality',
  'ethnicity',
  'maritalStatus',
  'nationalId',
  'nationalIdDate',
  'nationalIdPlace',
  'phone',
  'personalEmail',
  'address',
  'permanentAddress',
  'emergencyName',
  'emergencyRelation',
  'emergencyPhone',
  'educationLevel',
  'major',
  'school',
];

export interface ProfileRequest {
  id: number;
  code: string | null;
  // Người xem là người duyệt ở cấp hiện tại của quy trình duyệt.
  canDecide: boolean;
  employeeId: number;
  employeeName: string;
  employeeCode: string;
  departmentName: string;
  status: string;
  note: string | null;
  changes: { field: string; label: string; oldValue: string | null; newValue: string | null }[];
  files: { id: number; name: string }[];
  decidedBy: string | null;
  decidedAt: string | null;
  decisionReason: string | null;
  createdAt: string;
}

const DATE_FIELDS = ['birthDate', 'nationalIdDate'];
function shown(field: string, value: string | null) {
  if (!value) return <Dash />;
  if (DATE_FIELDS.includes(field)) return fmtDate(value);
  if (field === 'maritalStatus') return MARITAL_STATUSES[value] ?? value;
  if (field === 'educationLevel') return EDUCATION_LEVELS[value] ?? value;
  return field === 'gender' ? t(value) : value;
}

const REFRESH = ['/profile-requests', '/employees', '/home'];

export function ProfileRequestDialog({ open, onOpenChange, profile }: { open: boolean; onOpenChange: (open: boolean) => void; profile: Record<string, unknown> }) {
  // Họ tên nằm ở nhóm Công việc của form HR; ở đây đưa về nhóm Cá nhân cho dễ hiểu.
  const fields = [
    ...employeeFields([], [], [])
      .filter((f) => PERSONAL_FIELDS.includes(f.name))
      .map((f) => (f.name === 'fullName' ? { ...f, section: t('Cá nhân') } : f))
      .sort((a, b) => Number(a.section !== t('Cá nhân')) - Number(b.section !== t('Cá nhân'))),
    { name: 'note', label: t('Ghi chú cho HR'), type: 'textarea' as const, full: true, section: t('Gửi HR'), placeholder: t('Ví dụ: chuyển nhà, đổi CCCD gắn chip') },
    { name: 'files', label: t('Tệp minh chứng'), type: 'files' as const, full: true, section: t('Gửi HR'), accept: 'image/jpeg,image/png,application/pdf', help: t('Không bắt buộc. JPG, PNG hoặc PDF, tối đa 3 tệp, mỗi tệp 5 MB.') },
  ];
  const initial = Object.fromEntries(PERSONAL_FIELDS.map((name) => [name, profile[name] ?? null]));
  const send = useAction((values: FormValues) => api.post('/profile-requests', toFormData(values)), { refresh: REFRESH, success: t('Đã gửi đề nghị, HR sẽ xem và duyệt.'), onDone: () => onOpenChange(false) });
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t('Đề nghị cập nhật hồ sơ')}
      description={t('Hồ sơ chỉ thay đổi sau khi HR duyệt.')}
      wide
      fields={fields}
      initial={initial}
      submitLabel={t('Gửi HR duyệt')}
      busy={send.isPending}
      onSubmit={(values) => send.mutate(values)}
    />
  );
}

// Các thay đổi, ghi chú và file minh chứng của một đề nghị; dùng ở trang hồ sơ và chi tiết đơn ở Đơn từ.
export function ProfileChanges({ request }: { request: Pick<ProfileRequest, 'changes' | 'note' | 'files'> }) {
  return (
    <div className="space-y-2">
      <ul className="space-y-1">
        {request.changes.map((change) => (
          <li key={change.field} className="grid gap-x-3 sm:grid-cols-[10rem_minmax(0,1fr)]">
            <span className="text-muted-foreground">{t(change.label)}</span>
            <span className="flex flex-wrap items-center gap-1.5">
              <span className="text-muted-foreground line-through decoration-1">{shown(change.field, change.oldValue)}</span>
              <ArrowRight aria-label={t('đổi thành')} className="text-muted-foreground size-3.5" />
              <span className="font-medium">{shown(change.field, change.newValue)}</span>
            </span>
          </li>
        ))}
      </ul>
      {request.note ? <p className="text-xs">{t('Ghi chú: {note}', { note: request.note })}</p> : null}
      {request.files.length ? (
        <div className="flex flex-wrap gap-3 text-xs">
          {request.files.map((file) => (
            <a key={file.id} href={fileUrl(file.id)} target="_blank" rel="noreferrer" className="text-primary inline-flex items-center gap-1 font-medium hover:underline">
              <Paperclip aria-hidden className="size-3.5" />
              {file.name}
            </a>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function RequestCard({ request, canCancel }: { request: ProfileRequest; canCancel: boolean }) {
  const canDecide = request.canDecide;
  const [rejecting, setRejecting] = useState(false);
  const approve = useAction(() => api.post(`/profile-requests/${request.id}/approve`), { refresh: REFRESH, success: t('Đã duyệt và cập nhật hồ sơ.') });
  const reject = useAction((reason: string) => api.post(`/profile-requests/${request.id}/reject`, { reason }), { refresh: REFRESH, success: t('Đã từ chối đề nghị.'), onDone: () => setRejecting(false) });
  const cancel = useAction(() => api.post(`/profile-requests/${request.id}/cancel`), { refresh: REFRESH, success: t('Đã hủy đề nghị.') });
  const pending = request.status === 'PENDING';
  return (
    <li className="space-y-2 py-3 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge code={request.status} />
        <span className="text-muted-foreground text-xs">{t('Gửi lúc')} <span className="num">{fmtDateTime(request.createdAt)}</span></span>
        {request.decidedBy && !pending ? <span className="text-muted-foreground text-xs">· {request.decidedBy}, <span className="num">{fmtDateTime(request.decidedAt)}</span></span> : null}
      </div>
      <ProfileChanges request={request} />
      {request.decisionReason ? <p className="tone-bad rounded-md px-3 py-1.5 text-xs">{t('Lý do từ chối: {decisionReason}', { decisionReason: request.decisionReason })}</p> : null}
      {pending && (canDecide || canCancel) ? (
        <div className="flex flex-wrap gap-2 pt-1">
          {canCancel ? <Button size="sm" variant="outline" disabled={cancel.isPending} onClick={() => cancel.mutate()}>{t('Hủy đề nghị')}</Button> : null}
          {canDecide ? (
            <>
              <Button size="sm" variant="outline" onClick={() => setRejecting(true)}>{t('Từ chối')}</Button>
              <Button size="sm" disabled={approve.isPending} onClick={() => approve.mutate()}>{t('Duyệt và cập nhật')}</Button>
            </>
          ) : null}
        </div>
      ) : null}
      <ReasonDialog open={rejecting} onOpenChange={setRejecting} title={t('Từ chối đề nghị cập nhật hồ sơ')} label={t('Lý do từ chối')} submitLabel={t('Từ chối')} danger busy={reject.isPending} onSubmit={(reason) => reject.mutate(reason)} />
    </li>
  );
}

// Người gửi thấy mọi đề nghị của mình; mở hồ sơ người khác thì chỉ thấy đề nghị đang chờ, và chỉ khi mình được xem hoặc đến lượt duyệt.
export function ProfileRequestPanel({ employeeId, own }: { employeeId: number; own: boolean }) {
  const query = useFetch<ProfileRequest[]>('/profile-requests', { employeeId, status: own ? undefined : 'PENDING' });
  // Khối phụ của trang hồ sơ: chưa có đề nghị nào thì không chiếm chỗ, lỗi thì vẫn hiện để biết mà tải lại.
  if (!query.error && !query.data?.length) return null;
  return (
    <Panel title={own ? t('Đề nghị cập nhật hồ sơ') : t('Đề nghị cập nhật chờ duyệt')}>
      <DataBlock query={query} rows={2}>
        {(rows) => (
          <ul className="divide-rule divide-y">
            {rows.slice(0, own ? 5 : undefined).map((r) => <RequestCard key={r.id} request={r} canCancel={own} />)}
          </ul>
        )}
      </DataBlock>
    </Panel>
  );
}
