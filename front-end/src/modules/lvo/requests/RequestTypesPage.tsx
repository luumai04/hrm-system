import { Plus } from 'lucide-react';
import { useState } from 'react';
import type { Field, FormValues, Option } from '@/components/data/form';
import { Dash, DataBlock, PageHeader, Panel, StatusBadge } from '@/components/data/page';
import { DataTable } from '@/components/data/table';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useAction, useFetch } from '@/lib/hooks';
import type { LayoutItem } from '@/lib/request-fields';
import { REQUEST_BASES } from '@/lib/labels';
import { GROUPS } from './groups';
import type { RequestGroup } from './groups/types';
import type { RequestKind } from './model';
import { RequestTypeDialog } from './RequestTypeDialog';
import type { Workflow } from './WorkflowsPage';

interface LeaveType {
  id: number;
  code: string;
  name: string;
  paid: boolean;
  deductAnnual: boolean;
  countsAsWork: boolean;
  remoteWork: boolean;
  requirePunch: boolean;
  allowHalfDay: boolean;
  noticeDays: number;
  backdateDays: number;
  maxDays: number | null;
  requireAttachment: boolean;
  description: string | null;
  status: string;
  workflowId: number | null;
  fields: LayoutItem[];
}

interface RequestType {
  id: number;
  code: string;
  name: string;
  base: RequestKind;
  workflowId: number;
  workflowName: string;
  description: string | null;
  status: string;
  isSystem: boolean;
  fields: LayoutItem[];
}

// Loại nghỉ có thuộc tính riêng nên lưu ở LVO, các loại còn lại ở danh mục loại đơn của CORE; trên màn chung một bảng theo nhóm.
type Row = { base: RequestKind; workflow: string } & ({ leave: LeaveType; other?: never } | { other: RequestType; leave?: never });
type Editing = { group: RequestGroup; row?: Row };

const data = (r: Row) => r.leave ?? r.other;
const active = (r: Row) => data(r).status === 'ACTIVE';
const yesNo = (r: Row, value: (t: LeaveType) => boolean) => (r.leave ? (value(r.leave) ? 'Có' : 'Không') : <Dash />);
const LEAVE_DEFAULTS = { paid: true, deductAnnual: false, allowHalfDay: true, noticeDays: 1, backdateDays: 0 };

const requestBody = (r: Partial<RequestType>, v: FormValues = {}) => ({ code: r.code, name: r.name, base: r.base, workflowId: r.workflowId, description: r.description ?? null, status: r.status ?? 'ACTIVE', ...v });

function leaveBody(v: FormValues) {
  const work = Boolean(v.countsAsWork);
  const paid = work || Boolean(v.paid);
  return { ...v, countsAsWork: work, remoteWork: work && Boolean(v.remoteWork), requirePunch: work && Boolean(v.requirePunch), paid, deductAnnual: paid && !work ? Boolean(v.deductAnnual) : false, maxDays: v.maxDays === '' ? null : v.maxDays, workflowId: v.workflowId ? Number(v.workflowId) : null };
}

