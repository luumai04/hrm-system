import { FilePlus2, FileText, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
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

const STATES = { CURRENT: { label: 'Đang hiệu lực', tone: 'good' }, UPCOMING: { label: 'Sắp hiệu lực', tone: 'info' }, EXPIRED: { label: 'Hết hiệu lực', tone: 'none' } } as const;
const ACCEPT = '.pdf,.docx';
const FILE_HELP = 'PDF hoặc Word (.docx), tối đa 20 MB';

function OpenFile({ version, label = 'Mở' }: { version: Version | null; label?: string }) {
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
          <DialogTitle>{query.data?.title ?? 'Văn bản'}</DialogTitle>
          <DialogDescription>{query.data ? `${query.data.category}${query.data.number ? `, số ${query.data.number}` : ''}` : null}</DialogDescription>
        </DialogHeader>
        {query.isLoading ? <LoadingRows rows={3} /> : null}
        {query.error ? <p className="text-destructive">{query.error.message}</p> : null}
        {query.data ? (
          <div className="space-y-4">
            {query.data.description ? <p className="whitespace-pre-line">{query.data.description}</p> : null}
            <KeyValues items={[{ label: 'Phiên bản hiện hành', value: query.data.current ? `Phiên bản ${query.data.current.version}, hiệu lực từ ${fmtDate(query.data.current.effectiveDate)}` : 'Chưa có phiên bản đang hiệu lực' }]} />
            <DataTable
              rows={query.data.versions}
              rowKey={(v) => v.id}
              columns={[
                { header: 'Phiên bản', primary: true, cell: (v) => `Phiên bản ${v.version}` },
                { header: 'Hiệu lực từ', cell: (v) => <span className="num">{fmtDate(v.effectiveDate)}</span> },
                { header: 'Trạng thái', cell: (v) => <StatusBadge tone={STATES[v.state].tone} label={STATES[v.state].label} /> },
                { header: 'Nội dung sửa đổi', wrap: true, cell: (v) => v.note ?? <Dash /> },
                { header: 'Người đăng', hideOnMobile: true, cell: (v) => <span className="text-xs">{v.uploadedBy}<span className="text-muted-foreground num block">{fmtDateTime(v.createdAt)}</span></span> },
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
  const categoryOptions = categories.map((value) => ({ value, label: value }));
  const close = () => setDialog(null);
  const open = (id: number | null) => setParams(id ? { 'van-ban': String(id) } : {}, { replace: true });
  const refresh = ['/documents', '/announcements'];

  const current = dialog && dialog.kind !== 'create' ? dialog.doc : null;
  const create = useAction((v: FormValues) => api.post('/documents', toFormData(v)), { refresh, success: 'Đã đăng văn bản và báo trên Bảng tin.', onDone: close });
  const addVersion = useAction((v: FormValues) => api.post(`/documents/${current?.id}/versions`, toFormData(v)), { refresh, success: 'Đã thêm phiên bản và báo trên Bảng tin.', onDone: close });
  const update = useAction((v: FormValues) => api.put(`/documents/${current?.id}`, v), { refresh, success: 'Đã sửa thông tin văn bản.', onDone: close });
  const setStatus = useAction(({ id, status }: { id: number; status: string }) => api.post(`/documents/${id}/status`, { status }), { refresh, success: 'Đã cập nhật trạng thái văn bản.' });
  const remove = useAction(() => api.delete(`/documents/${current?.id}`), { refresh, success: 'Đã xóa văn bản.', onDone: close });

  const infoFields: Field[] = useMemo(
    () => [
      { name: 'title', label: 'Tên văn bản', required: true, full: true },
      { name: 'category', label: 'Loại văn bản', type: 'select', required: true, options: categoryOptions },
      { name: 'number', label: 'Số hiệu', placeholder: 'Ví dụ 01/2026/NQ' },
      { name: 'description', label: 'Mô tả ngắn', type: 'textarea', full: true, rows: 3 },
    ],
    [categoryOptions],
  );
  const versionFields: Field[] = [
    { name: 'effectiveDate', label: 'Ngày hiệu lực', type: 'date', required: true },
    { name: 'file', label: 'File văn bản', type: 'file', required: true, accept: ACCEPT, help: FILE_HELP },
    { name: 'note', label: 'Nội dung sửa đổi', type: 'textarea', full: true, rows: 3 },
  ];

  return (
    <>
      <PageHeader
        title="Tài liệu công ty"
        note="Nội quy, quy chế, quy định và thông tin chung của công ty."
        actions={manage ? <Button onClick={() => setDialog({ kind: 'create' })}><Plus />Đăng văn bản</Button> : null}
      />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Input className="h-8 w-full sm:w-64" placeholder="Tìm theo tên, số hiệu" aria-label="Tìm văn bản" value={q} onChange={(e) => setQ(e.target.value)} />
        <FilterSelect value={category} onChange={setCategory} options={categoryOptions} placeholder="Mọi loại văn bản" className="w-52" />
      </div>
      <Panel>
        <DataBlock query={query} rows={5}>
          {(rows) =>
            rows.length ? (
              <DataTable
                rows={rows}
                rowKey={(d) => d.id}
                groupBy={(d) => d.category}
                onRowClick={(d) => open(d.id)}
                columns={[
                  {
                    header: 'Văn bản',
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
                  { header: 'Hiệu lực từ', cell: (d) => (d.current ? <span className="num">{fmtDate(d.current.effectiveDate)}</span> : <Dash />) },
                  { header: 'Phiên bản', hideOnMobile: true, cell: (d) => (d.current ? `Bản ${d.current.version}` : <Dash />) },
                  {
                    header: 'Trạng thái',
                    wrap: true,
                    cell: (d) => (
                      <span className="inline-flex flex-wrap gap-1">
                        {d.status === 'INACTIVE' ? <StatusBadge tone="none" label="Ngừng áp dụng" /> : null}
                        {!d.current && d.upcoming ? <StatusBadge tone="info" label={`Hiệu lực từ ${fmtDate(d.upcoming.effectiveDate)}`} /> : null}
                        {d.current && d.upcoming ? <StatusBadge tone="info" label={`Bản mới từ ${fmtDate(d.upcoming.effectiveDate)}`} /> : null}
                        {d.status === 'ACTIVE' && d.current && !d.upcoming ? <StatusBadge tone="good" label="Đang hiệu lực" /> : null}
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
                        {d.status === 'ACTIVE' ? <Button size="sm" variant="ghost" onClick={() => setDialog({ kind: 'version', doc: d })}><FilePlus2 />Phiên bản mới</Button> : null}
                        <Button size="sm" variant="ghost" onClick={() => setDialog({ kind: 'edit', doc: d })}>Sửa</Button>
                        <Button size="sm" variant="ghost" onClick={() => setStatus.mutate({ id: d.id, status: d.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE' })}>{d.status === 'ACTIVE' ? 'Ngừng áp dụng' : 'Áp dụng lại'}</Button>
                        <Button size="sm" variant="ghost" className="text-destructive" onClick={() => setDialog({ kind: 'remove', doc: d })}>Xóa</Button>
                      </>
                    ) : null}
                  </span>
                )}
              />
            ) : (
              <EmptyBlock>{q || category ? 'Không có văn bản phù hợp.' : manage ? 'Chưa có văn bản. Bấm Đăng văn bản để tải nội quy, quy chế lên.' : 'Công ty chưa đăng văn bản nào.'}</EmptyBlock>
            )
          }
        </DataBlock>
      </Panel>
      <p className="text-muted-foreground mt-3 text-xs">Sửa đổi văn bản bằng cách thêm phiên bản mới; bản cũ vẫn xem được trong lịch sử. Bấm vào văn bản để xem các phiên bản.</p>

      {opened ? <DocumentDetail id={opened} onClose={() => open(null)} /> : null}
      <FormDialog
        open={dialog?.kind === 'create'}
        onOpenChange={close}
        title="Đăng văn bản"
        description="Văn bản được đăng kèm một tin trên Bảng tin cho cả công ty."
        wide
        busy={create.isPending}
        initial={{ category: categories[0] }}
        fields={[...infoFields, ...versionFields.filter((f) => f.name !== 'note')]}
        onSubmit={(v) => create.mutate(v)}
      />
      <FormDialog
        open={dialog?.kind === 'version'}
        onOpenChange={close}
        title={`Phiên bản mới: ${current?.title ?? ''}`}
        description="Bản hiện hành tự chuyển Hết hiệu lực khi tới ngày hiệu lực của bản mới. Tin cập nhật được đăng trên Bảng tin."
        busy={addVersion.isPending}
        fields={versionFields}
        onSubmit={(v) => addVersion.mutate(v)}
      />
      <FormDialog
        open={dialog?.kind === 'edit'}
        onOpenChange={close}
        title="Sửa thông tin văn bản"
        description="Chỉ sửa tên, loại, số hiệu, mô tả; không đăng tin. Đổi nội dung văn bản thì thêm phiên bản mới."
        wide
        busy={update.isPending}
        initial={current ? { title: current.title, category: current.category, number: current.number, description: current.description } : undefined}
        fields={infoFields}
        onSubmit={(v) => update.mutate(v)}
      />
      <ConfirmDialog
        open={dialog?.kind === 'remove'}
        onOpenChange={close}
        title="Xóa văn bản"
        description={`Xóa "${current?.title ?? ''}" cùng mọi phiên bản và file? Nếu văn bản chỉ không còn áp dụng, hãy chọn Ngừng áp dụng để giữ lịch sử.`}
        confirmLabel="Xóa"
        busy={remove.isPending}
        onConfirm={() => remove.mutate()}
      />
    </>
  );
}
