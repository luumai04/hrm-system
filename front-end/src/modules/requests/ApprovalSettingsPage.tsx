import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { FilterSelect } from '@/components/data/form';
import { DataBlock, PageHeader, Panel } from '@/components/data/page';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useAction, useEmployeeOptions, useFetch } from '@/lib/hooks';
import { toOptions } from '@/lib/labels';

type Kind = 'MANAGER' | 'HEAD' | 'HR' | 'BOARD' | 'EMPLOYEE';
interface Step {
  kind: Kind;
  employeeId?: number | null;
}
interface Policy {
  type: string;
  label: string;
  steps: Step[];
}

const KINDS: Record<Kind, string> = { MANAGER: 'Quản lý trực tiếp', HEAD: 'Trưởng phòng', HR: 'HR', BOARD: 'Ban giám đốc', EMPLOYEE: 'Người cụ thể' };
const MAX_LEVELS = 5;

// Một loại đơn: danh sách cấp duyệt theo thứ tự, thêm / xóa / đổi thứ tự, lưu riêng từng loại.
function PolicyCard({ policy, people, canEdit }: { policy: Policy; people: { value: string; label: string }[]; canEdit: boolean }) {
  const [steps, setSteps] = useState<Step[]>(policy.steps);
  useEffect(() => setSteps(policy.steps), [policy.steps]);
  const save = useAction(() => api.put(`/approval-policies/${policy.type}`, steps), { refresh: ['/approval-policies', '/home'], success: `Đã lưu quy trình duyệt ${policy.label.toLowerCase()}.` });
  const change = (index: number, patch: Partial<Step>) => setSteps((list) => list.map((s, i) => (i === index ? { ...s, ...patch } : s)));
  const move = (index: number, delta: number) =>
    setSteps((list) => {
      const next = [...list];
      [next[index], next[index + delta]] = [next[index + delta], next[index]];
      return next;
    });
  const nameOf = (id?: number | null) => people.find((p) => p.value === String(id))?.label ?? 'chưa chọn';
  const summary = steps.map((s) => (s.kind === 'EMPLOYEE' ? nameOf(s.employeeId) : KINDS[s.kind])).join(' → ');
  const dirty = JSON.stringify(steps) !== JSON.stringify(policy.steps);
  return (
    <Panel
      title={
        <span>
          {policy.label} <span className="text-muted-foreground text-sm font-normal">{steps.length} cấp</span>
        </span>
      }
      actions={canEdit ? <Button size="sm" disabled={!dirty || save.isPending} onClick={() => save.mutate()}>Lưu</Button> : null}
    >
      <p className="text-muted-foreground mb-3 text-sm">{summary}</p>
      <ol className="space-y-2">
        {steps.map((step, index) => (
          <li key={index} className="flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2">
            <span className="tone-info flex size-7 flex-none items-center justify-center rounded-full text-xs font-semibold">{index + 1}</span>
            <FilterSelect value={step.kind} onChange={(kind) => change(index, { kind: (kind || 'MANAGER') as Kind, employeeId: null })} options={toOptions(KINDS)} placeholder="Kiểu người duyệt" className="w-44" />
            {step.kind === 'EMPLOYEE' ? <FilterSelect value={step.employeeId ? String(step.employeeId) : ''} onChange={(id) => change(index, { employeeId: id ? Number(id) : null })} options={people} placeholder="Chọn nhân viên" className="w-56" /> : null}
            {canEdit ? (
              <span className="ml-auto flex gap-1">
                <Button variant="ghost" size="icon" className="size-8" aria-label="Đưa lên" disabled={index === 0} onClick={() => move(index, -1)}><ArrowUp /></Button>
                <Button variant="ghost" size="icon" className="size-8" aria-label="Đưa xuống" disabled={index === steps.length - 1} onClick={() => move(index, 1)}><ArrowDown /></Button>
                <Button variant="ghost" size="icon" className="text-destructive size-8" aria-label={`Xóa cấp ${index + 1}`} disabled={steps.length === 1} onClick={() => setSteps(steps.filter((_, i) => i !== index))}><Trash2 /></Button>
              </span>
            ) : null}
          </li>
        ))}
      </ol>
      {canEdit && steps.length < MAX_LEVELS ? (
        <Button variant="outline" size="sm" className="mt-3" onClick={() => setSteps([...steps, { kind: 'HR' }])}><Plus />Thêm cấp duyệt</Button>
      ) : null}
    </Panel>
  );
}

// Thiết lập người duyệt theo loại đơn, tối đa 5 cấp (README, Quyết định khác với tài liệu).
export function ApprovalSettingsPage() {
  const { can } = useAuth();
  const query = useFetch<Policy[]>('/approval-policies');
  const people = useEmployeeOptions();
  return (
    <>
      <PageHeader
        title="Thiết lập duyệt"
        note="Đơn đi lần lượt qua từng cấp; cấp cuối duyệt thì đơn mới được duyệt. Quản lý trực tiếp hoặc Trưởng phòng không có thì HR duyệt; cấp nào rơi vào chính người gửi thì tự bỏ qua."
      />
      <DataBlock query={query} rows={6}>
        {(policies) => (
          <div className="grid gap-4 xl:grid-cols-2">
            {policies.map((p) => <PolicyCard key={p.type} policy={p} people={people} canEdit={can('core.approval', 'update')} />)}
          </div>
        )}
      </DataBlock>
    </>
  );
}