function formFields(bases: Option[], workflows: Option[], defaultLeave: string): Field[] {
  const isLeave = (v: FormValues) => v.base === 'leave';
  const other = (v: FormValues) => !isLeave(v);
  return [
    ...(bases.length ? [{ name: 'base', label: 'Đơn gốc', type: 'select' as const, required: true, options: bases, placeholder: 'Chọn đơn gốc', help: 'Quyết định trường hệ thống và việc xảy ra khi duyệt (trừ phép, tính lại công, đổi lịch...)' }] : []),
    { name: 'code', label: 'Mã', required: true, help: 'Viết tắt, không trùng loại khác; loại nghỉ hiện mã này trên bảng công' },
    { name: 'name', label: 'Tên loại đơn', required: true },
    { name: 'workflowId', label: 'Quy trình duyệt', type: 'select', options: workflows, placeholder: defaultLeave, help: 'Bỏ trống là dùng quy trình mặc định của đơn nghỉ', when: isLeave },
    { name: 'workflowId', label: 'Quy trình duyệt', type: 'select', required: true, options: workflows, placeholder: 'Chọn quy trình', when: other },
    { name: 'countsAsWork', label: 'Tính là đi làm', type: 'bool', help: 'WFH, đào tạo, hội nghị: tính công như ngày đi làm, không trừ phép', when: isLeave },
    { name: 'remoteWork', label: 'Là đơn làm việc từ xa', type: 'bool', help: 'Ngày được duyệt thì chấm Online được; người làm từ xa không cần đơn này', when: (v) => isLeave(v) && Boolean(v.countsAsWork) },
    { name: 'requirePunch', label: 'Duyệt xong vẫn phải chấm công', type: 'bool', help: 'Tắt thì ngày được duyệt đủ công, không cần chấm. Chỉ áp dụng cho đơn gửi sau khi đổi', when: (v) => isLeave(v) && Boolean(v.countsAsWork) },
    { name: 'paid', label: 'Có lương', type: 'bool', when: (v) => isLeave(v) && !v.countsAsWork },
    { name: 'deductAnnual', label: 'Trừ phép năm', type: 'bool', when: (v) => isLeave(v) && Boolean(v.paid) && !v.countsAsWork },
    { name: 'allowHalfDay', label: 'Cho phép nửa ngày', type: 'bool', when: isLeave },
    { name: 'requireAttachment', label: 'Bắt buộc đính kèm', type: 'bool', when: isLeave },
    { name: 'noticeDays', label: 'Báo trước tối thiểu (ngày)', type: 'number', when: isLeave },
    { name: 'backdateDays', label: 'Đăng ký ngày đã qua (ngày)', type: 'number', help: '0 là không cho', when: isLeave },
    { name: 'maxDays', label: 'Số ngày tối đa mỗi đơn', type: 'number', step: '0.5', help: 'Bỏ trống là không giới hạn', when: isLeave },
    { name: 'description', label: 'Hướng dẫn cho người gửi', type: 'textarea', help: 'Hiện ở form tạo đơn', full: true },
  ];
}

