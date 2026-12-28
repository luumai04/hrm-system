import { ChevronRight, Plus } from 'lucide-react';
import { useState } from 'react';
import { t } from '@i18n';
import { FormDialog, toFormData, useRemoveDialog, type Field, type FormValues } from '@/components/data/form';
import { DataBlock, Dash, EmptyBlock, PageHeader, Panel, StatusBadge } from '@/components/data/page';
import { DataTable, RowActions } from '@/components/data/table';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useAction, useEmployeeOptions, useFetch, useOptions } from '@/lib/hooks';

export interface DepartmentNode {
  id: number;
  code: string;
  name: string;
  parentId: number | null;
  headEmployeeId: number | null;
  headName: string | null;
  description: string | null;
  employeeCount: number;
  status: string;
  children: DepartmentNode[];
}

interface PositionRow {
  id: number;
  name: string;
  description: string | null;
  status: string;
  employeeCount: number;
}

interface TreeActions {
  onEdit: (n: DepartmentNode) => void;
  onAdd: (n: DepartmentNode) => void;
  onStop: (n: DepartmentNode) => void;
  onRemove: (n: DepartmentNode) => void;
}

function TreeNode({ node, depth, actions, canEdit }: { node: DepartmentNode; depth: number; actions: TreeActions; canEdit: boolean }) {
  return (
    <li>
      <div className="flex min-h-10 items-center gap-2 py-1" style={{ paddingLeft: depth * 20 }}>
        {node.children.length ? <ChevronRight className="text-muted-foreground size-4 rotate-90" /> : <span className="size-4" />}
        <span className="min-w-0 flex-1">
          <span className="font-medium">{node.name}</span> <span className="code text-muted-foreground">{node.code}</span>
          <span className="text-muted-foreground block text-xs">
            {node.headName ? t('Trưởng phòng: {headName}, ', { headName: node.headName }) : t('Chưa có Trưởng phòng, ')}
            {t('{employeeCount} người', { employeeCount: node.employeeCount })}
          </span>
        </span>
        {canEdit ? (
          <RowActions
            label={node.name}
            items={[
              { label: t('Sửa'), onSelect: () => actions.onEdit(node) },
              { label: t('Thêm phòng con'), onSelect: () => actions.onAdd(node) },
              { label: t('Ngừng sử dụng'), onSelect: () => actions.onStop(node) },
              { label: t('Xóa'), danger: true, onSelect: () => actions.onRemove(node) },
            ]}
          />
        ) : null}
      </div>
      {node.children.length ? (
        <ul>
          {node.children.map((child) => (
            <TreeNode key={child.id} node={child} depth={depth + 1} actions={actions} canEdit={canEdit} />
          ))}
        </ul>
      ) : null}
    </li>
  );
}

export function DepartmentsPage() {
  const { can } = useAuth();
  const canEdit = can('core.department', 'update');
  const [editing, setEditing] = useState<Partial<DepartmentNode> | null>(null);
  const query = useFetch<DepartmentNode[]>('/org/tree');
  const departments = useOptions('/departments', { status: 'ACTIVE' });
  const people = useEmployeeOptions();
  const close = () => setEditing(null);
  const save = useAction((values: FormValues) => (editing?.id ? api.put(`/departments/${editing.id}`, values) : api.post('/departments', values)), { refresh: ['/org', '/departments'], success: t('Đã lưu phòng ban.'), onDone: close });
  const deactivate = useAction((id: number) => api.post(`/departments/${id}/status`, { status: 'INACTIVE' }), { refresh: ['/org', '/departments'], success: t('Đã ngừng sử dụng phòng ban.') });
  const removing = useRemoveDialog<DepartmentNode>({ noun: t('phòng ban'), name: (d) => d.name, path: (d) => `/departments/${d.id}`, refresh: ['/org', '/departments'] });
  const actions: TreeActions = { onEdit: setEditing, onAdd: (n) => setEditing({ parentId: n.id }), onStop: (n) => deactivate.mutate(n.id), onRemove: removing.ask };
  const fields: Field[] = [
    ...(editing?.id ? [] : [{ name: 'code', label: t('Mã phòng ban'), required: true, help: t('2 đến 10 ký tự chữ hoặc số, không sửa sau khi tạo') }]),
    { name: 'name', label: t('Tên phòng ban'), required: true },
    { name: 'parentId', label: t('Phòng ban cha'), type: 'select', options: departments.filter((d) => Number(d.value) !== editing?.id) },
    ...(editing?.id ? [{ name: 'headEmployeeId', label: t('Trưởng phòng'), type: 'select' as const, options: people }] : []),
    { name: 'description', label: t('Mô tả'), type: 'textarea' },
  ];
  return (
    <>
      <PageHeader title={t('Phòng ban@@menu')} actions={canEdit ? <Button onClick={() => setEditing({})}><Plus />{t('Thêm phòng ban')}</Button> : null} />
      <Panel>
      <DataBlock query={query}>
        {(tree) =>
          tree.length ? (
            <ul>
              {tree.map((node) => (
                <TreeNode key={node.id} node={node} depth={0} canEdit={canEdit} actions={actions} />
              ))}
            </ul>
          ) : (
            <EmptyBlock>{t('Chưa có phòng ban. Hãy tạo phòng ban đầu tiên.')}</EmptyBlock>
          )
        }
      </DataBlock>
      </Panel>
      <FormDialog open={Boolean(editing)} onOpenChange={close} title={editing?.id ? t('Sửa phòng ban') : t('Thêm phòng ban')} fields={fields} initial={editing as FormValues} busy={save.isPending} onSubmit={(v) => save.mutate(v)} />
      {removing.dialog}
    </>
  );
}

