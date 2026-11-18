import { Plus } from 'lucide-react';
import { useState } from 'react';
import { ConfirmDialog, FormDialog, type FormValues } from '@/components/data/form';
import { DataBlock, EmptyBlock, PageHeader, Panel, StatusBadge } from '@/components/data/page';
import { DataTable } from '@/components/data/table';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fmtDateTime } from '@/lib/format';
import { useAction, useFetch, useOptions } from '@/lib/hooks';
import { AnnouncementItem, type Announcement } from './blocks';

interface Reader {
  employeeId: number;
  fullName: string;
  departmentName: string;
  hasAccount: boolean;
  readAt: string | null;
}

function Readers({ item, onClose }: { item: Announcement; onClose: () => void }) {
  const query = useFetch<Reader[]>(`/announcements/${item.id}/readers`);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Ai đã đọc: {item.title}</DialogTitle>
          <DialogDescription>Người chưa có tài khoản không đọc được trên hệ thống, cần báo trực tiếp.</DialogDescription>
        </DialogHeader>
        <DataBlock query={query} rows={4}>
          {(rows) => (
            <DataTable
              rows={[...rows].sort((a, b) => Number(Boolean(a.readAt)) - Number(Boolean(b.readAt)))}
              rowKey={(r) => r.employeeId}
              columns={[
                { header: 'Nhân viên', primary: true, cell: (r) => <span>{r.fullName} <span className="text-muted-foreground text-xs">{r.departmentName}</span></span> },
                { header: 'Đã đọc', cell: (r) => (r.readAt ? <span className="num text-xs">{fmtDateTime(r.readAt)}</span> : <StatusBadge label={r.hasAccount ? 'Chưa đọc' : 'Chưa có tài khoản'} tone={r.hasAccount ? 'warn' : 'none'} />) },
              ]}
            />
          )}
        </DataBlock>
      </DialogContent>
    </Dialog>
  );
}

// HOME-01: mọi người đọc tin gửi tới mình; HR đăng, sửa, gỡ, ghim, chọn phòng ban nhận, xem ai chưa đọc.
export function AnnouncementsPage() {
  const { can } = useAuth();
  const manage = can('core.announcement', 'create');
  const [editing, setEditing] = useState<Announcement | 'new' | null>(null);
  const [removing, setRemoving] = useState<Announcement | null>(null);
  const [readers, setReaders] = useState<Announcement | null>(null);
  const query = useFetch<Announcement[]>('/announcements');
  const departments = useOptions('/departments', { status: 'ACTIVE' });
  const current = editing && editing !== 'new' ? editing : null;
  const save = useAction(
    (v: FormValues) => {
      const body = { ...v, pinned: Boolean(v.pinned), departmentIds: ((v.departmentIds as string[] | undefined) ?? []).map(Number) };
      return current ? api.put(`/announcements/${current.id}`, body) : api.post('/announcements', body);
    },
    { refresh: '/announcements', success: current ? 'Đã sửa tin.' : 'Đã đăng tin và báo cho người nhận.', onDone: () => setEditing(null) },
  );
  const remove = useAction(() => api.delete(`/announcements/${removing?.id}`), { refresh: '/announcements', success: 'Đã gỡ tin.', onDone: () => setRemoving(null) });

  return (
    <>
      <PageHeader title="Bảng tin" note="Thông báo của công ty. Bấm vào tin để đọc." actions={manage ? <Button onClick={() => setEditing('new')}><Plus />Đăng tin</Button> : null} />
      <Panel>
        <DataBlock query={query} rows={5}>
          {(rows) =>
            rows.length ? (
              <ul className="divide-rule divide-y">
                {rows.map((a) => (
                  <AnnouncementItem
                    key={a.id}
                    item={a}
                    actions={
                      manage ? (
                        <>
                          <Button size="sm" variant="ghost" onClick={() => setReaders(a)}>
                            Đã đọc {a.readCount ?? 0}/{a.recipientCount ?? 0}
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => setEditing(a)}>Sửa</Button>
                          <Button size="sm" variant="ghost" className="text-destructive" onClick={() => setRemoving(a)}>Gỡ</Button>
                        </>
                      ) : undefined
                    }
                  />
                ))}
              </ul>
            ) : (
              <EmptyBlock>Chưa có thông báo nào.</EmptyBlock>
            )
          }
        </DataBlock>
      </Panel>
      <FormDialog
        open={Boolean(editing)}
        onOpenChange={(open) => !open && setEditing(null)}
        title={current ? 'Sửa tin' : 'Đăng tin'}
        wide
        busy={save.isPending}
        initial={current ? { ...current, departmentIds: current.departmentIds.map(String) } : { pinned: false, departmentIds: [] }}
        fields={[
          { name: 'title', label: 'Tiêu đề', required: true, full: true },
          { name: 'body', label: 'Nội dung', type: 'textarea', required: true, full: true, rows: 8 },
          { name: 'departmentIds', label: 'Phòng ban nhận', type: 'multi', options: departments, help: 'Không chọn là gửi cả công ty; chọn phòng ban thì gồm cả phòng con', full: true },
          { name: 'visibleUntil', label: 'Hiện đến ngày', type: 'date', help: 'Bỏ trống là hiện cho tới khi gỡ' },
          { name: 'pinned', label: 'Ghim lên đầu', type: 'bool' },
        ]}
        onSubmit={(v) => save.mutate(v)}
      />
      <ConfirmDialog open={Boolean(removing)} onOpenChange={(open) => !open && setRemoving(null)} title="Gỡ tin" description={`Gỡ "${removing?.title ?? ''}"? Người nhận sẽ không còn thấy tin này.`} confirmLabel="Gỡ tin" busy={remove.isPending} onConfirm={() => remove.mutate()} />
      {readers ? <Readers item={readers} onClose={() => setReaders(null)} /> : null}
    </>
  );
}
