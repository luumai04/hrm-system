import { Plus } from 'lucide-react';
import { useState } from 'react';
import { FormDialog, ReasonDialog, type FormValues } from '@/components/data/form';
import { DataBlock, PageHeader, Panel, StatusBadge } from '@/components/data/page';
import { DataTable } from '@/components/data/table';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fmtDate } from '@/lib/format';
import { useAction, useFetch, useOptions } from '@/lib/hooks';
import { REQUEST_REASONS, toOptions } from '@/lib/labels';

interface RequestRow {
  id: number;
  code: string;
  departmentName: string;
  positionName: string;
  quantity: number;
  hired: number;
  neededBy: string;
  reason: string;
  status: string;
  summary: string;
}

export function RequestsPage() {
  const { can } = useAuth();
  const [creating, setCreating] = useState(false);
  const [rejecting, setRejecting] = useState<RequestRow | null>(null);
  const query = useFetch<RequestRow[]>('/rec/requests');
  const departments = useOptions('/departments', { status: 'ACTIVE' });
  const positions = useOptions('/positions', { status: 'ACTIVE' });
  const refresh = ['/rec', '/home'];
  const create = useAction((v: FormValues) => api.post('/rec/requests', v), { refresh, success: 'Đã gửi nhu cầu.', onDone: () => setCreating(false) });
  const approve = useAction((id: number) => api.post(`/rec/requests/${id}/approve`), { refresh, success: 'Đã duyệt nhu cầu.' });
  const reject = useAction((reason: string) => api.post(`/rec/requests/${rejecting?.id}/reject`, { reason }), { refresh, success: 'Đã từ chối.', onDone: () => setRejecting(null) });
  return (
    <>
      <PageHeader title="Nhu cầu tuyển dụng" actions={can('rec.request', 'create') ? <Button onClick={() => setCreating(true)}><Plus />Tạo nhu cầu</Button> : null} />
      <Panel>
        <DataBlock query={query}>
          {(rows) => (
            <DataTable
              rows={rows}
              rowKey={(r) => r.id}
              empty="Chưa có nhu cầu tuyển dụng."
              columns={[
                { header: 'Chức danh', cell: (r) => r.positionName, primary: true },
                { header: 'Phòng ban', cell: (r) => r.departmentName },
                { header: 'Đã tuyển', cell: (r) => `${r.hired}/${r.quantity}`, align: 'right' },
                { header: 'Lý do', cell: (r) => REQUEST_REASONS[r.reason] },
                { header: 'Hạn cần', cell: (r) => <span className="num">{fmtDate(r.neededBy)}</span> },
                { header: 'Trạng thái', cell: (r) => <StatusBadge code={r.status} /> },
              ]}
              actions={can('rec.request', 'approve') ? (r) =>
                r.status === 'PENDING' ? (
                  <>
                    <Button size="sm" variant="outline" onClick={() => setRejecting(r)}>Từ chối</Button>
                    <Button size="sm" onClick={() => approve.mutate(r.id)}>Duyệt</Button>
                  </>
                ) : null
              : undefined}
            />
          )}
        </DataBlock>
      </Panel>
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
    </>
  );
}
