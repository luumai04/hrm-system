import { Plus, Search } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FilterSelect, FormDialog, type FormValues, type Option } from '@/components/data/form';
import { DataBlock, PageHeader, Panel, StatusBadge } from '@/components/data/page';
import { DataTable } from '@/components/data/table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { api } from '@/lib/api';
import { useAction, useFetch } from '@/lib/hooks';
import { REQUEST_BASES } from '@/lib/labels';
import { GROUPS } from './groups';
import { LEAVE_DEFAULTS } from './type-form';
import { filterRows, tagOf, typePath, typeRows, type LeaveType, type RequestType, type TypeRow } from './types-admin';
import type { Workflow } from './WorkflowsPage';

const STATUSES: Option[] = [
  { value: 'ACTIVE', label: 'Hoạt động' },
  { value: 'INACTIVE', label: 'Ngừng dùng' },
];

export function TypeTag({ row }: { row: Pick<TypeRow, 'isSystem' | 'base'> }) {
  return <Badge variant={row.isSystem ? 'default' : 'outline'}>{tagOf(row as TypeRow)}</Badge>;
}

// Danh sách loại đơn cho HR (chủ dự án chốt 22/12/2026): loại gốc và loại theo đơn gốc chung một bảng, bấm dòng để mở chi tiết.
export function RequestTypesPage() {
  const navigate = useNavigate();
  const [adding, setAdding] = useState(false);
  const [filters, setFilters] = useState({ group: '', base: '', status: '', q: '' });
  const workflows = useFetch<Workflow[]>('/approval-workflows');
  const leaveTypes = useFetch<LeaveType[]>('/lvo/types');
  const requestTypes = useFetch<RequestType[]>('/request-types');
  const query = {
    data: leaveTypes.data && requestTypes.data ? typeRows(leaveTypes.data, requestTypes.data, workflows.data ?? [], GROUPS) : undefined,
    isLoading: leaveTypes.isLoading || requestTypes.isLoading,
    error: leaveTypes.error ?? requestTypes.error,
    refetch: () => {
      leaveTypes.refetch();
      requestTypes.refetch();
    },
  };
  const set = (patch: Partial<typeof filters>) => setFilters((f) => ({ ...f, ...patch }));
  const bases: Option[] = GROUPS.flatMap((g) => g.kinds.filter(() => !filters.group || g.label === filters.group).map((k) => ({ value: k, label: REQUEST_BASES[k] })));

  return (
    <>
      <PageHeader
        title="Loại đơn"
        note="Loại gốc của từng đơn gốc và các loại HR tạo theo đơn gốc. Bấm vào một loại để sửa thông tin, form, liên kết và quy trình duyệt."
        actions={
          <Button onClick={() => setAdding(true)}>
            <Plus />
            Thêm loại đơn
          </Button>
        }
      />
      <Panel>
        <div className="mb-3 flex flex-wrap gap-2">
          <div className="relative min-w-48 flex-1">
            <Search className="text-muted-foreground absolute top-2 left-2.5 size-4" />
            <Input className="h-8 pl-8" placeholder="Tìm theo mã, tên loại đơn" aria-label="Tìm loại đơn" value={filters.q} onChange={(e) => set({ q: e.target.value })} />
          </div>
          <FilterSelect value={filters.group} onChange={(group) => set({ group, base: '' })} options={GROUPS.map((g) => ({ value: g.label, label: g.label }))} placeholder="Mọi nhóm" className="w-full sm:w-44" />
          <FilterSelect value={filters.base} onChange={(base) => set({ base })} options={bases} placeholder="Mọi đơn gốc" className="w-full sm:w-48" />
          <FilterSelect value={filters.status} onChange={(status) => set({ status })} options={STATUSES} placeholder="Mọi trạng thái" className="w-full sm:w-40" />
        </div>
        <DataBlock query={query}>
          {(rows) => (
            <DataTable
              rows={filterRows(rows, filters)}
              rowKey={(r) => `${r.kind}-${r.id}`}
              empty="Không có loại đơn nào khớp bộ lọc."
              onRowClick={(r) => navigate(typePath(r))}
              columns={[
                { header: 'Mã', cell: (r) => <span className="code">{r.code}</span>, width: '80px' },
                { header: 'Tên', cell: (r) => r.name, primary: true },
                { header: 'Loại', cell: (r) => <TypeTag row={r} /> },
                { header: 'Nhóm', cell: (r) => r.group, hideOnMobile: true },
                { header: 'Quy trình duyệt', cell: (r) => r.workflow, hideOnMobile: true },
                { header: 'Trạng thái', cell: (r) => <StatusBadge code={r.status} label={r.status === 'ACTIVE' ? 'Hoạt động' : undefined} /> },
              ]}
            />
          )}
        </DataBlock>
      </Panel>
      {adding ? <AddTypeDialog workflows={workflows.data ?? []} onClose={() => setAdding(false)} onCreated={(path) => navigate(path)} /> : null}
    </>
  );
}

// Thêm loại: chọn đơn gốc, nhập mã và tên rồi vào trang chi tiết để làm tiếp form, liên kết, quy trình.
function AddTypeDialog({ workflows, onClose, onCreated }: { workflows: Workflow[]; onClose: () => void; onCreated: (path: string) => void }) {
  // Cập nhật hồ sơ gửi từ trang hồ sơ nên chỉ có loại gốc.
  const bases: Option[] = GROUPS.flatMap((g) => g.kinds.filter((k) => k !== 'profile').map((k) => ({ value: k, label: REQUEST_BASES[k], group: g.label })));
  const create = useAction(
    async (v: FormValues) => {
      if (v.base === 'leave') return { kind: 'leave' as const, id: (await api.post<{ id: number }>('/lvo/types', { ...LEAVE_DEFAULTS, code: v.code, name: v.name })).id };
      const workflowId = workflows.find((w) => w.defaultFor === v.base)?.id ?? workflows[0]?.id;
      const row = await api.post<{ id: number }>('/request-types', { code: v.code, name: v.name, base: v.base, workflowId, description: null, status: 'ACTIVE' });
      return { kind: 'request' as const, id: row.id };
    },
    { refresh: ['/lvo/types', '/request-types'], success: 'Đã thêm loại đơn. Hãy hoàn thiện form và quy trình duyệt.', onDone: (r: { kind: 'leave' | 'request'; id: number }) => onCreated(typePath(r)) },
  );
  return (
    <FormDialog
      open
      onOpenChange={onClose}
      title="Thêm loại đơn"
      description="Chọn đơn gốc để quyết định form mặc định và việc xảy ra khi duyệt; các phần còn lại làm ở trang chi tiết."
      submitLabel="Thêm"
      busy={create.isPending}
      fields={[
        { name: 'base', label: 'Đơn gốc', type: 'select', required: true, options: bases, placeholder: 'Chọn đơn gốc' },
        { name: 'code', label: 'Mã', required: true, help: 'Viết tắt, không trùng loại khác; loại nghỉ tối đa 5 ký tự' },
        { name: 'name', label: 'Tên loại đơn', required: true },
      ]}
      onSubmit={(v) => create.mutate(v)}
    />
  );
}
