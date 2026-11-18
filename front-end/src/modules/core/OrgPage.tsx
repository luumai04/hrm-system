import { ChevronRight, Plus } from 'lucide-react';
import { useState } from 'react';
import { FormDialog, toFormData, type Field, type FormValues } from '@/components/data/form';
import { DataBlock, Dash, EmptyBlock, PageHeader, Panel, StatusBadge } from '@/components/data/page';
import { DataTable } from '@/components/data/table';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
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

function TreeNode({ node, depth, onEdit, onAdd, canEdit }: { node: DepartmentNode; depth: number; onEdit: (n: DepartmentNode) => void; onAdd: (n: DepartmentNode) => void; canEdit: boolean }) {
  return (
    <li>
      <div className="flex min-h-10 items-center gap-2 py-1" style={{ paddingLeft: depth * 20 }}>
        {node.children.length ? <ChevronRight className="text-muted-foreground size-4 rotate-90" /> : <span className="size-4" />}
        <span className="min-w-0 flex-1">
          <span className="font-medium">{node.name}</span> <span className="code text-muted-foreground">{node.code}</span>
          <span className="text-muted-foreground block text-xs">
            {node.headName ? `Trưởng phòng: ${node.headName}, ` : 'Chưa có Trưởng phòng, '}
            {node.employeeCount} người
          </span>
        </span>
        {canEdit ? (
          <span className="flex gap-1">
            <Button size="sm" variant="ghost" onClick={() => onAdd(node)}>Thêm phòng con</Button>
            <Button size="sm" variant="ghost" onClick={() => onEdit(node)}>Sửa</Button>
          </span>
        ) : null}
      </div>
      {node.children.length ? (
        <ul>
          {node.children.map((child) => (
            <TreeNode key={child.id} node={child} depth={depth + 1} onEdit={onEdit} onAdd={onAdd} canEdit={canEdit} />
          ))}
        </ul>
      ) : null}
    </li>
  );
}

function Departments() {
  const { can } = useAuth();
  const canEdit = can('core.department', 'update');
  const [editing, setEditing] = useState<Partial<DepartmentNode> | null>(null);
  const query = useFetch<DepartmentNode[]>('/org/tree');
  const departments = useOptions('/departments', { status: 'ACTIVE' });
  const people = useEmployeeOptions();
  const close = () => setEditing(null);
  const save = useAction((values: FormValues) => (editing?.id ? api.put(`/departments/${editing.id}`, values) : api.post('/departments', values)), { refresh: ['/org', '/departments'], success: 'Đã lưu phòng ban.', onDone: close });
  const deactivate = useAction((id: number) => api.post(`/departments/${id}/status`, { status: 'INACTIVE' }), { refresh: ['/org', '/departments'], success: 'Đã ngừng hoạt động.', onDone: close });
  const fields: Field[] = [
    ...(editing?.id ? [] : [{ name: 'code', label: 'Mã phòng ban', required: true, help: '2 đến 10 ký tự chữ hoặc số, không sửa sau khi tạo' }]),
    { name: 'name', label: 'Tên phòng ban', required: true },
    { name: 'parentId', label: 'Phòng ban cha', type: 'select', options: departments.filter((d) => Number(d.value) !== editing?.id) },
    ...(editing?.id ? [{ name: 'headEmployeeId', label: 'Trưởng phòng', type: 'select' as const, options: people }] : []),
    { name: 'description', label: 'Mô tả', type: 'textarea' },
  ];
  return (
    <Panel
      title="Cây tổ chức"
      actions={canEdit ? <Button size="sm" onClick={() => setEditing({})}><Plus />Thêm phòng ban</Button> : null}
    >
      <DataBlock query={query}>
        {(tree) =>
          tree.length ? (
            <ul>
              {tree.map((node) => (
                <TreeNode key={node.id} node={node} depth={0} canEdit={canEdit} onEdit={setEditing} onAdd={(n) => setEditing({ parentId: n.id })} />
              ))}
            </ul>
          ) : (
            <EmptyBlock>Chưa có phòng ban. Hãy tạo phòng ban đầu tiên.</EmptyBlock>
          )
        }
      </DataBlock>
      <FormDialog open={Boolean(editing)} onOpenChange={close} title={editing?.id ? 'Sửa phòng ban' : 'Thêm phòng ban'} fields={fields} initial={editing as FormValues} busy={save.isPending} onSubmit={(v) => save.mutate(v)}>
        {editing?.id ? (
          <Button type="button" variant="ghost" size="sm" className="text-destructive" onClick={() => editing.id && deactivate.mutate(editing.id)}>
            Ngừng hoạt động phòng ban này
          </Button>
        ) : null}
      </FormDialog>
    </Panel>
  );
}

