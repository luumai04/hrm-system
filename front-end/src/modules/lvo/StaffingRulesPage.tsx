import { Plus } from 'lucide-react';
import { useState } from 'react';
import { t } from '@i18n';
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
    { refresh: ['/lvo/staffing', '/home'], success: t('Đã lưu ngưỡng nhân sự.'), onDone: () => setEditing(null) },
  );
  const removing = useRemoveDialog<RuleRow>({ noun: t('ngưỡng nhân sự'), name: (r) => `${r.departmentName}, ${r.shiftName ?? t('mọi ca')}`, path: (r) => `/lvo/staffing-rules/${r.rule.id}`, refresh: ['/lvo/staffing', '/home'] });

  return (
    <>
      <PageHeader
        title={t('Ngưỡng nhân sự')}
        actions={can('lvo.staffing', 'create') ? <Button onClick={() => setEditing('new')}><Plus />{t('Thêm ngưỡng')}</Button> : null}
      />
      <Panel>
        <DataBlock query={query} rows={4}>
          {(rows) => (
            <DataTable
              rows={rows}
              rowKey={(r) => r.rule.id}
              empty={t('Chưa đặt ngưỡng nào.')}
              actions={editable ? (r) => <RowActions label={r.departmentName} items={[{ label: t('Sửa'), onSelect: () => setEditing(r) }, { label: t('Xóa'), danger: true, onSelect: () => removing.ask(r) }]} /> : undefined}
              columns={[
                { header: t('Phòng ban'), primary: true, cell: (r) => <span><span className="font-medium">{r.departmentName}</span> <span className="code text-muted-foreground text-xs">{r.departmentCode}</span></span> },
                { header: t('Ca'), cell: (r) => (r.shiftCode ? `${r.shiftCode} · ${r.shiftName}` : t('Mọi ca')) },
                { header: t('Tối thiểu'), align: 'right', cell: (r) => <span className="num font-medium">{t('{minStaff} người', { minStaff: r.rule.minStaff })}</span> },
                { header: t('Trạng thái'), cell: (r) => <StatusBadge code={r.rule.status === 'ACTIVE' ? 'OPEN' : 'INACTIVE'} label={r.rule.status === 'ACTIVE' ? t('Đang áp dụng') : t('Tạm tắt')} /> },
                { header: t('Cập nhật'), hideOnMobile: true, cell: (r) => <span className="text-muted-foreground text-xs">{r.rule.updatedBy}, <span className="num">{fmtDateTime(r.rule.updatedAt)}</span></span> },
              ]}
            />
          )}
        </DataBlock>
      </Panel>
      <FormDialog
        open={Boolean(editing)}
        onOpenChange={(open) => !open && setEditing(null)}
        title={current ? t('Sửa ngưỡng nhân sự') : t('Thêm ngưỡng nhân sự')}
        description={t('Ngưỡng theo ca được ưu tiên hơn ngưỡng áp dụng mọi ca của cùng phòng.')}
        busy={save.isPending}
        initial={current ? { departmentId: String(current.rule.departmentId), shiftId: current.rule.shiftId ? String(current.rule.shiftId) : null, minStaff: current.rule.minStaff, status: current.rule.status } : { status: 'ACTIVE' }}
        fields={[
          { name: 'departmentId', label: t('Phòng ban'), type: 'select', required: true, options: departments },
          { name: 'shiftId', label: t('Ca'), type: 'select', options: (shifts ?? []).filter((s) => s.status === 'ACTIVE').map((s) => ({ value: String(s.id), label: `${s.code} · ${s.name}` })), placeholder: t('Mọi ca'), help: t('Bỏ trống để áp dụng cho mọi ca của phòng') },
          { name: 'minStaff', label: t('Số người tối thiểu còn làm'), type: 'number', required: true, step: '1' },
          { name: 'status', label: t('Trạng thái'), type: 'select', required: true, options: [{ value: 'ACTIVE', label: t('Đang áp dụng') }, { value: 'INACTIVE', label: t('Tạm tắt') }], when: () => Boolean(current) },
        ]}
        onSubmit={(values) => save.mutate(values)}
      />
      {removing.dialog}
    </>
  );
}
