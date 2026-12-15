import { Plus } from 'lucide-react';
import { useState } from 'react';
import { FormDialog, ReasonDialog, type FormValues } from '@/components/data/form';
import { DataBlock, Panel, StatusBadge } from '@/components/data/page';
import { DataTable } from '@/components/data/table';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fmtDate } from '@/lib/format';
import { useAction, useFetch, useOptions } from '@/lib/hooks';
import { REQUEST_REASONS, toOptions } from '@/lib/labels';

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
  summary: string;
}

// Nhu cầu còn việc phải làm: chờ duyệt, hoặc đã duyệt mà chưa mở đủ vị trí.
export const waitingForJob = (r: RequestRow) => r.status === 'APPROVED' && r.allocated < r.quantity;
const isOpen = (r: RequestRow) => r.status === 'PENDING' || waitingForJob(r);

// F01: nhu cầu tuyển dụng nằm ở đầu trang Vị trí (chốt 15/12/2026), duyệt xong mở vị trí ngay trên dòng đó.
export function RequestsPanel({ onOpenJob }: { onOpenJob: (request: RequestRow) => void }) {
  const { can } = useAuth();
  const [creating, setCreating] = useState(false);
  const [rejecting, setRejecting] = useState<RequestRow | null>(null);
  const [showAll, setShowAll] = useState(false);
  const query = useFetch<RequestRow[]>('/rec/requests');
  const canCreate = can('rec.request', 'create');
  const departments = useOptions('/departments', { status: 'ACTIVE' });
  const positions = useOptions('/positions', { status: 'ACTIVE' });
  const refresh = ['/rec', '/home'];
  const create = useAction((v: FormValues) => api.post('/rec/requests', v), { refresh, success: 'Đã gửi nhu cầu.', onDone: () => setCreating(false) });
  const approve = useAction((id: number) => api.post(`/rec/requests/${id}/approve`), { refresh, success: 'Đã duyệt nhu cầu.' });
  const reject = useAction((reason: string) => api.post(`/rec/requests/${rejecting?.id}/reject`, { reason }), { refresh, success: 'Đã từ chối.', onDone: () => setRejecting(null) });
  const all = query.data ?? [];
  const open = all.filter(isOpen);
  const closed = all.length - open.length;
  if (query.data && !all.length && !canCreate) return null;

  return (
    <Panel
      title={`Nhu cầu tuyển dụng${open.length ? ` (${open.length} cần xử lý)` : ''}`}
      className="mb-4"
      actions={
        <span className="flex flex-wrap items-center justify-end gap-2">
          {closed ? (
            <Button variant="ghost" size="sm" onClick={() => setShowAll(!showAll)}>
              {showAll ? 'Chỉ xem nhu cầu cần xử lý' : `Xem cả ${closed} nhu cầu đã xong`}
            </Button>
          ) : null}
          {canCreate ? <Button size="sm" variant="outline" onClick={() => setCreating(true)}><Plus />Tạo nhu cầu</Button> : null}
        </span>
      }
    >
      <DataBlock query={query} rows={2}>
        {() =>
          // Không có việc gì thì chỉ một dòng, để danh sách vị trí lên gần đầu trang.
          !showAll && !open.length ? (
            <p className="text-muted-foreground">Không có nhu cầu chờ duyệt hoặc chờ mở vị trí.</p>
          ) : (
            <DataTable
              rows={showAll ? all : open}
              rowKey={(r) => r.id}
              empty="Không có nhu cầu chờ duyệt hoặc chờ mở vị trí."
              columns={[
                {
                  header: 'Chức danh',
                  primary: true,
                  wrap: true,
                  cell: (r) => (
                    <span className="block max-w-md">
                      {r.positionName}
                      <span className="text-muted-foreground line-clamp-2 block text-xs font-normal" title={r.summary}>{r.summary}</span>
                    </span>
                  ),
                },
                { header: 'Phòng ban', cell: (r) => r.departmentName },
                { header: 'Đã tuyển', cell: (r) => <span className="num">{r.hired}/{r.quantity}</span>, align: 'right' },
                { header: 'Lý do', cell: (r) => REQUEST_REASONS[r.reason], hideOnMobile: true },
                { header: 'Hạn cần', cell: (r) => <span className="num">{fmtDate(r.neededBy)}</span> },
                { header: 'Trạng thái', cell: (r) => (waitingForJob(r) ? <StatusBadge tone="warn" label={r.allocated ? `Còn ${r.quantity - r.allocated} người chưa mở vị trí` : 'Chờ mở vị trí'} /> : <StatusBadge code={r.status} />) },
              ]}
              actions={(r) => (
                <>
                  {r.status === 'PENDING' && can('rec.request', 'approve') ? (
                    <>
                      <Button size="sm" variant="outline" onClick={() => setRejecting(r)}>Từ chối</Button>
                      <Button size="sm" disabled={approve.isPending} onClick={() => approve.mutate(r.id)}>Duyệt</Button>
                    </>
                  ) : null}
                  {waitingForJob(r) && can('rec.job', 'create') ? <Button size="sm" onClick={() => onOpenJob(r)}>Mở vị trí</Button> : null}
                </>
              )}
            />
          )
        }
      </DataBlock>
      <FormDialog
        open={creating}
        onOpenChange={setCreating}
        title="Tạo nhu cầu tuyển dụng"
        wide
        submitLabel="Gửi"
        busy={create.isPending}
        initial={{ quantity: 1, reason: 'NEW' }}
        fields={[
          { name: 'departmentId', label: 'Phòng ban', type: 'select', required: true, options: departments },
          { name: 'positionId', label: 'Chức danh', type: 'select', required: true, options: positions },
          { name: 'quantity', label: 'Số lượng', type: 'number', required: true },
          { name: 'reason', label: 'Lý do', type: 'select', required: true, options: toOptions(REQUEST_REASONS) },
          { name: 'neededBy', label: 'Hạn cần người', type: 'date', required: true },
          { name: 'summary', label: 'Yêu cầu tóm tắt', type: 'textarea', required: true, full: true },
        ]}
        onSubmit={(v) => create.mutate(v)}
      />
      <ReasonDialog open={Boolean(rejecting)} onOpenChange={() => setRejecting(null)} title="Từ chối nhu cầu" submitLabel="Từ chối" busy={reject.isPending} onSubmit={(reason) => reject.mutate(reason)} />
    </Panel>
  );
}
