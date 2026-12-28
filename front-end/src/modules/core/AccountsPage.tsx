import { useState } from 'react';
import { t } from '@i18n';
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
  const setLock = useAction(({ id, lock }: { id: number; lock: boolean }) => api.post(`/accounts/${id}/${lock ? 'lock' : 'unlock'}`), { refresh, success: t('Đã cập nhật tài khoản.') });
  const reset = useAction((id: number) => api.post<{ resetLink?: string }>(`/accounts/${id}/reset-password`), {
    refresh,
    success: t('Đã tạo đường dẫn đặt lại mật khẩu.'),
    onDone: (result: { resetLink?: string }) => setLink(result.resetLink ?? null),
  });
  const saveRoles = useAction(({ id, roleIds }: { id: number; roleIds: number[] }) => api.put(`/accounts/${id}/roles`, { roleIds }), { refresh, success: t('Đã gán vai trò.'), onDone: () => setEditing(null) });

  return (
    <>
      <PageHeader title={t('Tài khoản@@menu')} note={query.data ? t('{total} tài khoản', { total: query.data.total }) : undefined} />
      <Input className="mb-3 h-8 sm:w-72" placeholder={t('Tìm theo email, họ tên')} aria-label={t('Tìm tài khoản')} value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
      <Panel>
        <DataBlock query={query}>
          {(data) => (
            <>
              <DataTable
                rows={data.rows}
                rowKey={(r) => r.id}
                columns={[
                  { header: 'Email', cell: (r) => r.email, primary: true },
                  { header: t('Nhân viên'), cell: (r) => r.fullName ?? <Dash /> },
                  { header: t('Vai trò'), cell: (r) => r.roleNames?.split(', ').map((name) => t(name)).join(', ') ?? <Dash /> },
                  { header: t('Đăng nhập gần nhất'), cell: (r) => (r.lastLoginAt ? <span className="num">{fmtDateTime(r.lastLoginAt)}</span> : <Dash />) },
                  { header: t('Trạng thái'), cell: (r) => <StatusBadge code={r.status} label={r.status === 'ACTIVE' ? t('Hoạt động') : undefined} /> },
                ]}
                actions={(r) => (
                  <>
                    {can('core.role', 'update') && r.id !== me?.id ? <Button size="sm" variant="ghost" onClick={() => setEditing(r)}>{t('Vai trò')}</Button> : null}
                    <Button size="sm" variant="ghost" onClick={() => reset.mutate(r.id)}>{t('Đặt lại mật khẩu')}</Button>
                    {r.id !== me?.id ? <Button size="sm" variant="ghost" onClick={() => setLock.mutate({ id: r.id, lock: r.status !== 'LOCKED' })}>{r.status === 'LOCKED' ? t('Mở khóa') : t('Khóa')}</Button> : null}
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
        title={t('Vai trò của {email}', { email: editing?.email ?? '' })}
        description={t('Lưu xong tài khoản phải đăng nhập lại.')}
        fields={[{ name: 'roleIds', label: t('Vai trò'), type: 'multi', required: true, options: (roles ?? []).map((r) => ({ value: String(r.id), label: t(r.name) })) }]}
        initial={{ roleIds: editing?.roleIds.map(String) ?? [] }}
        busy={saveRoles.isPending}
        onSubmit={(v) => editing && saveRoles.mutate({ id: editing.id, roleIds: (v.roleIds as string[]).map(Number) })}
      />
      <ConfirmDialog open={Boolean(link)} onOpenChange={() => setLink(null)} title={t('Đường dẫn đặt lại mật khẩu')} description={<p className="code break-all">{link}</p>} confirmLabel={t('Đã ghi lại')} onConfirm={() => setLink(null)} />
    </>
  );
}
