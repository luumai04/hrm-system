import { Plus } from 'lucide-react';
import { useState } from 'react';
import { FormDialog, type FormValues, type Option } from '@/components/data/form';
import { DataBlock, PageHeader, Panel, StatusBadge } from '@/components/data/page';
import { DataTable } from '@/components/data/table';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useAction, useFetch } from '@/lib/hooks';
import { REQUEST_BASES, REQUEST_GROUP_OF } from '@/lib/labels';
import { LeaveTypes } from '@/modules/lvo/BalancesPage';
import type { Workflow } from './WorkflowsPage';

interface RequestType {
  id: number;
  code: string;
  name: string;
  base: string;
  workflowId: number;
  workflowName: string;
  groupLabel: string;
  description: string | null;
  status: string;
  isSystem: boolean;
}

const GROUP_ORDER = ['Đơn vắng mặt', 'Đơn sửa công', 'Đơn nhân sự'];
// Loại nghỉ tạo ở bảng Loại nghỉ vì có thuộc tính riêng.
const BASES = Object.fromEntries(Object.entries(REQUEST_BASES).filter(([base]) => base !== 'leave' && base !== 'profile'));
const baseOptions: Option[] = Object.entries(BASES).map(([value, label]) => ({ value, label, group: REQUEST_GROUP_OF[value] }));

// Loại đơn ngoài loại nghỉ: mỗi loại dựa trên một loại gốc (cách xử lý khi duyệt) và chọn quy trình duyệt riêng.
function OtherTypes({ workflows }: { workflows: Option[] }) {
  const { can } = useAuth();
  const canEdit = can('core.approval', 'update');
  const query = useFetch<RequestType[]>('/request-types');
  const [editing, setEditing] = useState<Partial<RequestType> | null>(null);
  const close = () => setEditing(null);
  const body = (r: Partial<RequestType>, v: FormValues = {}) => ({ code: r.code, name: r.name, base: r.base, workflowId: r.workflowId, description: r.description ?? null, status: r.status ?? 'ACTIVE', ...v });
  const save = useAction((v: FormValues) => (editing?.id ? api.put(`/request-types/${editing.id}`, body(editing, v)) : api.post('/request-types', body({}, v))), { refresh: ['/request-types', '/approval-workflows'], success: 'Đã lưu loại đơn.', onDone: close });
  const toggle = useAction((r: RequestType) => api.put(`/request-types/${r.id}`, body(r, { status: r.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE' })), { refresh: ['/request-types', '/approval-workflows'] });
  const sorted = (rows: RequestType[]) => [...rows].sort((a, b) => GROUP_ORDER.indexOf(a.groupLabel) - GROUP_ORDER.indexOf(b.groupLabel));
  return (
    <Panel title="Loại đơn khác" actions={canEdit ? <Button size="sm" onClick={() => setEditing({ status: 'ACTIVE' })}><Plus />Thêm loại đơn</Button> : null}>
      <DataBlock query={query}>
        {(rows) => (
          <DataTable
            rows={sorted(rows)}
            rowKey={(r) => r.id}
            groupBy={(r) => r.groupLabel}
            columns={[
              { header: 'Mã', cell: (r) => <span className="code">{r.code}</span>, width: '72px' },
              { header: 'Tên', cell: (r) => r.name, primary: true },
              { header: 'Xử lý như', cell: (r) => REQUEST_BASES[r.base] },
              { header: 'Quy trình duyệt', cell: (r) => r.workflowName },
              { header: 'Trạng thái', cell: (r) => <StatusBadge code={r.status} label={r.status === 'ACTIVE' ? 'Hoạt động' : undefined} /> },
            ]}
            actions={
              canEdit
                ? (r) => (
                    <>
                      <Button size="sm" variant="ghost" onClick={() => setEditing(r)}>Sửa</Button>
                      {r.isSystem ? null : <Button size="sm" variant="ghost" onClick={() => toggle.mutate(r)}>{r.status === 'ACTIVE' ? 'Ngừng' : 'Kích hoạt'}</Button>}
                    </>
                  )
                : undefined
            }
          />
        )}
      </DataBlock>
      <FormDialog
        open={Boolean(editing)}
        onOpenChange={close}
        title={editing?.id ? 'Sửa loại đơn' : 'Thêm loại đơn'}
        busy={save.isPending}
        initial={{ ...editing, workflowId: editing?.workflowId ? String(editing.workflowId) : undefined } as FormValues}
        fields={[
          ...(editing?.id ? [] : [{ name: 'base', label: 'Xử lý như', type: 'select' as const, required: true, options: baseOptions, placeholder: 'Chọn loại gốc', help: 'Khi duyệt, đơn được xử lý như loại gốc này (tính lại công, đổi lịch...)' }]),
          { name: 'code', label: 'Mã', required: true, help: 'Viết tắt, không trùng loại khác' },
          { name: 'name', label: 'Tên loại đơn', required: true, placeholder: 'VD: Công tác tỉnh' },
          { name: 'workflowId', label: 'Quy trình duyệt', type: 'select', required: true, options: workflows, placeholder: 'Chọn quy trình' },
          { name: 'description', label: 'Hướng dẫn cho người gửi', type: 'textarea', help: 'Hiện ở form tạo đơn' },
        ]}
        onSubmit={(v) => save.mutate({ ...v, workflowId: Number(v.workflowId) })}
      />
    </Panel>
  );
}

// Danh mục loại đơn theo 3 nhóm (chốt 13/12/2026): Đơn vắng mặt, Đơn sửa công, Đơn nhân sự.
export function RequestTypesPage() {
  const { can } = useAuth();
  const workflows = useFetch<Workflow[]>(can('core.approval') ? '/approval-workflows' : null).data ?? [];
  const options = workflows.map((w) => ({ value: String(w.id), label: w.name }));
  const defaultLeave = workflows.find((w) => w.defaultFor === 'leave')?.name ?? 'Quy trình mặc định';
  return (
    <>
      <PageHeader title="Loại đơn" note="Các loại đơn nhân viên chọn khi tạo đơn từ, chia 3 nhóm: Đơn vắng mặt, Đơn sửa công, Đơn nhân sự. Mỗi loại chọn một quy trình duyệt ở màn Quy trình duyệt." />
      <div className="space-y-4">
        {can('lvo.leave_type', 'update') ? <LeaveTypes workflows={options} defaultWorkflow={defaultLeave} /> : null}
        {can('core.approval') ? <OtherTypes workflows={options} /> : null}
      </div>
    </>
  );
}
