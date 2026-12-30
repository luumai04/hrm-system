import { AlertTriangle, CheckCircle2, Clock, Plus, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { t } from '@i18n';
import { FormDialog, useRemoveDialog, type FormValues } from '@/components/data/form';
import { DataBlock, Dash, KpiStrip, PageHeader, Panel, StatusBadge } from '@/components/data/page';
import { DataTable, RowActions } from '@/components/data/table';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { useAction, useFetch } from '@/lib/hooks';
import { MODEL_KINDS, MODEL_STATUSES, toOptions } from '@/lib/labels';
import { AiStatus } from './AiRanking';

interface Model {
  id: number;
  kind: 'LLM' | 'EMBEDDING';
  name: string;
  baseUrl: string;
  hasKey: boolean;
  external: boolean;
  status: string;
  statusNote: string | null;
  active: boolean;
}

interface Ops {
  problem: string | null;
  pgvector: boolean;
  statuses: { status: string; n: number }[];
  errors: { type: string; n: number }[];
  averageSeconds: number | null;
  recent: { id: number; status: string; llmModel: string | null; promptVersion: string | null; attempts: number; durationMs: number | null; errorType: string | null; queuedAt: string }[];
}

const connectionFields = (editing: boolean) => [
  { name: 'name', label: t('Tên mô hình'), required: true, placeholder: t('qwen3:8b'), help: t('Đúng tên mà dịch vụ dùng, lưu vào mỗi lượt đánh giá.') },
  { name: 'baseUrl', label: t('Địa chỉ dịch vụ'), required: true, placeholder: t('http://localhost:11434/v1'), help: t('Dịch vụ chuẩn OpenAI, phần trước /chat/completions.') },
  { name: 'apiKey', label: t('Khóa'), type: 'password' as const, help: editing ? t('Bỏ trống để giữ khóa đang lưu.') : t('Bỏ trống nếu dịch vụ không cần khóa.') },
];

const number = (rows: { n: number }[]) => rows.reduce((sum, row) => sum + row.n, 0);

// F08: Admin dùng hiếm khi, việc chính là biết hệ thống đã chấm được chưa, nếu chưa thì vì sao.
export function AiModelsPage() {
  const models = useFetch<Model[]>('/aie/models');
  const ops = useFetch<Ops>('/aie/ops');
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Model | null>(null);
  const refresh = '/aie';
  const create = useAction((v: FormValues) => api.post('/aie/models', v), { refresh, success: t('Đã thêm mô hình, hãy kiểm tra kết nối.'), onDone: () => setAdding(false) });
  const update = useAction((v: FormValues) => api.put(`/aie/models/${editing?.id}`, v), { refresh, success: t('Đã lưu, hãy kiểm tra lại kết nối.'), onDone: () => setEditing(null) });
  const test = useAction((id: number) => api.post<Model>(`/aie/models/${id}/test`), { refresh });
  const activate = useAction((id: number) => api.post(`/aie/models/${id}/activate`), { refresh, success: t('Đã chọn mô hình, áp dụng cho lượt sau.') });
  const removing = useRemoveDialog<Model>({ noun: t('mô hình'), name: (m) => m.name, path: (m) => `/aie/models/${m.id}`, refresh });
  const data = ops.data;
  const failed = data?.statuses.find((s) => s.status === 'FAILED')?.n ?? 0;
  const waiting = data?.statuses.filter((s) => ['QUEUED', 'PROCESSING'].includes(s.status)) ?? [];

  return (
    <>
      <PageHeader title={t('Mô hình AI')} actions={<Button onClick={() => setAdding(true)}><Plus />{t('Thêm mô hình')}</Button>} />
      <div className="space-y-4">
        {data?.problem ? (
          <div role="alert" className="tone-warn flex items-start gap-3 rounded-xl px-4 py-3">
            <AlertTriangle aria-hidden className="mt-0.5 size-5 flex-none" />
            <span>
              <b className="font-semibold">{t('Chưa đánh giá được CV.')}</b> {t('{problem} Hồ sơ vẫn được giữ trong hàng đợi và tự chạy khi hệ thống sẵn sàng.', { problem: data.problem })}
              {!data.pgvector ? <span className="block">{t('Cài pgvector theo mục "Cài pgvector" trong README rồi tải lại trang này.')}</span> : null}
            </span>
          </div>
        ) : null}
        {data ? (
          <KpiStrip
            items={[
              { label: t('Đang chờ xử lý'), value: number(waiting), icon: Clock, tone: 'info' },
              { label: t('Lượt đã có kết quả'), value: number(data.statuses.filter((s) => ['REVIEW', 'CONFIRMED', 'SUPERSEDED'].includes(s.status))), icon: CheckCircle2, tone: 'good' },
              { label: t('Lượt lỗi'), value: failed, icon: TriangleAlert, tone: failed ? 'bad' : 'none' },
              { label: t('Giây trung bình mỗi lượt'), value: data.averageSeconds ?? '–', icon: Clock, tone: 'info' },
            ]}
          />
        ) : null}
        <Panel title={t('Mô hình đã khai báo')}>
          <DataBlock query={models}>
            {(rows) => (
              <DataTable
                rows={rows}
                rowKey={(m) => m.id}
                empty={t('Chưa có mô hình nào. Cần một mô hình LLM và một mô hình Embedding để chấm CV.')}
                columns={[
                  { header: t('Tên mô hình'), cell: (m) => m.name, primary: true },
                  { header: t('Loại'), cell: (m) => MODEL_KINDS[m.kind] },
                  { header: t('Địa chỉ'), cell: (m) => <span className="block max-w-44 truncate" title={m.baseUrl}>{m.baseUrl}</span> },
                  { header: t('Nơi chạy'), cell: (m) => (m.external ? <StatusBadge tone="warn" label={t('Bên ngoài')} /> : t('Nội bộ')) },
                  {
                    header: t('Trạng thái'),
                    wrap: true,
                    cell: (m) => (
                      <span className="inline-flex flex-col items-start gap-1">
                        <span className="inline-flex flex-wrap gap-1">
                          <StatusBadge tone={MODEL_STATUSES[m.status].tone} label={MODEL_STATUSES[m.status].label} />
                          {m.active ? <StatusBadge tone="info" label={t('Đang dùng')} /> : null}
                        </span>
                        {m.statusNote ? <span className="text-muted-foreground text-xs">{m.statusNote}</span> : null}
                      </span>
                    ),
                  },
                ]}
                actions={(m) => (
                  <RowActions
                    label={m.name}
                    items={[
                      { label: t('Kiểm tra kết nối'), onSelect: () => test.mutate(m.id) },
                      m.status === 'READY' && !m.active && { label: t('Chọn dùng'), onSelect: () => activate.mutate(m.id) },
                      { label: t('Sửa'), onSelect: () => setEditing(m) },
                      { label: t('Xóa'), danger: true, onSelect: () => removing.ask(m) },
                    ]}
                  />
                )}
              />
            )}
          </DataBlock>
        </Panel>
        <Panel title={t('Nhật ký xử lý')}>
          <DataBlock query={ops}>
            {(log) => (
              <div className="space-y-3">
                {log.errors.length ? (
                  <ul className="flex flex-wrap gap-1">
                    {log.errors.map((e) => <li key={e.type}><StatusBadge tone="bad" label={`${e.type}: ${e.n}`} /></li>)}
                  </ul>
                ) : null}
                <DataTable
                  rows={log.recent}
                  rowKey={(r) => r.id}
                  empty={t('Chưa có lượt đánh giá nào.')}
                  columns={[
                    { header: t('Thời điểm'), cell: (r) => <span className="num">{fmtDateTime(r.queuedAt)}</span>, primary: true },
                    { header: t('Trạng thái'), cell: (r) => <AiStatus status={r.status} /> },
                    { header: t('Mô hình'), cell: (r) => r.llmModel ?? <Dash />, wrap: true },
                    { header: t('Lần thử'), cell: (r) => r.attempts, align: 'right' },
                    { header: t('Thời gian (giây)'), cell: (r) => (r.durationMs === null ? <Dash /> : (r.durationMs / 1000).toFixed(1)), align: 'right' },
                    { header: t('Loại lỗi'), cell: (r) => r.errorType ?? <Dash /> },
                  ]}
                />
              </div>
            )}
          </DataBlock>
        </Panel>
      </div>
      <FormDialog
        open={adding}
        onOpenChange={setAdding}
        title={t('Thêm mô hình')}
        busy={create.isPending}
        initial={{ kind: 'LLM' }}
        fields={[{ name: 'kind', label: t('Loại'), type: 'select', required: true, options: toOptions(MODEL_KINDS) }, ...connectionFields(false)]}
        onSubmit={(v) => create.mutate(v)}
      />
      <FormDialog open={Boolean(editing)} onOpenChange={() => setEditing(null)} title={t('Sửa mô hình')} description={t('Sửa xong cần kiểm tra lại kết nối.')} busy={update.isPending} initial={editing ? { name: editing.name, baseUrl: editing.baseUrl } : undefined} fields={connectionFields(true)} onSubmit={(v) => update.mutate(v)} />
      {removing.dialog}
    </>
  );
}
