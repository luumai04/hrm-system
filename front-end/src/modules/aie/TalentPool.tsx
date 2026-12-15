import { Search } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { FormDialog } from '@/components/data/form';
import { DataBlock, Dash, Panel, StatusBadge } from '@/components/data/page';
import { DataTable } from '@/components/data/table';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fmtDate } from '@/lib/format';
import { useAction, useFetch, useRefreshWhile } from '@/lib/hooks';
import { MATCH_LEVELS, stageLabel } from '@/lib/labels';

interface Match {
  id: number;
  fullName: string;
  sourceJobTitle: string;
  endStage: string | null;
  endReason: string | null;
  endedAt: string | null;
  similarity: number;
  score: number | null;
  matched: { name: string; kind: string; level: string; reason: string }[];
  warnings: string[];
  status: 'SUGGESTED' | 'ADDED' | 'DISMISSED';
  stale: boolean;
  error: string | null;
}

interface TalentData {
  note: string;
  state: 'idle' | 'running' | 'done';
  pending: number;
  items: Match[];
}

const STATUS = { SUGGESTED: null, ADDED: { tone: 'good', label: 'Đã thêm vào vị trí' }, DISMISSED: { tone: 'none', label: 'Đã bỏ qua' } } as const;

// AIE-04: tìm lại ứng viên đã Loại hoặc Rút ở vị trí khác. Chỉ 5 hồ sơ gần JD nhất được chấm nhanh (chủ dự án chốt 18/11/2026).
export function TalentPool({ jobId }: { jobId: number }) {
  const { can } = useAuth();
  const navigate = useNavigate();
  const path = `/aie/jobs/${jobId}/talent`;
  const query = useFetch<TalentData>(path);
  const [adding, setAdding] = useState<Match | null>(null);
  const canManage = can('aie.result', 'update');
  useRefreshWhile(query.data?.state === 'running', query.refetch);

  const search = useAction(() => api.post<{ suggested: number; skipped: { noDocument: number } }>(`${path}/search`), {
    refresh: path,
    onDone: (r: { suggested: number; skipped: { noDocument: number } }) => {
      const skipped = r.skipped.noDocument ? ` ${r.skipped.noDocument} hồ sơ chưa từng được AI đọc nên bỏ qua.` : '';
      toast.success(r.suggested ? `Tìm thấy ${r.suggested} hồ sơ phù hợp, đang chấm nhanh.${skipped}` : `Không có hồ sơ mới phù hợp trong kho.${skipped}`);
    },
  });
  const add = useAction((consent: boolean) => api.post<{ applicationId: number }>(`/aie/talent/${adding?.id}/add`, { consent }), {
    refresh: ['/aie', '/rec'],
    onDone: (r: { applicationId: number }) => {
      setAdding(null);
      toast.success('Đã thêm ứng viên vào vị trí. Bấm Phân tích ở hồ sơ mới để chấm đầy đủ.');
      navigate(`/tuyen-dung/ho-so/${r.applicationId}`);
    },
  });
  const dismiss = useAction((id: number) => api.post(`/aie/talent/${id}/dismiss`), { refresh: path, success: 'Đã bỏ qua gợi ý.' });

  return (
    <Panel
      title="Gợi ý từ kho hồ sơ"
      actions={canManage ? <Button size="sm" disabled={search.isPending || query.data?.state === 'running'} onClick={() => search.mutate()}><Search />{search.isPending ? 'Đang tìm...' : 'Tìm trong kho hồ sơ'}</Button> : null}
    >
      <DataBlock query={query} rows={3}>
        {(data) => (
          <div className="space-y-2">
            {data.state === 'running' ? <p role="status" className="text-muted-foreground text-xs">Đang chấm nhanh {data.pending} hồ sơ, bảng tự cập nhật.</p> : null}
            <DataTable
              rows={data.items}
              rowKey={(m) => m.id}
              empty='Chưa có gợi ý. Bấm "Tìm trong kho hồ sơ" để tìm ứng viên cũ đã bị loại hoặc đã rút ở vị trí khác.'
              columns={[
                { header: 'Ứng viên', primary: true, wrap: true, cell: (m) => <span className="block">{m.fullName}<span className="text-muted-foreground block text-xs font-normal">Từng ứng tuyển: {m.sourceJobTitle}</span></span> },
                {
                  header: 'Kết thúc',
                  wrap: true,
                  hideOnMobile: true,
                  cell: (m) => (m.endStage ? <span className="block text-xs">{stageLabel(m.endStage)}{m.endReason ? `: ${m.endReason}` : ''}<span className="text-muted-foreground num block">{fmtDate(m.endedAt)}</span></span> : <Dash />),
                },
                { header: 'Độ giống JD', align: 'right', hideOnMobile: true, cell: (m) => <span className="num">{Math.round(m.similarity * 100)}%</span> },
                {
                  header: 'Điểm sơ bộ',
                  align: 'right',
                  cell: (m) => (m.score !== null ? <b className="num">{m.score}</b> : m.error ? <StatusBadge tone="bad" label="Chưa chấm được" /> : <StatusBadge tone="info" label="Đang chấm" />),
                },
                {
                  header: 'Tiêu chí',
                  wrap: true,
                  cell: (m) =>
                    m.matched.length ? (
                      <span className="flex flex-wrap gap-1">
                        {m.matched.map((c) => <span key={c.name} title={c.reason}><StatusBadge tone={MATCH_LEVELS[c.level].tone} label={c.name} /></span>)}
                      </span>
                    ) : <Dash />,
                },
                {
                  header: 'Trạng thái',
                  wrap: true,
                  cell: (m) => (
                    <span className="inline-flex flex-wrap gap-1">
                      {STATUS[m.status] ? <StatusBadge tone={STATUS[m.status]!.tone} label={STATUS[m.status]!.label} /> : null}
                      {m.warnings.length ? <StatusBadge tone="bad" label={`Chưa đạt: ${m.warnings.join(', ')}`} /> : null}
                      {m.stale && m.status === 'SUGGESTED' ? <StatusBadge tone="warn" label="Bộ tiêu chí đã đổi, tìm lại để chấm lại" /> : null}
                    </span>
                  ),
                },
              ]}
              actions={
                canManage
                  ? (m) =>
                      m.status === 'SUGGESTED' ? (
                        <>
                          <Button size="sm" variant="ghost" onClick={() => setAdding(m)}>Thêm vào vị trí</Button>
                          <Button size="sm" variant="ghost" onClick={() => dismiss.mutate(m.id)}>Bỏ qua</Button>
                        </>
                      ) : null
                  : undefined
              }
            />
            <p className="text-muted-foreground text-xs">{data.note}. Kho chỉ gồm ứng viên đã đồng ý lưu hồ sơ cho cơ hội sau. Điểm sơ bộ chấm nhanh một lần theo bộ tiêu chí hiện tại, chưa phải kết quả đánh giá đầy đủ. Di chuột lên tiêu chí để xem lý do.</p>
          </div>
        )}
      </DataBlock>
      <FormDialog
        open={Boolean(adding)}
        onOpenChange={() => setAdding(null)}
        title={`Thêm ${adding?.fullName ?? ''} vào vị trí`}
        description="Hãy liên hệ ứng viên trước. Hệ thống tạo hồ sơ mới ở giai đoạn Mới, dùng lại CV cũ."
        submitLabel="Thêm vào vị trí"
        busy={add.isPending}
        initial={{ consent: false }}
        fields={[{ name: 'consent', label: 'Ứng viên đã đồng ý ứng tuyển vị trí này', type: 'bool', required: true }]}
        onSubmit={(v) => add.mutate(Boolean(v.consent))}
      />
    </Panel>
  );
}
