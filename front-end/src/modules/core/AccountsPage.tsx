import { useState } from 'react';
import { ConfirmDialog, FormDialog } from '@/components/data/form';
import { DataBlock, Dash, PageHeader, Panel, StatusBadge } from '@/components/data/page';
import { DataTable, Pager } from '@/components/data/table';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fmtDateTime } from '@/lib/format';
import { useAction, useFetch } from '@/lib/hooks';

interface AccountRow {
  id: number;
  email: string;
  status: string;
  employeeCode: string | null;
  fullName: string | null;
  roleNames: string | null;
  roleIds: number[];
  lastLoginAt: string | null;
}

export function AccountsPage() {
  const { can, me } = useAuth();
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<AccountRow | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const query = useFetch<{ rows: AccountRow[]; total: number }>('/accounts', { q, page });
  const { data: roles } = useFetch<{ id: number; name: string }[]>('/roles');
  const refresh = '/accounts';
  const setLock = useAction(({ id, lock }: { id: number; lock: boolean }) => api.post(`/accounts/${id}/${lock ? 'lock' : 'unlock'}`), { refresh, success: 'Đã cập nhật tài khoản.' });
  const reset = useAction((id: number) => api.post<{ resetLink?: string }>(`/accounts/${id}/reset-password`), {
    refresh,
    success: 'Đã tạo đường dẫn đặt lại mật khẩu.',
    onDone: (result: { resetLink?: string }) => setLink(result.resetLink ?? null),
  });
  const saveRoles = useAction(({ id, roleIds }: { id: number; roleIds: number[] }) => api.put(`/accounts/${id}/roles`, { roleIds }), { refresh, success: 'Đã gán vai trò.', onDone: () => setEditing(null) });

  return (
    <>
      <PageHeader title="Tài khoản" note={query.data ? `${query.data.total} tài khoản` : undefined} />
      <Input className="mb-3 h-8 sm:w-72" placeholder="Tìm theo email, họ tên" aria-label="Tìm tài khoản" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
      <Panel>
        <DataBlock query={query}>
          {(data) => (
            <>
              <DataTable
                rows={data.rows}
                rowKey={(r) => r.id}
                columns={[
                  { header: 'Email', cell: (r) => r.email, primary: true },
                  { header: 'Nhân viên', cell: (r) => r.fullName ?? <Dash /> },
                  { header: 'Vai trò', cell: (r) => r.roleNames ?? <Dash /> },
                  { header: 'Đăng nhập gần nhất', cell: (r) => (r.lastLoginAt ? <span className="num">{fmtDateTime(r.lastLoginAt)}</span> : <Dash />) },
                  { header: 'Trạng thái', cell: (r) => <StatusBadge code={r.status} label={r.status === 'ACTIVE' ? 'Hoạt động' : undefined} /> },
                ]}
                actions={(r) => (
                  <>
                    {can('core.role', 'update') && r.id !== me?.id ? <Button size="sm" variant="ghost" onClick={() => setEditing(r)}>Vai trò</Button> : null}
                    <Button size="sm" variant="ghost" onClick={() => reset.mutate(r.id)}>Đặt lại mật khẩu</Button>
                    {r.id !== me?.id ? <Button size="sm" variant="ghost" onClick={() => setLock.mutate({ id: r.id, lock: r.status !== 'LOCKED' })}>{r.status === 'LOCKED' ? 'Mở khóa' : 'Khóa'}</Button> : null}
                  </>
                )}
              />
              <Pager page={page} size={20} total={data.total} onPage={setPage} />
            </>
          )}
        </DataBlock>
      </Panel>
      <FormDialog
        open={Boolean(editing)}
        onOpenChange={() => setEditing(null)}
        title={`Vai trò của ${editing?.email ?? ''}`}
        description="Lưu xong tài khoản phải đăng nhập lại."
        fields={[{ name: 'roleIds', label: 'Vai trò', type: 'multi', required: true, options: (roles ?? []).map((r) => ({ value: String(r.id), label: r.name })) }]}
        initial={{ roleIds: editing?.roleIds.map(String) ?? [] }}
        busy={saveRoles.isPending}
        onSubmit={(v) => editing && saveRoles.mutate({ id: editing.id, roleIds: (v.roleIds as string[]).map(Number) })}
      />
      <ConfirmDialog open={Boolean(link)} onOpenChange={() => setLink(null)} title="Đường dẫn đặt lại mật khẩu" description={<p className="code break-all">{link}</p>} confirmLabel="Đã ghi lại" onConfirm={() => setLink(null)} />
    </>
  );
}