// Danh mục loại đơn theo nhóm: mỗi nhóm một bảng và một nút thêm.
export function RequestTypesPage() {
  const { can } = useAuth();
  const [editing, setEditing] = useState<Editing | null>(null);
  const workflows = useFetch<Workflow[]>(can('core.approval') ? '/approval-workflows' : null).data ?? [];
  const leaveTypes = useFetch<LeaveType[]>(can('lvo.leave_type') ? '/lvo/types' : null);
  const requestTypes = useFetch<RequestType[]>(can('core.approval') ? '/request-types' : null);
  const defaultLeave = workflows.find((w) => w.defaultFor === 'leave')?.name ?? 'Quy trình mặc định';
  const close = () => setEditing(null);
  const refresh = ['/lvo/types', '/request-types', '/approval-workflows'];

  const save = useAction(
    (v: FormValues) => {
      const id = editing?.row ? data(editing.row).id : null;
      if (v.base === 'leave') return id ? api.put(`/lvo/types/${id}`, leaveBody(v)) : api.post('/lvo/types', leaveBody(v));
      const values = { ...v, workflowId: Number(v.workflowId) };
      return id ? api.put(`/request-types/${id}`, requestBody(editing!.row!.other!, values)) : api.post('/request-types', requestBody({}, values));
    },
    { refresh, success: 'Đã lưu loại đơn.', onDone: close },
  );
  const toggle = useAction(
    (r: Row) => {
      const status = active(r) ? 'INACTIVE' : 'ACTIVE';
      return r.leave ? api.post(`/lvo/types/${r.leave.id}/status`, { status }) : api.put(`/request-types/${r.other.id}`, requestBody(r.other, { status }));
    },
    { refresh },
  );

  const rows: Row[] = [
    ...(leaveTypes.data ?? []).map((t): Row => ({ base: 'leave', leave: t, workflow: workflows.find((w) => w.id === t.workflowId)?.name ?? defaultLeave })),
    ...(requestTypes.data ?? []).map((t): Row => ({ base: t.base, other: t, workflow: t.workflowName })),
  ];
  const canEdit = (base: RequestKind) => can(base === 'leave' ? 'lvo.leave_type' : 'core.approval', 'update');
  // Đề nghị cập nhật hồ sơ gửi từ trang hồ sơ nên chỉ có loại hệ thống.
  const baseOptions = (group: RequestGroup): Option[] =>
    group.kinds.filter((base) => base !== 'profile' && can(base === 'leave' ? 'lvo.leave_type' : 'core.approval', base === 'leave' ? 'create' : 'update')).map((base) => ({ value: base, label: REQUEST_BASES[base] }));

  const bases = editing && !editing.row ? baseOptions(editing.group) : [];
  const initial: FormValues = editing?.row
    ? { ...data(editing.row), base: editing.row.base, workflowId: data(editing.row).workflowId ? String(data(editing.row).workflowId) : undefined }
    : { ...LEAVE_DEFAULTS, base: bases.length === 1 ? bases[0]!.value : undefined };
  const query = { data: rows, isLoading: leaveTypes.isLoading || requestTypes.isLoading, error: leaveTypes.error ?? requestTypes.error, refetch: () => { leaveTypes.refetch(); requestTypes.refetch(); } };

  return (
    <>
      <PageHeader title="Loại đơn" note="Các loại đơn nhân viên chọn khi tạo đơn từ, chia 4 nhóm. Mỗi loại chọn một quy trình duyệt ở màn Quy trình duyệt." />
      <div className="space-y-4">
        {GROUPS.map((group) => {
          const absence = group.kinds.includes('leave');
          return (
            <Panel key={group.label} title={group.label} actions={baseOptions(group).length ? <Button size="sm" onClick={() => setEditing({ group })}><Plus />Thêm loại đơn</Button> : null}>
              <DataBlock query={query}>
                {(all) => (
                  <DataTable
                    rows={all.filter((r) => group.kinds.includes(r.base)).sort((a, b) => group.kinds.indexOf(a.base) - group.kinds.indexOf(b.base))}
                    rowKey={(r) => `${r.base}-${data(r).id}`}
                    empty="Chưa có loại đơn nào."
                    columns={[
                      { header: 'Mã', cell: (r) => <span className="code">{data(r).code}</span>, width: '72px' },
                      { header: 'Tên', cell: (r) => data(r).name, primary: true },
                      { header: 'Đơn gốc', cell: (r) => REQUEST_BASES[r.base], hideOnMobile: true },
                      ...(absence
                        ? [
                            { header: 'Có lương', cell: (r: Row) => yesNo(r, (t) => t.paid), hideOnMobile: true },
                            { header: 'Trừ phép năm', cell: (r: Row) => yesNo(r, (t) => t.deductAnnual), hideOnMobile: true },
                            { header: 'Tính là đi làm', cell: (r: Row) => yesNo(r, (t) => t.countsAsWork), hideOnMobile: true },
                            { header: 'Báo trước', cell: (r: Row) => (r.leave ? `${r.leave.noticeDays} ngày` : <Dash />), align: 'right' as const, hideOnMobile: true },
                          ]
                        : []),
                      { header: 'Quy trình duyệt', cell: (r) => r.workflow, hideOnMobile: true },
                      { header: 'Trạng thái', cell: (r) => <StatusBadge code={data(r).status} label={active(r) ? 'Hoạt động' : undefined} /> },
                    ]}
                    actions={(r) =>
                      canEdit(r.base) ? (
                        <>
                          <Button size="sm" variant="ghost" onClick={() => setEditing({ group, row: r })}>Sửa</Button>
                          {r.other?.isSystem ? null : <Button size="sm" variant="ghost" onClick={() => toggle.mutate(r)}>{active(r) ? 'Ngừng' : 'Kích hoạt'}</Button>}
                        </>
                      ) : null
                    }
                  />
                )}
              </DataBlock>
            </Panel>
          );
        })}
      </div>
      {editing ? (
        <RequestTypeDialog
          editing={Boolean(editing.row)}
          typeId={editing.row ? data(editing.row).id : null}
          busy={save.isPending}
          initial={initial}
          initialLayout={editing.row ? data(editing.row).fields : []}
          fields={formFields(bases, workflows.map((w) => ({ value: String(w.id), label: w.name })), defaultLeave)}
          workflows={workflows}
          onClose={close}
          onSave={(v, layout, design) => save.mutate(design ? { ...v, form: design } : { ...v, fields: layout })}
        />
      ) : null}
    </>
  );
}
