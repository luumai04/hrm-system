import { Plus } from 'lucide-react';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { t } from '@i18n';
import { FormDialog, type FormValues } from '@/components/data/form';
import { DataBlock, Panel, StatusBadge } from '@/components/data/page';
import { DataTable } from '@/components/data/table';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fmtDate } from '@/lib/format';
import { useAction, useFetch, useOptions } from '@/lib/hooks';
import { jobStatusLabel, REQUEST_REASONS, REQUEST_SUB_STATUSES, toOptions } from '@/lib/labels';
import { RequestDetail } from './RequestDetail';

export interface RequestRow {
  id: number;
  code: string;
  departmentId: number;
  positionId: number;
  departmentName: string;
  positionName: string;
  quantity: number;
  hired: number;
  // Số người đã mở thành vị trí chưa đóng.
  allocated: number;
  neededBy: string;
  reason: string;
  status: string;
  // Bước của nhu cầu đang Chờ duyệt: HR soạn JD, người tạo xác nhận; trống là đang chờ người duyệt.
  subStatus: string | null;
  summary: string;
  description: string | null;
  requirements: string | null;
  benefits: string | null;
  // Các vị trí mở từ nhu cầu, kể cả đã đóng.
  jobs: { id: number; title: string; status: string; quantity: number }[];
}

// Nhu cầu còn việc phải làm: chờ duyệt, hoặc đã duyệt mà chưa mở đủ vị trí.
export const waitingForJob = (r: RequestRow) => r.status === 'APPROVED' && r.allocated < r.quantity;
// Nhu cầu còn việc phải làm: chờ duyệt (kể cả đang soạn JD, chờ xác nhận), hoặc đã duyệt mà chưa mở đủ vị trí.
const isOpen = (r: RequestRow) => r.status === 'PENDING' || waitingForJob(r);

// Đã duyệt: đếm vị trí chưa đóng theo trạng thái, ví dụ "1 vị trí Đang tuyển · 1 vị trí Nháp".
function jobsSummary(row: RequestRow) {
  const counts = new Map<string, number>();
  for (const job of row.jobs) if (job.status !== 'CLOSED') counts.set(job.status, (counts.get(job.status) ?? 0) + 1);
  return ['OPEN', 'PAUSED', 'DRAFT']
    .filter((status) => counts.has(status))
    .map((status) => t('{status} vị trí {status2}', { status: counts.get(status), status2: jobStatusLabel(status) }))
    .join(' · ');
}

// Trạng thái nhu cầu kèm dòng phụ: đang Chờ duyệt thì chờ ai, đã duyệt thì vị trí đang tới đâu. Không thêm trạng thái mới (chốt 22/12/2026).
export function RequestStatus({ row }: { row: RequestRow }) {
  const note = row.status === 'PENDING' ? (row.subStatus ? REQUEST_SUB_STATUSES[row.subStatus] : '') : row.status === 'APPROVED' ? jobsSummary(row) : '';
  return (
    <span className="flex flex-col items-start gap-0.5">
      {waitingForJob(row) ? <StatusBadge tone="warn" label={row.allocated ? t('Còn {quantity} người chưa mở vị trí', { quantity: row.quantity - row.allocated }) : t('Chờ mở vị trí')} /> : <StatusBadge code={row.status} />}
      {note ? <span className="text-muted-foreground text-xs">{note}</span> : null}
    </span>
  );
}

