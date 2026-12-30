import { Plus } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { t } from '@i18n';
import { FormDialog, useRemoveDialog, type FormValues } from '@/components/data/form';
import { DataBlock, PageHeader, Panel, SaveBar } from '@/components/data/page';
import { RowActions } from '@/components/data/table';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useAction, useFetch } from '@/lib/hooks';
import { SCOPES, toOptions } from '@/lib/labels';
import { leave } from '@/lib/unsaved';
import { cn } from '@/lib/utils';

interface RoleRow {
  id: number;
  code: string | null;
  name: string;
  description: string | null;
  isSystem: boolean;
  accountCount: number;
}

interface PermissionRow {
  key: string;
  name: string;
  actions: string;
  view: boolean;
  create: boolean;
  update: boolean;
  delete: boolean;
  approve: boolean;
  scope: string;
}

const ACTIONS = [
  ['view', 'v', t('Xem')],
  ['create', 'c', t('Tạo')],
  ['update', 'u', t('Sửa')],
  ['delete', 'd', t('Xóa')],
  ['approve', 'a', t('Duyệt')],
] as const;

const MODULES: Record<string, string> = { core: t('Nhân sự và tổ chức'), att: t('Chấm công'), lvo: t('Nghỉ phép, công tác'), rec: t('Tuyển dụng') };

function PermissionMatrix({ role, actions }: { role: RoleRow; actions?: ReactNode }) {
  const { hasRole } = useAuth();
  const query = useFetch<PermissionRow[]>(`/roles/${role.id}/permissions`);
  const [rows, setRows] = useState<PermissionRow[]>([]);
  useEffect(() => {
    if (query.data) setRows(query.data);
  }, [query.data]);
  const save = useAction(() => api.put(`/roles/${role.id}/permissions`, rows), { refresh: '/roles', success: t('Đã lưu quyền. Có hiệu lực ngay từ thao tác tiếp theo của người dùng.') });
  const change = (key: string, patch: Partial<PermissionRow>) =>
    setRows((list) =>
      list.map((row) => {
        if (row.key !== key) return row;
        const next = { ...row, ...patch };
        // BR-CORE-22: có quyền ghi hoặc duyệt thì tự có quyền xem.
        if (next.create || next.update || next.delete || next.approve) next.view = true;
        return next;
      }),
    );
  const changes = rows.filter((row, i) => JSON.stringify(row) !== JSON.stringify(query.data?.[i])).length;
  const ownRole = role.code ? hasRole(role.code) : false;
  // System Admin luôn toàn quyền, không sửa được (chủ dự án chốt 13/12/2026).
  const fixed = role.code === 'ADMIN';
  return (
    <div>
      <Panel title={t('Quyền của {name}', { name: t(role.name) })} actions={actions}>
        {fixed ? (
          <p className="text-muted-foreground mb-2">{t('System Admin luôn có toàn quyền hệ thống trên toàn công ty, không sửa được.')}</p>
        ) : ownRole ? (
          <p className="text-muted-foreground mb-2">{t('Bạn đang giữ vai trò này nên không tự sửa được quyền của nó.')}</p>
        ) : null}
        <DataBlock query={query}>
          {() => (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[540px]">
                <thead>
                  <tr className="text-muted-foreground text-xs">
                    <th className="py-2 text-left font-normal">{t('Chức năng')}</th>
                    {ACTIONS.map(([, , label]) => (
                      <th key={label} className="w-12 text-center font-normal">{label}</th>
                    ))}
                    <th className="w-36 text-left font-normal">{t('Phạm vi dữ liệu')}</th>
                  </tr>
                </thead>
                {Object.entries(MODULES).map(([prefix, title]) => (
                  <tbody key={prefix}>
                    <tr>
                      <th colSpan={7} className="pt-4 pb-1 text-left font-medium">{title}</th>
                    </tr>
                    {rows
                      .filter((r) => r.key.startsWith(`${prefix}.`))
                      .map((row) => (
                        <tr key={row.key} className="border-rule border-t max-md:h-11">
                          <td className="py-1.5 pr-2">{row.name}</td>
                          {ACTIONS.map(([action, letter, label]) => (
                            <td key={action} className="text-center">
                              {row.actions.includes(letter) ? <Checkbox className="mx-auto block" aria-label={`${label}: ${row.name}`} disabled={fixed} checked={row[action]} onCheckedChange={(on) => change(row.key, { [action]: Boolean(on) })} /> : null}
                            </td>
                          ))}
                          <td>
                            <Select value={row.scope} disabled={fixed || !row.view} onValueChange={(scope) => change(row.key, { scope })}>
                              <SelectTrigger className="h-8 w-36" aria-label={t('Phạm vi: {name}', { name: row.name })}>
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {toOptions(SCOPES).map((option) => (
                                  <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                ))}
              </table>
            </div>
          )}
        </DataBlock>
      </Panel>
      {fixed || ownRole ? null : <SaveBar changes={changes} busy={save.isPending} onSave={() => save.mutate()} onReset={() => setRows(query.data ?? [])} />}
    </div>
  );
}

export function RolesPage() {
  const { can } = useAuth();
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [creating, setCreating] = useState(false);
  const query = useFetch<RoleRow[]>('/roles');
  const create = useAction((values: FormValues) => api.post('/roles', values), { refresh: '/roles', success: t('Đã tạo vai trò.'), onDone: () => setCreating(false) });
  const removing = useRemoveDialog<RoleRow>({ noun: t('vai trò'), name: (r) => r.name, path: (r) => `/roles/${r.id}`, refresh: '/roles' });
  const selected = query.data?.find((r) => r.id === selectedId) ?? query.data?.[0];
  const roleOptions = (query.data ?? []).map((r) => ({ value: String(r.id), label: t(r.name) }));
  return (
    <>
      <PageHeader title={t('Vai trò, phân quyền')} actions={can('core.role', 'create') ? <Button onClick={() => setCreating(true)}><Plus />{t('Tạo vai trò')}</Button> : null} />
      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[260px_minmax(0,1fr)]">
        <Panel>
          <DataBlock query={query}>
            {(roles) => (
              <ul className="space-y-0.5">
                {roles.map((role) => (
                  <li key={role.id}>
                    <button type="button" onClick={() => role.id !== selected?.id && leave(() => setSelectedId(role.id))} className={cn('hover:bg-accent w-full rounded-md px-2 py-1.5 text-left', selected?.id === role.id && 'bg-primary-soft text-primary font-medium')}>
                      <span className="block font-medium">{t(role.name)}</span>
                      <span className="text-muted-foreground text-xs">{t('{accountCount} tài khoản', { accountCount: role.accountCount })}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </DataBlock>
        </Panel>
        {selected ? (
          <PermissionMatrix key={selected.id} role={selected} actions={selected.isSystem ? null : <RowActions label={selected.name} items={[{ label: t('Xóa'), danger: true, onSelect: () => removing.ask(selected) }]} />} />
        ) : null}
      </div>
      {removing.dialog}
      <FormDialog
        open={creating}
        onOpenChange={setCreating}
        title={t('Tạo vai trò')}
        fields={[
          { name: 'name', label: t('Tên vai trò'), required: true },
          { name: 'description', label: t('Mô tả'), type: 'textarea' },
          { name: 'copyFromId', label: t('Sao chép quyền từ'), type: 'select', options: roleOptions },
        ]}
        busy={create.isPending}
        onSubmit={(v) => create.mutate(v)}
      />
    </>
  );
}
