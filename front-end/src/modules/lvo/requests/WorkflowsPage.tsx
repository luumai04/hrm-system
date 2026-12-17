import { ArrowDown, ArrowUp, Plus, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { ConfirmDialog, FilterSelect, FormDialog, type FormValues, type Option } from '@/components/data/form';
import { DataBlock, EmptyBlock, PageHeader, Panel, StatusBadge } from '@/components/data/page';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useAction, useEmployeeOptions, useFetch } from '@/lib/hooks';
import { APPROVER_KINDS, LEVEL_MODES, toOptions } from '@/lib/labels';

type Kind = 'MANAGER' | 'UPPER_MANAGER' | 'HEAD' | 'ROLE' | 'EMPLOYEE';
interface Approver {
  kind: Kind;
  roleId?: number | null;
  employeeId?: number | null;
}
interface Condition {
  field: 'days' | 'amount';
  min: number;
}
interface Level {
  mode: 'ANY' | 'ALL';
  approvers: Approver[];
  when?: Condition | null;
}
export interface Workflow {
  id: number;
  name: string;
  description: string | null;
  levels: Level[];
  defaultFor: string | null;
  defaultLabel: string | null;
  summary: string[];
  usedBy: string[];
}

const MAX_LEVELS = 5;
const MAX_APPROVERS = 10;
const newLevel = (): Level => ({ mode: 'ANY', approvers: [{ kind: 'MANAGER' }] });
const CONDITIONS: Option[] = [{ value: 'days', label: 'Khi số ngày nghỉ từ' }, { value: 'amount', label: 'Khi số tiền từ (đ)' }];

