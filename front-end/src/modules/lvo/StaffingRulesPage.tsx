import { Plus } from 'lucide-react';
import { useState } from 'react';
import { FormDialog, useRemoveDialog, type FormValues } from '@/components/data/form';
import { DataBlock, PageHeader, Panel, StatusBadge } from '@/components/data/page';
import { DataTable, RowActions } from '@/components/data/table';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fmtDateTime } from '@/lib/format';
import { useAction, useFetch, useOptions } from '@/lib/hooks';

interface RuleRow {
  rule: { id: number; departmentId: number; shiftId: number | null; minStaff: number; status: string; updatedBy: string; updatedAt: string };
  departmentName: string;
  departmentCode: string;
  shiftCode: string | null;
  shiftName: string | null;
}

// LVO-05: HR đặt số người tối thiểu phải còn làm của từng phòng (từng ca nếu cần).
export function StaffingRulesPage() {
  const { can } = useAuth();
  const [editing, setEditing] = useState<RuleRow | 'new' | null>(null);
  const query = useFetch<RuleRow[]>('/lvo/staffing-rules');
  const departments = useOptions('/departments', { status: 'ACTIVE' });
  const { data: shifts } = useFetch<{ id: number; code: string; name: string; status: string }[]>('/att/shifts');
  const editable = can('lvo.staffing', 'update');
  const current = editing && editing !== 'new' ? editing : null;
  const save = useAction(
    (values: FormValues) => {
      const body = { ...values, shiftId: values.shiftId || null, status: values.status ?? 'ACTIVE' };
      return current ? api.put(`/lvo/staffing-rules/${current.rule.id}`, body) : api.post('/lvo/staffing-rules', body);
    },
    { refresh: ['/lvo/staffing', '/home'], success: 'Đã lưu ngưỡng nhân sự.', onDone: () => setEditing(null) },
  );
  const removing = useRemoveDialog<RuleRow>({ noun: 'ngưỡng nhân sự', name: (r) => `${r.departmentName}, ${r.shiftName ?? 'mọi ca'}`, path: (r) => `/lvo/staffing-rules/${r.rule.id}`, refresh: ['/lvo/staffing', '/home'] });

  return (
    <>
      <PageHeader
        title="Ngưỡng nhân sự"
        actions={can('lvo.staffing', 'create') ? <Button onClick={() => setEditing('new')}><Plus />Thêm ngưỡng</Button> : null}
      />
      <Panel>
        <DataBlock query={query} rows={4}>
          {(rows) => (
            <DataTable
              rows={rows}
              rowKey={(r) => r.rule.id}
              empty="Chưa đặt ngưỡng nào."
              actions={editable ? (r) => <RowActions label={r.departmentName} items={[{ label: 'Sửa', onSelect: () => setEditing(r) }, { label: 'Xóa', danger: true, onSelect: () => removing.ask(r) }]} /> : undefined}
              columns={[
                { header: 'Phòng ban', primary: true, cell: (r) => <span><span className="font-medium">{r.departmentName}</span> <span className="code text-muted-foreground text-xs">{r.departmentCode}</span></span> },
                { header: 'Ca', cell: (r) => (r.shiftCode ? `${r.shiftCode} · ${r.shiftName}` : 'Mọi ca') },
                { header: 'Tối thiểu', align: 'right', cell: (r) => <span className="num font-medium">{r.rule.minStaff} người</span> },
                { header: 'Trạng thái', cell: (r) => <StatusBadge code={r.rule.status === 'ACTIVE' ? 'OPEN' : 'INACTIVE'} label={r.rule.status === 'ACTIVE' ? 'Đang áp dụng' : 'Tạm tắt'} /> },
                { header: 'Cập nhật', hideOnMobile: true, cell: (r) => <span className="text-muted-foreground text-xs">{r.rule.updatedBy}, <span className="num">{fmtDateTime(r.rule.updatedAt)}</span></span> },
              ]}
            />
          )}
        </DataBlock>
      </Panel>
      <FormDialog
        open={Boolean(editing)}
        onOpenChange={(open) => !open && setEditing(null)}
        title={current ? 'Sửa ngưỡng nhân sự' : 'Thêm ngưỡng nhân sự'}
        description="Ngưỡng theo ca được ưu tiên hơn ngưỡng áp dụng mọi ca của cùng phòng."
        busy={save.isPending}
        initial={current ? { departmentId: String(current.rule.departmentId), shiftId: current.rule.shiftId ? String(current.rule.shiftId) : null, minStaff: current.rule.minStaff, status: current.rule.status } : { status: 'ACTIVE' }}
        fields={[
          { name: 'departmentId', label: 'Phòng ban', type: 'select', required: true, options: departments },
          { name: 'shiftId', label: 'Ca', type: 'select', options: (shifts ?? []).filter((s) => s.status === 'ACTIVE').map((s) => ({ value: String(s.id), label: `${s.code} · ${s.name}` })), placeholder: 'Mọi ca', help: 'Bỏ trống để áp dụng cho mọi ca của phòng' },
          { name: 'minStaff', label: 'Số người tối thiểu còn làm', type: 'number', required: true, step: '1' },
          { name: 'status', label: 'Trạng thái', type: 'select', required: true, options: [{ value: 'ACTIVE', label: 'Đang áp dụng' }, { value: 'INACTIVE', label: 'Tạm tắt' }], when: () => Boolean(current) },
        ]}
        onSubmit={(values) => save.mutate(values)}
      />
      {removing.dialog}
    </>
  );
}
