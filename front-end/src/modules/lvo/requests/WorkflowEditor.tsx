import { ArrowDown, ArrowUp, Plus, Trash2, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { t } from '@i18n';
import { FilterSelect, type Option } from '@/components/data/form';
import { DataBlock, Panel, SaveBar } from '@/components/data/page';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { api } from '@/lib/api';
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
export interface Level {
  mode: 'ANY' | 'ALL' | 'SEQUENCE';
  approvers: Approver[];
  when?: Condition | null;
}

const MAX_LEVELS = 5;
const MAX_APPROVERS = 10;
const newLevel = (): Level => ({ mode: 'ANY', approvers: [{ kind: 'MANAGER' }] });
const CONDITIONS: Option[] = [{ value: 'days', label: t('Khi số ngày nghỉ từ') }, { value: 'amount', label: t('Khi số tiền từ (đ)') }];

// Các cấp của một quy trình: mỗi cấp chọn cách duyệt và danh sách người duyệt.
export function LevelsEditor({ levels, onChange: save, roles, people }: { levels: Level[]; onChange: (levels: Level[]) => void; roles: Option[]; people: Option[] }) {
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
      <h3 className="sr-only">{t('Các cấp duyệt')}</h3>
      <ol className="space-y-3">
        {levels.map((level, index) => {
          const setApprover = (at: number, patch: Partial<Approver>) => setLevel(index, { ...level, approvers: level.approvers.map((a, i) => (i === at ? { ...a, ...patch } : a)) });
          // Cấp "Tất cả" duyệt lần lượt theo thứ tự xếp nên cho đổi thứ tự người duyệt.
          const sequence = level.mode === 'SEQUENCE' && level.approvers.length > 1;
          const moveApprover = (at: number, delta: number) => {
            const next = [...level.approvers];
            [next[at], next[at + delta]] = [next[at + delta], next[at]];
            setLevel(index, { ...level, approvers: next });
          };
          return (
            <li key={index} className="rounded-lg border p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="tone-info flex size-7 flex-none items-center justify-center rounded-full text-xs font-semibold">{index + 1}</span>
                <span className="font-medium">{t('Cấp {index}', { index: index + 1 })}</span>
                {level.approvers.length > 1 ? <FilterSelect value={level.mode} onChange={(mode) => setLevel(index, { ...level, mode: (mode || 'ANY') as Level['mode'] })} options={toOptions(LEVEL_MODES)} placeholder={t('Cách duyệt')} className="w-56" /> : null}
                <span className="ml-auto flex gap-1">
                  <Button type="button" variant="ghost" size="icon" className="size-8" aria-label={t('Đưa cấp {index} lên', { index: index + 1 })} disabled={index === 0} onClick={() => move(index, -1)}><ArrowUp /></Button>
                  <Button type="button" variant="ghost" size="icon" className="size-8" aria-label={t('Đưa cấp {index} xuống', { index: index + 1 })} disabled={index === levels.length - 1} onClick={() => move(index, 1)}><ArrowDown /></Button>
                  <Button type="button" variant="ghost" size="icon" className="text-destructive size-8" aria-label={t('Xóa cấp {index}', { index: index + 1 })} disabled={levels.length === 1} onClick={() => onChange(levels.filter((_, i) => i !== index))}><Trash2 /></Button>
                </span>
              </div>
              {index > 0 ? (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <FilterSelect value={level.when?.field ?? ''} onChange={(field) => setLevel(index, { ...level, when: field ? { field: field as Condition['field'], min: level.when?.min ?? 0 } : undefined })} options={CONDITIONS} placeholder={t('Luôn áp dụng')} className="w-52 max-sm:flex-1" />
                  {level.when ? <Input type="number" min={0} step="any" aria-label={t('Ngưỡng của cấp {index}', { index: index + 1 })} value={level.when.min || ''} onChange={(e) => setLevel(index, { ...level, when: { ...level.when!, min: Number(e.target.value) } })} className="num h-8 w-36" /> : null}
                  {level.when ? <span className="text-muted-foreground text-xs">{level.when.field === 'days' ? t('ngày trở lên') : t('đ trở lên')}</span> : null}
                </div>
              ) : null}
              <ul className="mt-2 space-y-2">
                {level.approvers.map((a, at) => (
                  <li key={at} className="flex flex-wrap items-center gap-2">
                    {sequence ? <span className="num text-muted-foreground w-5 text-right text-xs">{at + 1}.</span> : null}
                    <FilterSelect value={a.kind} onChange={(kind) => setApprover(at, { kind: (kind || 'MANAGER') as Kind, roleId: null, employeeId: null })} options={toOptions(APPROVER_KINDS)} placeholder={t('Người duyệt')} className="w-44 max-sm:flex-1" />
                    {a.kind === 'ROLE' ? <FilterSelect value={a.roleId ? String(a.roleId) : ''} onChange={(id) => setApprover(at, { roleId: id ? Number(id) : null })} options={roles} placeholder={t('Chọn vai trò')} className="w-48 max-sm:flex-1" /> : null}
                    {a.kind === 'EMPLOYEE' ? <FilterSelect value={a.employeeId ? String(a.employeeId) : ''} onChange={(id) => setApprover(at, { employeeId: id ? Number(id) : null })} options={people} placeholder={t('Chọn nhân viên')} className="w-56 max-sm:flex-1" /> : null}
                    {sequence ? (
                      <>
                        <Button type="button" variant="ghost" size="icon" className="size-8" aria-label={t('Duyệt trước')} disabled={at === 0} onClick={() => moveApprover(at, -1)}><ArrowUp /></Button>
                        <Button type="button" variant="ghost" size="icon" className="size-8" aria-label={t('Duyệt sau')} disabled={at === level.approvers.length - 1} onClick={() => moveApprover(at, 1)}><ArrowDown /></Button>
                      </>
                    ) : null}
                    <Button type="button" variant="ghost" size="icon" className="size-8" aria-label={t('Bỏ người duyệt này')} disabled={level.approvers.length === 1} onClick={() => setLevel(index, { ...level, approvers: level.approvers.filter((_, i) => i !== at) })}><X /></Button>
                  </li>
                ))}
              </ul>
              {level.approvers.length < MAX_APPROVERS ? (
                <Button type="button" variant="ghost" size="sm" className="mt-1" onClick={() => setLevel(index, { ...level, approvers: [...level.approvers, { kind: 'ROLE' }] })}><Plus />{t('Thêm người duyệt')}</Button>
              ) : null}
            </li>
          );
        })}
      </ol>
      {levels.length < MAX_LEVELS ? <Button type="button" variant="outline" size="sm" onClick={() => onChange([...levels, newLevel()])}><Plus />{t('Thêm cấp duyệt')}</Button> : null}
      <p className="text-muted-foreground text-xs">
        {t('Cấp có nhiều người duyệt: Tất cả là lần lượt từng người theo thứ tự xếp; Hoặc là một người duyệt là đủ; Song song là mọi người nhận đơn cùng lúc và phải duyệt đủ. Ở Tất cả và Song song, một người từ chối là đơn bị từ chối. Chọn vai trò thì bất kỳ ai có vai trò đó duyệt cũng được. Người duyệt là chính người gửi thì được bỏ qua; quản lý hay trưởng phòng không có, người cụ thể đã nghỉ việc thì HR duyệt thay.')}
      </p>
    </div>
  );
}