// Các cấp của một quy trình: mỗi cấp chọn cách duyệt và danh sách người duyệt.
function LevelsEditor({ levels, onChange: save, roles, people }: { levels: Level[]; onChange: (levels: Level[]) => void; roles: Option[]; people: Option[] }) {
  // Cấp 1 luôn áp dụng: cấp được chuyển lên đầu thì bỏ điều kiện.
  const onChange = (next: Level[]) => save(next.map((l, i) => (i === 0 ? { ...l, when: undefined } : l)));
  const setLevel = (index: number, level: Level) => onChange(levels.map((l, i) => (i === index ? level : l)));
  const move = (index: number, delta: number) => {
    const next = [...levels];
    [next[index], next[index + delta]] = [next[index + delta], next[index]];
    onChange(next);
  };
  return (
    <div className="space-y-3">
      <h3 className="font-semibold">Các cấp duyệt</h3>
      <ol className="space-y-3">
        {levels.map((level, index) => {
          const setApprover = (at: number, patch: Partial<Approver>) => setLevel(index, { ...level, approvers: level.approvers.map((a, i) => (i === at ? { ...a, ...patch } : a)) });
          return (
            <li key={index} className="rounded-lg border p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="tone-info flex size-7 flex-none items-center justify-center rounded-full text-xs font-semibold">{index + 1}</span>
                <span className="font-medium">Cấp {index + 1}</span>
                {level.approvers.length > 1 ? <FilterSelect value={level.mode} onChange={(mode) => setLevel(index, { ...level, mode: (mode || 'ANY') as Level['mode'] })} options={toOptions(LEVEL_MODES)} placeholder="Cách duyệt" className="w-48" /> : null}
                <span className="ml-auto flex gap-1">
                  <Button type="button" variant="ghost" size="icon" className="size-8" aria-label={`Đưa cấp ${index + 1} lên`} disabled={index === 0} onClick={() => move(index, -1)}><ArrowUp /></Button>
                  <Button type="button" variant="ghost" size="icon" className="size-8" aria-label={`Đưa cấp ${index + 1} xuống`} disabled={index === levels.length - 1} onClick={() => move(index, 1)}><ArrowDown /></Button>
                  <Button type="button" variant="ghost" size="icon" className="text-destructive size-8" aria-label={`Xóa cấp ${index + 1}`} disabled={levels.length === 1} onClick={() => onChange(levels.filter((_, i) => i !== index))}><Trash2 /></Button>
                </span>
              </div>
              {index > 0 ? (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <FilterSelect value={level.when?.field ?? ''} onChange={(field) => setLevel(index, { ...level, when: field ? { field: field as Condition['field'], min: level.when?.min ?? 0 } : undefined })} options={CONDITIONS} placeholder="Luôn áp dụng" className="w-52 max-sm:flex-1" />
                  {level.when ? <Input type="number" min={0} step="any" aria-label={`Ngưỡng của cấp ${index + 1}`} value={level.when.min || ''} onChange={(e) => setLevel(index, { ...level, when: { ...level.when!, min: Number(e.target.value) } })} className="num h-8 w-28" /> : null}
                  {level.when ? <span className="text-muted-foreground text-xs">{level.when.field === 'days' ? 'ngày trở lên' : 'đ trở lên'}</span> : null}
                </div>
              ) : null}
              <ul className="mt-2 space-y-2">
                {level.approvers.map((a, at) => (
                  <li key={at} className="flex flex-wrap items-center gap-2">
                    <FilterSelect value={a.kind} onChange={(kind) => setApprover(at, { kind: (kind || 'MANAGER') as Kind, roleId: null, employeeId: null })} options={toOptions(APPROVER_KINDS)} placeholder="Người duyệt" className="w-44 max-sm:flex-1" />
                    {a.kind === 'ROLE' ? <FilterSelect value={a.roleId ? String(a.roleId) : ''} onChange={(id) => setApprover(at, { roleId: id ? Number(id) : null })} options={roles} placeholder="Chọn vai trò" className="w-48 max-sm:flex-1" /> : null}
                    {a.kind === 'EMPLOYEE' ? <FilterSelect value={a.employeeId ? String(a.employeeId) : ''} onChange={(id) => setApprover(at, { employeeId: id ? Number(id) : null })} options={people} placeholder="Chọn nhân viên" className="w-56 max-sm:flex-1" /> : null}
                    <Button type="button" variant="ghost" size="icon" className="size-8" aria-label="Bỏ người duyệt này" disabled={level.approvers.length === 1} onClick={() => setLevel(index, { ...level, approvers: level.approvers.filter((_, i) => i !== at) })}><X /></Button>
                  </li>
                ))}
              </ul>
              {level.approvers.length < MAX_APPROVERS ? (
                <Button type="button" variant="ghost" size="sm" className="mt-1" onClick={() => setLevel(index, { ...level, approvers: [...level.approvers, { kind: 'ROLE' }] })}><Plus />Thêm người duyệt</Button>
              ) : null}
            </li>
          );
        })}
      </ol>
      {levels.length < MAX_LEVELS ? <Button type="button" variant="outline" size="sm" onClick={() => onChange([...levels, newLevel()])}><Plus />Thêm cấp duyệt</Button> : null}
      <p className="text-muted-foreground text-xs">
        Chọn vai trò thì bất kỳ ai có vai trò đó duyệt cũng được. Người duyệt là chính người gửi thì được bỏ qua; quản lý hay trưởng phòng không có, người cụ thể đã nghỉ việc thì HR duyệt thay.
      </p>
    </div>
  );
}

function WorkflowCard({ workflow, canEdit, onEdit, onDelete }: { workflow: Workflow; canEdit: boolean; onEdit: () => void; onDelete: () => void }) {
  const removable = !workflow.defaultFor && !workflow.usedBy.length;
  return (
    <Panel
      title={
        <span className="flex flex-wrap items-center gap-2">
          {workflow.name}
          {workflow.defaultFor ? <StatusBadge label="Mặc định" tone="info" /> : null}
        </span>
      }
      actions={
        canEdit ? (
          <span className="flex gap-1">
            <Button size="sm" variant="ghost" onClick={onEdit}>Sửa</Button>
            {removable ? <Button size="sm" variant="ghost" className="text-destructive hover:text-destructive" onClick={onDelete}>Xóa</Button> : null}
          </span>
        ) : null
      }
    >
      {workflow.description ? <p className="text-muted-foreground mb-2 text-sm">{workflow.description}</p> : null}
      <ol className="space-y-1.5 text-sm">
        {workflow.summary.map((names, index) => (
          <li key={index} className="flex gap-2">
            <span className="tone-info flex size-6 flex-none items-center justify-center rounded-full text-xs font-semibold">{index + 1}</span>
            <span className="min-w-0">
              {names || 'Chưa chọn người duyệt'}
              {workflow.levels[index].approvers.length > 1 ? <span className="text-muted-foreground"> · {LEVEL_MODES[workflow.levels[index].mode]}</span> : null}
            </span>
          </li>
        ))}
      </ol>
      <p className="text-muted-foreground mt-3 border-t pt-2 text-xs">{workflow.usedBy.length ? `Đang dùng cho: ${workflow.usedBy.join(', ')}` : workflow.defaultFor ? `Dùng cho loại ${workflow.defaultLabel?.toLowerCase()} chưa chọn quy trình riêng` : 'Chưa loại đơn nào dùng'}</p>
    </Panel>
  );
}