// F01: nhu cầu tuyển dụng nằm ở đầu trang Vị trí (chốt 15/12/2026), duyệt xong mở vị trí ngay trên dòng đó.
export function RequestsPanel({ onOpenJob }: { onOpenJob: (request: RequestRow) => void }) {
  const { can } = useAuth();
  const [creating, setCreating] = useState(false);
  const [params, setParams] = useSearchParams();
  // Thông báo và hộp duyệt mở thẳng một nhu cầu qua ?nhucau=.
  const viewing = Number(params.get('nhucau')) || null;
  const view = (id: number | null) =>
    setParams((current) => {
      const next = new URLSearchParams(current);
      if (id) next.set('nhucau', String(id));
      else next.delete('nhucau');
      return next;
    }, { replace: true });
  const [showAll, setShowAll] = useState(false);
  const query = useFetch<RequestRow[]>('/rec/requests');
  const canCreate = can('rec.request', 'create');
  const departments = useOptions('/departments', { status: 'ACTIVE' });
  const positions = useOptions('/positions', { status: 'ACTIVE' });
  const refresh = ['/rec', '/home'];
  const create = useAction((v: FormValues) => api.post('/rec/requests', v), { refresh, success: t('Đã tạo yêu cầu tuyển dụng, HR sẽ làm rõ JD và lập tiêu chí.'), onDone: () => setCreating(false) });
  const all = query.data ?? [];
  const open = all.filter(isOpen);
  const closed = all.length - open.length;
  if (query.data && !all.length && !canCreate) return null;

  const buttons = (
    <span className="flex flex-wrap items-center justify-end gap-2">
      {closed ? (
        <Button variant="ghost" size="sm" onClick={() => setShowAll(!showAll)}>
          {showAll ? t('Chỉ xem yêu cầu tuyển dụng cần xử lý') : t('Xem cả {closed} yêu cầu tuyển dụng đã xong', { closed })}
        </Button>
      ) : null}
      {canCreate ? <Button size="sm" variant="outline" onClick={() => setCreating(true)}><Plus />{t('Tạo yêu cầu tuyển dụng')}</Button> : null}
    </span>
  );
  // Không có việc gì thì cả khối chỉ còn một dòng, để danh sách vị trí lên gần đầu trang.
  const idle = Boolean(query.data) && !showAll && !open.length;

  return (
    <>
      {idle ? (
        <section aria-label={t('Yêu cầu tuyển dụng')} className="bg-card mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-xl border px-4 py-2 shadow-xs">
          <p className="text-muted-foreground text-sm">{t('Không có yêu cầu tuyển dụng chờ duyệt hoặc chờ mở vị trí.')}</p>
          {buttons}
        </section>
      ) : (
        <Panel
          title={t('Yêu cầu tuyển dụng{x}', { x: open.length ? t(' ({n} cần xử lý)', { n: open.length }) : '' })}
          className="mb-4"
          actions={buttons}
        >
          <DataBlock query={query} rows={2}>
            {() => (
              <DataTable
                rows={showAll ? all : open}
                rowKey={(r) => r.id}
                onRowClick={(r) => view(r.id)}
                empty={t('Không có yêu cầu tuyển dụng chờ duyệt hoặc chờ mở vị trí.')}
                columns={[
                  {
                    header: t('Chức danh'),
                    primary: true,
                    wrap: true,
                    cell: (r) => (
                      <span className="block max-w-md">
                        {r.positionName}
                        <span className="text-muted-foreground line-clamp-2 block text-xs font-normal" title={r.summary}>{r.summary}</span>
                      </span>
                    ),
                  },
                  { header: t('Phòng ban'), cell: (r) => r.departmentName },
                  { header: t('Đã tuyển'), cell: (r) => <span className="num">{r.hired}/{r.quantity}</span>, align: 'right' },
                  { header: t('Lý do'), cell: (r) => REQUEST_REASONS[r.reason], hideOnMobile: true },
                  { header: t('Hạn cần'), cell: (r) => <span className="num">{fmtDate(r.neededBy)}</span> },
                  { header: t('Trạng thái'), cell: (r) => <RequestStatus row={r} /> },
                ]}
                actions={(r) => (waitingForJob(r) && can('rec.job', 'create') ? <Button size="sm" onClick={() => onOpenJob(r)}>{t('Mở vị trí')}</Button> : null)}
              />
            )}
          </DataBlock>
        </Panel>
      )}
      <FormDialog
        open={creating}
        onOpenChange={setCreating}
        title={t('Tạo yêu cầu tuyển dụng')}
        wide
        submitLabel={t('Gửi')}
        busy={create.isPending}
        initial={{ quantity: 1, reason: 'NEW' }}
        fields={[
          { name: 'departmentId', label: t('Phòng ban'), type: 'select', required: true, options: departments },
          { name: 'positionId', label: t('Chức danh'), type: 'select', required: true, options: positions },
          { name: 'quantity', label: t('Số lượng'), type: 'number', required: true },
          { name: 'reason', label: t('Lý do'), type: 'select', required: true, options: toOptions(REQUEST_REASONS) },
          { name: 'neededBy', label: t('Hạn cần người'), type: 'date', required: true },
          { name: 'summary', label: t('Yêu cầu tóm tắt'), type: 'textarea', required: true, full: true },
          { name: 'description', label: t('Mô tả công việc (JD nháp)'), type: 'textarea', full: true, help: t('Viết nháp việc cần làm, yêu cầu và quyền lợi. HR sẽ làm rõ và lập tiêu chí, rồi nhờ bạn xác nhận.') },
          { name: 'requirements', label: t('Yêu cầu ứng viên'), type: 'textarea', full: true },
          { name: 'benefits', label: t('Quyền lợi'), type: 'textarea', full: true },
        ]}
        onSubmit={(v) => create.mutate(v)}
      />
      {viewing ? <RequestDetail id={viewing} onClose={() => view(null)} onOpenJob={onOpenJob} /> : null}
    </>
  );
}