// Quy trình duyệt của một loại đơn, loại nghỉ hoặc quy trình tuyển dụng (chủ dự án chốt 24/12/2026): đọc và lưu theo `path`.
// `onDraft`: trang có nút Lưu chung thì nhận bản đang sửa thay vì hiện nút Lưu riêng.
interface WorkflowProps {
  path: string;
  title?: string;
  canEdit: boolean;
  warnings?: (levels: Level[]) => ReactNode;
  onDraft?: (levels: Level[], changed: boolean) => void;
}

export function WorkflowPanel(props: WorkflowProps) {
  const query = useFetch<{ levels: Level[] }>(props.path);
  return <DataBlock query={query} rows={3}>{(data) => <WorkflowForm key={props.path} {...props} initial={data.levels} />}</DataBlock>;
}

function WorkflowForm({ path, title, initial, canEdit, warnings, onDraft }: WorkflowProps & { initial: Level[] }) {
  const [levels, setLevels] = useState<Level[]>(initial);
  const [saved, setSaved] = useState<Level[]>(initial);
  const differs = (next: Level[]) => JSON.stringify(next) !== JSON.stringify(saved);
  const roles = (useFetch<{ id: number; name: string }[]>('/approval-workflows/roles').data ?? []).map((r) => ({ value: String(r.id), label: r.name }));
  const people = useEmployeeOptions('ACTIVE');
  const save = useAction(() => api.put(path, { levels }), { refresh: path, success: t('Đã lưu quy trình duyệt.'), onDone: () => setSaved(levels) });
  const change = (next: Level[]) => {
    setLevels(next);
    onDraft?.(next, differs(next));
  };
  return (
    <div>
      <Panel title={title}>
        <fieldset disabled={!canEdit} className="min-w-0">
          <LevelsEditor levels={levels} onChange={change} roles={roles} people={people} />
        </fieldset>
        {warnings ? <div className="mt-3 space-y-3 empty:hidden">{warnings(levels)}</div> : null}
      </Panel>
      {canEdit && !onDraft ? <SaveBar changes={differs(levels)} busy={save.isPending} onSave={() => save.mutate()} onReset={() => setLevels(saved)} /> : null}
    </div>
  );
}