// Danh mục quy trình duyệt (chốt 13/12/2026): HR đặt tên quy trình, mỗi loại đơn chọn một quy trình ở màn Loại đơn.
export function WorkflowsPage() {
  const { can } = useAuth();
  const canEdit = can('core.approval', 'update');
  const query = useFetch<Workflow[]>('/approval-workflows');
  const roles = (useFetch<{ id: number; name: string }[]>('/approval-workflows/roles').data ?? []).map((r) => ({ value: String(r.id), label: r.name }));
  const people = useEmployeeOptions('ACTIVE');
  const [editing, setEditing] = useState<Partial<Workflow> | null>(null);
  const [levels, setLevels] = useState<Level[]>([]);
  const [removing, setRemoving] = useState<Workflow | null>(null);
  const open = (w: Partial<Workflow>) => {
    setLevels(w.levels ?? [newLevel()]);
    setEditing(w);
  };
  const refresh = ['/approval-workflows', '/request-types', '/lvo/types'];
  const save = useAction((v: FormValues) => (editing?.id ? api.put(`/approval-workflows/${editing.id}`, { ...v, levels }) : api.post('/approval-workflows', { ...v, levels })), {
    refresh,
    success: 'Đã lưu quy trình duyệt.',
    onDone: () => setEditing(null),
  });
  const remove = useAction((w: Workflow) => api.delete(`/approval-workflows/${w.id}`), { refresh, success: 'Đã xóa quy trình duyệt.', onDone: () => setRemoving(null) });

  return (
    <>
      <PageHeader
        title="Quy trình duyệt"
        note="Đơn đi lần lượt qua từng cấp; cấp cuối duyệt xong thì đơn được duyệt. Cấp có nhiều người duyệt thì chọn một người duyệt là đủ, hoặc tất cả cùng duyệt (một người từ chối là đơn bị từ chối)."
        actions={canEdit ? <Button onClick={() => open({})}><Plus />Thêm quy trình</Button> : null}
      />
      <DataBlock query={query} rows={6}>
        {(rows) =>
          rows.length ? (
            <div className="grid gap-4 xl:grid-cols-2">
              {rows.map((w) => <WorkflowCard key={w.id} workflow={w} canEdit={canEdit} onEdit={() => open(w)} onDelete={() => setRemoving(w)} />)}
            </div>
          ) : (
            <EmptyBlock>Chưa có quy trình duyệt.</EmptyBlock>
          )
        }
      </DataBlock>
      <FormDialog
        open={Boolean(editing)}
        onOpenChange={() => setEditing(null)}
        title={editing?.id ? 'Sửa quy trình duyệt' : 'Thêm quy trình duyệt'}
        wide
        busy={save.isPending}
        initial={{ name: editing?.name, description: editing?.description }}
        fields={[
          { name: 'name', label: 'Tên quy trình', required: true, placeholder: 'VD: Nghỉ dài ngày' },
          { name: 'description', label: 'Mô tả', placeholder: 'Dùng cho loại đơn nào, vì sao' },
        ]}
        onSubmit={(v) => save.mutate(v)}
      >
        <LevelsEditor levels={levels} onChange={setLevels} roles={roles} people={people} />
      </FormDialog>
      <ConfirmDialog
        open={Boolean(removing)}
        onOpenChange={() => setRemoving(null)}
        title="Xóa quy trình duyệt"
        description={`Xóa quy trình ${removing?.name ?? ''}? Quy trình chưa loại đơn nào dùng nên xóa không ảnh hưởng đơn nào.`}
        confirmLabel="Xóa"
        busy={remove.isPending}
        onConfirm={() => removing && remove.mutate(removing)}
      />
    </>
  );
}
