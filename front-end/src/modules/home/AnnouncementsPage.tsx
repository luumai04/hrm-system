import { Plus } from 'lucide-react';
import { useState } from 'react';
import { t } from '@i18n';
import { ConfirmDialog, FormDialog, toFormData, type FormValues } from '@/components/data/form';
import { DataBlock, EmptyBlock, PageHeader, Panel, StatusBadge } from '@/components/data/page';
import { DataTable, RowActions } from '@/components/data/table';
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
          <DialogTitle>{t('Ai đã đọc: {title}', { title: item.title })}</DialogTitle>
          <DialogDescription>{t('Người chưa có tài khoản không đọc được trên hệ thống, cần báo trực tiếp.')}</DialogDescription>
        </DialogHeader>
        <DataBlock query={query} rows={4}>
          {(rows) => (
            <DataTable
              rows={[...rows].sort((a, b) => Number(Boolean(a.readAt)) - Number(Boolean(b.readAt)))}
              rowKey={(r) => r.employeeId}
              columns={[
                { header: t('Nhân viên'), primary: true, cell: (r) => <span>{r.fullName} <span className="text-muted-foreground text-xs">{r.departmentName}</span></span> },
                { header: t('Đã đọc'), cell: (r) => (r.readAt ? <span className="num text-xs">{fmtDateTime(r.readAt)}</span> : <StatusBadge label={r.hasAccount ? t('Chưa đọc') : t('Chưa có tài khoản')} tone={r.hasAccount ? 'warn' : 'none'} />) },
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
      // Gửi multipart để kèm file (chủ dự án chốt 18/11/2026: ảnh, PDF, Word, Excel, tối đa 5 file, mỗi file 10 MB).
      const body = toFormData({ ...v, pinned: Boolean(v.pinned) });
      return current ? api.put(`/announcements/${current.id}`, body) : api.post('/announcements', body);
    },
    { refresh: '/announcements', success: current ? t('Đã sửa tin.') : t('Đã đăng tin và báo cho người nhận.'), onDone: () => setEditing(null) },
  );
  const remove = useAction(() => api.delete(`/announcements/${removing?.id}`), { refresh: '/announcements', success: t('Đã gỡ tin.'), onDone: () => setRemoving(null) });

  return (
    <>
      <PageHeader title={t('Bảng tin')} actions={manage ? <Button onClick={() => setEditing('new')}><Plus />{t('Đăng tin')}</Button> : null} />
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
                          <Button size="sm" variant="ghost" className="text-muted-foreground max-sm:px-2" aria-label={`${t('Đã đọc')} ${a.readCount ?? 0}/${a.recipientCount ?? 0}`} onClick={() => setReaders(a)}>
                            <span className="max-sm:hidden">{t('Đã đọc')}</span> <span className="num">{a.readCount ?? 0}/{a.recipientCount ?? 0}</span>
                          </Button>
                          <RowActions label={a.title} items={[{ label: t('Sửa'), onSelect: () => setEditing(a) }, { label: t('Gỡ'), danger: true, onSelect: () => setRemoving(a) }]} />
                        </>
                      ) : undefined
                    }
                  />
                ))}
              </ul>
            ) : (
              <EmptyBlock>{t('Chưa có thông báo nào.')}</EmptyBlock>
            )
          }
        </DataBlock>
      </Panel>
      <FormDialog
        open={Boolean(editing)}
        onOpenChange={(open) => !open && setEditing(null)}
        title={current ? t('Sửa tin') : t('Đăng tin')}
        wide
        busy={save.isPending}
        initial={current ? { title: current.title, body: current.body, pinned: current.pinned, visibleUntil: current.visibleUntil, departmentIds: current.departmentIds.map(String), removeFileIds: [] } : { pinned: false, departmentIds: [] }}
        fields={[
          { name: 'title', label: t('Tiêu đề'), required: true, full: true },
          { name: 'body', label: t('Nội dung'), type: 'textarea', required: true, full: true, rows: 8, help: t('Dán đường dẫn (bắt đầu bằng https://) vào nội dung, người đọc bấm được') },
          { name: 'files', label: current?.files.length ? t('Thêm tệp') : t('Tệp đính kèm'), type: 'files', accept: '.jpg,.jpeg,.png,.pdf,.doc,.docx,.xls,.xlsx', full: true, help: t('Ảnh JPG, PNG hoặc PDF, Word, Excel; mỗi tin tối đa 5 tệp, mỗi tệp 10 MB') },
          ...(current?.files.length ? [{ name: 'removeFileIds', label: t('Bỏ tệp đã đính kèm'), type: 'multi' as const, full: true, options: current.files.map((f) => ({ value: String(f.id), label: f.name })) }] : []),
          { name: 'departmentIds', label: t('Phòng ban nhận'), type: 'multi', options: departments, help: t('Không chọn là gửi cả công ty; chọn phòng ban thì gồm cả phòng con'), full: true },
          { name: 'visibleUntil', label: t('Hiện đến ngày'), type: 'date', help: t('Sau ngày này tin rời Tổng quan, xuống cuối Bảng tin. Bỏ trống là luôn hiện') },
          { name: 'pinned', label: t('Ghim lên đầu'), type: 'bool' },
        ]}
        onSubmit={(v) => save.mutate(v)}
      />
      <ConfirmDialog open={Boolean(removing)} onOpenChange={(open) => !open && setRemoving(null)} title={t('Gỡ tin')} description={t('Gỡ "{title}"? Người nhận sẽ không còn thấy tin này.', { title: removing?.title ?? '' })} confirmLabel={t('Gỡ tin')} danger busy={remove.isPending} onConfirm={() => remove.mutate()} />
      {readers ? <Readers item={readers} onClose={() => setReaders(null)} /> : null}
    </>
  );
}
