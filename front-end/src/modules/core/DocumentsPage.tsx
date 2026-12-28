import { FilePlus2, FileText, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { t } from '@i18n';
import { ConfirmDialog, FilterSelect, FormDialog, toFormData, type Field, type FormValues } from '@/components/data/form';
import { DataBlock, Dash, EmptyBlock, KeyValues, LoadingRows, PageHeader, Panel, StatusBadge } from '@/components/data/page';
import { DataTable } from '@/components/data/table';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { api, fileUrl } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { useAction, useFetch } from '@/lib/hooks';
import { AGT_DOCUMENT_STATUSES } from '@/lib/labels';

interface Version {
  id: number;
  version: number;
  effectiveDate: string;
  note: string | null;
  uploadedBy: string;
  createdAt: string;
  state: 'CURRENT' | 'UPCOMING' | 'EXPIRED';
  file: { id: number; name: string; size: number } | null;
}

interface CompanyDocument {
  id: number;
  title: string;
  category: string;
  number: string | null;
  description: string | null;
  status: 'ACTIVE' | 'INACTIVE';
  current: Version | null;
  upcoming: Version | null;
  versionCount: number;
}

const STATES = { CURRENT: { label: t('Đang hiệu lực'), tone: 'good' }, UPCOMING: { label: t('Sắp hiệu lực'), tone: 'info' }, EXPIRED: { label: t('Hết hiệu lực'), tone: 'none' } } as const;
const ACCEPT = '.pdf,.docx';
const FILE_HELP = t('PDF hoặc Word (.docx), tối đa 20 MB');

function OpenFile({ version, label = t('Mở') }: { version: Version | null; label?: string }) {
  if (!version?.file) return null;
  return (
    <Button size="sm" variant="ghost" asChild>
      <a href={fileUrl(version.file.id)} target="_blank" rel="noreferrer"><FileText />{label}</a>
    </Button>
  );
}

function DocumentDetail({ id, onClose }: { id: number; onClose: () => void }) {
  const query = useFetch<CompanyDocument & { versions: Version[] }>(`/documents/${id}`);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{query.data?.title ?? t('Văn bản')}</DialogTitle>
          <DialogDescription>{query.data ? `${t(query.data.category)}${query.data.number ? t(', số {number}', { number: query.data.number }) : ''}` : null}</DialogDescription>
        </DialogHeader>
        {query.isLoading ? <LoadingRows rows={3} /> : null}
        {query.error ? <p className="text-destructive">{query.error.message}</p> : null}
        {query.data ? (
          <div className="space-y-4">
            {query.data.description ? <p className="whitespace-pre-line">{query.data.description}</p> : null}
            <KeyValues items={[{ label: t('Phiên bản hiện hành'), value: query.data.current ? t('Phiên bản {version}, hiệu lực từ {effectiveDate}', { version: query.data.current.version, effectiveDate: fmtDate(query.data.current.effectiveDate) }) : t('Chưa có phiên bản đang hiệu lực') }]} />
            <DataTable
              rows={query.data.versions}
              rowKey={(v) => v.id}
              columns={[
                { header: t('Phiên bản'), primary: true, cell: (v) => t('Phiên bản {version}', { version: v.version }) },
                { header: t('Hiệu lực từ'), cell: (v) => <span className="num">{fmtDate(v.effectiveDate)}</span> },
                { header: t('Trạng thái'), cell: (v) => <StatusBadge tone={STATES[v.state].tone} label={STATES[v.state].label} /> },
                { header: t('Nội dung sửa đổi'), wrap: true, cell: (v) => v.note ?? <Dash /> },
                { header: t('Người đăng'), hideOnMobile: true, cell: (v) => <span className="text-xs">{v.uploadedBy}<span className="text-muted-foreground num block">{fmtDateTime(v.createdAt)}</span></span> },
              ]}
              actions={(v) => <OpenFile version={v} />}
            />
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

type Dialog = { kind: 'create' } | { kind: 'edit' | 'version' | 'remove'; doc: CompanyDocument } | null;

function AssistantBadge({ status, error }: { status: string; error: string | null }) {
  const known = AGT_DOCUMENT_STATUSES[status];
  return <span title={error ?? undefined}><StatusBadge tone={known?.tone} label={known?.label ?? status} /></span>;
}

// Nội quy, quy chế, quy định... của công ty. Mọi người xem văn bản đang áp dụng; HR đăng và cập nhật bằng phiên bản mới.
export function DocumentsPage() {
  const { can } = useAuth();
  const manage = can('core.document', 'create');
  const [params, setParams] = useSearchParams();
  const opened = Number(params.get('van-ban')) || null;
  const [category, setCategory] = useState('');
  const [q, setQ] = useState('');
  const [dialog, setDialog] = useState<Dialog>(null);
  const query = useFetch<CompanyDocument[]>('/documents', { category, q });
  const all = useFetch<CompanyDocument[]>('/documents');
  const settings = useFetch<{ key: string; value: string[] }[]>(manage ? '/settings/document' : null);
  // AGT-03: HR biết bản đang áp dụng đã được trợ lý AI đọc chưa, để câu trả lời về nội quy đúng bản mới.
  const assistant = useFetch<{ documentId: number; status: string; error: string | null }[]>(manage ? '/agt/documents' : null);
  const readByAssistant = new Map((assistant.data ?? []).map((r) => [r.documentId, r]));
  const categories = settings.data?.find((s) => s.key === 'document.categories')?.value ?? [...new Set((all.data ?? []).map((d) => d.category))];
  const categoryOptions = categories.map((value) => ({ value, label: t(value) }));
  const close = () => setDialog(null);
  const open = (id: number | null) => setParams(id ? { 'van-ban': String(id) } : {}, { replace: true });
  const refresh = ['/documents', '/announcements'];

  const current = dialog && dialog.kind !== 'create' ? dialog.doc : null;
  const create = useAction((v: FormValues) => api.post('/documents', toFormData(v)), { refresh, success: t('Đã đăng văn bản và báo trên Bảng tin.'), onDone: close });
  const addVersion = useAction((v: FormValues) => api.post(`/documents/${current?.id}/versions`, toFormData(v)), { refresh, success: t('Đã thêm phiên bản và báo trên Bảng tin.'), onDone: close });
  const update = useAction((v: FormValues) => api.put(`/documents/${current?.id}`, v), { refresh, success: t('Đã sửa thông tin văn bản.'), onDone: close });
  const setStatus = useAction(({ id, status }: { id: number; status: string }) => api.post(`/documents/${id}/status`, { status }), { refresh, success: t('Đã cập nhật trạng thái văn bản.') });
  const remove = useAction(() => api.delete(`/documents/${current?.id}`), { refresh, success: t('Đã xóa văn bản.'), onDone: close });

  const infoFields: Field[] = useMemo(
    () => [
      { name: 'title', label: t('Tên văn bản'), required: true, full: true },
      { name: 'category', label: t('Loại văn bản'), type: 'select', required: true, options: categoryOptions },
      { name: 'number', label: t('Số hiệu'), placeholder: t('Ví dụ 01/2026/NQ') },
      { name: 'description', label: t('Mô tả ngắn'), type: 'textarea', full: true, rows: 3 },
    ],
    [categoryOptions],
  );
  const versionFields: Field[] = [
    { name: 'effectiveDate', label: t('Ngày hiệu lực'), type: 'date', required: true },
    { name: 'file', label: t('Tệp văn bản'), type: 'file', required: true, accept: ACCEPT, help: FILE_HELP },
    { name: 'note', label: t('Nội dung sửa đổi'), type: 'textarea', full: true, rows: 3 },
  ];

  return (
    <>
      <PageHeader
        title={t('Tài liệu công ty')}
        actions={manage ? <Button onClick={() => setDialog({ kind: 'create' })}><Plus />{t('Đăng văn bản')}</Button> : null}
      />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Input className="h-8 w-full sm:w-64" placeholder={t('Tìm theo tên, số hiệu')} aria-label={t('Tìm văn bản')} value={q} onChange={(e) => setQ(e.target.value)} />
        <FilterSelect value={category} onChange={setCategory} options={categoryOptions} placeholder={t('Mọi loại văn bản')} className="w-52" />
      </div>
      <Panel>
        <DataBlock query={query} rows={5}>
          {(rows) =>
            rows.length ? (
              <DataTable
                rows={rows}
                rowKey={(d) => d.id}
                groupBy={(d) => t(d.category)}
                onRowClick={(d) => open(d.id)}
                columns={[
                  {
                    header: t('Văn bản'),
                    primary: true,
                    wrap: true,
                    cell: (d) => (
                      <span className="block">
                        {d.title}
                        {d.number ? <span className="text-muted-foreground font-normal"> · {d.number}</span> : null}
                        {d.description ? <span className="text-muted-foreground line-clamp-1 block text-xs font-normal">{d.description}</span> : null}
                      </span>
                    ),
                  },
                  { header: t('Hiệu lực từ'), cell: (d) => (d.current ? <span className="num">{fmtDate(d.current.effectiveDate)}</span> : <Dash />) },
                  { header: t('Phiên bản'), hideOnMobile: true, cell: (d) => (d.current ? t('Bản {version}', { version: d.current.version }) : <Dash />) },
                  {
                    header: t('Trạng thái'),
                    wrap: true,
                    cell: (d) => (
                      <span className="inline-flex flex-wrap gap-1">
                        {d.status === 'INACTIVE' ? <StatusBadge tone="none" label={t('Ngừng áp dụng')} /> : null}
                        {!d.current && d.upcoming ? <StatusBadge tone="info" label={t('Hiệu lực từ {effectiveDate}', { effectiveDate: fmtDate(d.upcoming.effectiveDate) })} /> : null}
                        {d.current && d.upcoming ? <StatusBadge tone="info" label={t('Bản mới từ {effectiveDate}', { effectiveDate: fmtDate(d.upcoming.effectiveDate) })} /> : null}
                        {d.status === 'ACTIVE' && d.current && !d.upcoming ? <StatusBadge tone="good" label={t('Đang hiệu lực')} /> : null}
                        {readByAssistant.has(d.id) ? <AssistantBadge {...readByAssistant.get(d.id)!} /> : null}
                      </span>
                    ),
                  },
                ]}
                actions={(d) => (
                  <span className="flex flex-wrap gap-1 lg:flex-nowrap" onClick={(e) => e.stopPropagation()}>
                    <OpenFile version={d.current ?? d.upcoming} />
                    {manage ? (
                      <>
                        {d.status === 'ACTIVE' ? <Button size="sm" variant="ghost" onClick={() => setDialog({ kind: 'version', doc: d })}><FilePlus2 />{t('Phiên bản mới')}</Button> : null}
                        <Button size="sm" variant="ghost" onClick={() => setDialog({ kind: 'edit', doc: d })}>{t('Sửa')}</Button>
                        <Button size="sm" variant="ghost" onClick={() => setStatus.mutate({ id: d.id, status: d.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE' })}>{d.status === 'ACTIVE' ? t('Ngừng áp dụng') : t('Áp dụng lại')}</Button>
                        <Button size="sm" variant="ghost" className="text-destructive" onClick={() => setDialog({ kind: 'remove', doc: d })}>{t('Xóa')}</Button>
                      </>
                    ) : null}
                  </span>
                )}
              />
            ) : (
              <EmptyBlock>{q || category ? t('Không có văn bản phù hợp.') : manage ? t('Chưa có văn bản.') : t('Công ty chưa đăng văn bản nào.')}</EmptyBlock>
            )
          }
        </DataBlock>
      </Panel>

      {opened ? <DocumentDetail id={opened} onClose={() => open(null)} /> : null}
      <FormDialog
        open={dialog?.kind === 'create'}
        onOpenChange={close}
        title={t('Đăng văn bản')}
        description={t('Văn bản được đăng kèm một tin trên Bảng tin cho cả công ty.')}
        wide
        busy={create.isPending}
        initial={{ category: categories[0] }}
        fields={[...infoFields, ...versionFields.filter((f) => f.name !== 'note')]}
        onSubmit={(v) => create.mutate(v)}
      />
      <FormDialog
        open={dialog?.kind === 'version'}
        onOpenChange={close}
        title={t('Phiên bản mới: {title}', { title: current?.title ?? '' })}
        description={t('Bản hiện hành tự chuyển Hết hiệu lực khi tới ngày hiệu lực của bản mới. Tin cập nhật được đăng trên Bảng tin.')}
        busy={addVersion.isPending}
        fields={versionFields}
        onSubmit={(v) => addVersion.mutate(v)}
      />
      <FormDialog
        open={dialog?.kind === 'edit'}
        onOpenChange={close}
        title={t('Sửa thông tin văn bản')}
        description={t('Chỉ sửa tên, loại, số hiệu, mô tả; không đăng tin. Đổi nội dung văn bản thì thêm phiên bản mới.')}
        wide
        busy={update.isPending}
        initial={current ? { title: current.title, category: current.category, number: current.number, description: current.description } : undefined}
        fields={infoFields}
        onSubmit={(v) => update.mutate(v)}
      />
      <ConfirmDialog
        open={dialog?.kind === 'remove'}
        onOpenChange={close}
        title={t('Xóa văn bản')}
        description={t('Xóa "{title}" cùng mọi phiên bản và tệp? Nếu văn bản chỉ không còn áp dụng, hãy chọn Ngừng áp dụng để giữ lịch sử.', { title: current?.title ?? '' })}
        confirmLabel={t('Xóa')}
        busy={remove.isPending}
        onConfirm={() => remove.mutate()}
      />
    </>
  );
}