export function PositionsPage() {
  const { can } = useAuth();
  const [editing, setEditing] = useState<Partial<PositionRow> | null>(null);
  const query = useFetch<PositionRow[]>('/positions');
  const close = () => setEditing(null);
  const save = useAction((values: FormValues) => (editing?.id ? api.put(`/positions/${editing.id}`, values) : api.post('/positions', values)), { refresh: '/positions', success: t('Đã lưu chức danh.'), onDone: close });
  const toggle = useAction((row: PositionRow) => api.post(`/positions/${row.id}/status`, { status: row.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE' }), { refresh: '/positions' });
  const removing = useRemoveDialog<PositionRow>({ noun: t('chức danh'), name: (p) => p.name, path: (p) => `/positions/${p.id}`, refresh: '/positions' });
  return (
    <>
    <PageHeader title={t('Chức danh@@menu')} actions={can('core.position', 'create') ? <Button onClick={() => setEditing({})}><Plus />{t('Thêm chức danh')}</Button> : null} />
    <Panel>
      <DataBlock query={query}>
        {(rows) => (
          <DataTable
            rows={rows}
            rowKey={(r) => r.id}
            columns={[
              { header: t('Chức danh'), cell: (r) => r.name, primary: true },
              { header: t('Số nhân viên'), cell: (r) => r.employeeCount, align: 'right' },
              { header: t('Mô tả'), wrap: true, cell: (r) => r.description ?? <Dash /> },
              { header: t('Trạng thái'), cell: (r) => <StatusBadge code={r.status} label={r.status === 'ACTIVE' ? t('Hoạt động') : undefined} /> },
            ]}
            actions={can('core.position', 'update') ? (r) => (
              <RowActions
                label={r.name}
                items={[
                  { label: t('Sửa'), onSelect: () => setEditing(r) },
                  { label: r.status === 'ACTIVE' ? t('Ngừng sử dụng') : t('Dùng lại'), onSelect: () => toggle.mutate(r) },
                  { label: t('Xóa'), danger: true, onSelect: () => removing.ask(r) },
                ]}
              />
            ) : undefined}
          />
        )}
      </DataBlock>
      <FormDialog open={Boolean(editing)} onOpenChange={close} title={editing?.id ? t('Sửa chức danh') : t('Thêm chức danh')} fields={[{ name: 'name', label: t('Tên chức danh'), required: true }, { name: 'description', label: t('Mô tả'), type: 'textarea' }]} initial={editing as FormValues} busy={save.isPending} onSubmit={(v) => save.mutate(v)} />
    </Panel>
    {removing.dialog}
    </>
  );
}

export function CompanyPage() {
  const { can } = useAuth();
  const [editing, setEditing] = useState(false);
  const query = useFetch<FormValues>('/org/company');
  const save = useAction((values: FormValues) => api.put('/org/company', values), { refresh: ['/org', '/auth'], success: t('Đã lưu thông tin công ty.'), onDone: () => setEditing(false) });
  const logo = useAction((file: File) => api.post('/org/company/logo', toFormData({ file })), { refresh: ['/org', 'me'], success: t('Đã cập nhật logo.') });
  const fields: Field[] = [
    { name: 'name', label: t('Tên công ty'), required: true, full: true },
    { name: 'taxCode', label: t('Mã số thuế') },
    { name: 'phone', label: t('Điện thoại') },
    { name: 'email', label: 'Email', type: 'email' },
    { name: 'address', label: t('Địa chỉ'), full: true },
  ];
  return (
    <>
    <PageHeader title={t('Công ty')} actions={can('core.org', 'update') ? <Button variant="outline" onClick={() => setEditing(true)}>{t('Sửa thông tin')}</Button> : null} />
    <Panel>
      <DataBlock query={query}>
        {(company) => (
          <>
            <dl className="grid gap-3 sm:grid-cols-2">
              {fields.map((f) => (
                <div key={f.name}>
                  <dt className="text-muted-foreground text-xs">{f.label}</dt>
                  <dd>{String(company[f.name] ?? '') || <Dash />}</dd>
                </div>
              ))}
            </dl>
            {can('core.org', 'update') ? (
              <label className="text-primary mt-3 inline-block cursor-pointer text-xs font-medium hover:underline">
                {t('Đổi logo công ty')}
                <input type="file" accept="image/jpeg,image/png,image/svg+xml" className="sr-only" onChange={(event) => event.target.files?.[0] && logo.mutate(event.target.files[0])} />
              </label>
            ) : null}
            <FormDialog open={editing} onOpenChange={setEditing} title={t('Sửa thông tin công ty')} wide fields={fields} initial={company} busy={save.isPending} onSubmit={(v) => save.mutate(v)} />
          </>
        )}
      </DataBlock>
    </Panel>
    </>
  );
}