function Positions() {
  const { can } = useAuth();
  const [editing, setEditing] = useState<Partial<PositionRow> | null>(null);
  const query = useFetch<PositionRow[]>('/positions');
  const close = () => setEditing(null);
  const save = useAction((values: FormValues) => (editing?.id ? api.put(`/positions/${editing.id}`, values) : api.post('/positions', values)), { refresh: '/positions', success: 'Đã lưu chức danh.', onDone: close });
  const toggle = useAction((row: PositionRow) => api.post(`/positions/${row.id}/status`, { status: row.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE' }), { refresh: '/positions' });
  return (
    <Panel title="Chức danh" actions={can('core.position', 'create') ? <Button size="sm" onClick={() => setEditing({})}><Plus />Thêm chức danh</Button> : null}>
      <DataBlock query={query}>
        {(rows) => (
          <DataTable
            rows={rows}
            rowKey={(r) => r.id}
            columns={[
              { header: 'Chức danh', cell: (r) => r.name, primary: true },
              { header: 'Số nhân viên', cell: (r) => r.employeeCount, align: 'right' },
              { header: 'Mô tả', wrap: true, cell: (r) => r.description ?? <Dash /> },
              { header: 'Trạng thái', cell: (r) => <StatusBadge code={r.status} label={r.status === 'ACTIVE' ? 'Hoạt động' : undefined} /> },
            ]}
            actions={can('core.position', 'update') ? (r) => (
              <>
                <Button size="sm" variant="ghost" onClick={() => setEditing(r)}>Sửa</Button>
                <Button size="sm" variant="ghost" onClick={() => toggle.mutate(r)}>{r.status === 'ACTIVE' ? 'Ngừng' : 'Kích hoạt'}</Button>
              </>
            ) : undefined}
          />
        )}
      </DataBlock>
      <FormDialog open={Boolean(editing)} onOpenChange={close} title={editing?.id ? 'Sửa chức danh' : 'Thêm chức danh'} fields={[{ name: 'name', label: 'Tên chức danh', required: true }, { name: 'description', label: 'Mô tả', type: 'textarea' }]} initial={editing as FormValues} busy={save.isPending} onSubmit={(v) => save.mutate(v)} />
    </Panel>
  );
}

function Company() {
  const { can } = useAuth();
  const [editing, setEditing] = useState(false);
  const query = useFetch<FormValues>('/org/company');
  const save = useAction((values: FormValues) => api.put('/org/company', values), { refresh: ['/org', '/auth'], success: 'Đã lưu thông tin công ty.', onDone: () => setEditing(false) });
  const logo = useAction((file: File) => api.post('/org/company/logo', toFormData({ file })), { refresh: ['/org', 'me'], success: 'Đã cập nhật logo.' });
  const fields: Field[] = [
    { name: 'name', label: 'Tên công ty', required: true, full: true },
    { name: 'taxCode', label: 'Mã số thuế' },
    { name: 'phone', label: 'Điện thoại' },
    { name: 'email', label: 'Email', type: 'email' },
    { name: 'address', label: 'Địa chỉ', full: true },
  ];
  return (
    <Panel title="Thông tin công ty" actions={can('core.org', 'update') ? <Button size="sm" variant="outline" onClick={() => setEditing(true)}>Sửa</Button> : null}>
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
                Đổi logo công ty
                <input type="file" accept="image/jpeg,image/png,image/svg+xml" className="sr-only" onChange={(event) => event.target.files?.[0] && logo.mutate(event.target.files[0])} />
              </label>
            ) : null}
            <FormDialog open={editing} onOpenChange={setEditing} title="Sửa thông tin công ty" wide fields={fields} initial={company} busy={save.isPending} onSubmit={(v) => save.mutate(v)} />
          </>
        )}
      </DataBlock>
    </Panel>
  );
}

export function OrgPage() {
  return (
    <>
      <PageHeader title="Tổ chức" />
      <Tabs defaultValue="departments">
        <TabsList>
          <TabsTrigger value="departments">Phòng ban</TabsTrigger>
          <TabsTrigger value="positions">Chức danh</TabsTrigger>
          <TabsTrigger value="company">Công ty</TabsTrigger>
        </TabsList>
        <TabsContent value="departments"><Departments /></TabsContent>
        <TabsContent value="positions"><Positions /></TabsContent>
        <TabsContent value="company"><Company /></TabsContent>
      </Tabs>
    </>
  );
}
