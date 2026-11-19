import { ArrowLeft, Check, CircleDot, MessageSquareReply, MessageSquareWarning, UserMinus, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { ReasonDialog } from '@/components/data/form';
import { DataBlock, KeyValues, StatusBadge } from '@/components/data/page';
import { Button } from '@/components/ui/button';
import { api, fileUrl } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fmtDateTime, fmtDay, fmtNumber } from '@/lib/format';
import { useAction, useFetch } from '@/lib/hooks';
import { cn } from '@/lib/utils';
import { REQUEST_ENDPOINTS, type RequestItem } from './model';
import { StaffingImpact } from './StaffingImpact';

interface LeaveDetail {
  days: { date: string; session: string; value: number }[];
  history: { id: number; at: string; actorName: string; action: string; reason: string | null }[];
  files: { id: number; name: string }[];
}

export interface ApprovalTrail {
  level: number;
  levels: number;
  needsInfo: boolean;
  canDecide: boolean;
  canSupplement: boolean;
  steps: { level: number; kindLabel: string; approverName: string; status: 'APPROVED' | 'REJECTED' | 'CURRENT' | 'WAITING'; actorName: string | null; at: string | null; note: string | null }[];
  actions: { id: number; level: number; action: 'APPROVE' | 'REJECT' | 'REQUEST_INFO' | 'SUPPLEMENT'; actorName: string; note: string | null; at: string }[];
}

const SESSION: Record<string, string> = { ALL: '', AM: ' sáng', PM: ' chiều' };
const STEP_LABEL = { APPROVED: 'Đã duyệt', REJECTED: 'Từ chối', CURRENT: 'Đang chờ duyệt', WAITING: 'Chưa tới lượt' };
const STEP_TONE = { APPROVED: 'tone-good', REJECTED: 'tone-bad', CURRENT: 'tone-info', WAITING: 'tone-none' };
const ACTION_LABEL = { APPROVE: 'Duyệt', REJECT: 'Từ chối', REQUEST_INFO: 'Yêu cầu bổ sung', SUPPLEMENT: 'Bổ sung thông tin' };

export const useTrail = (item: RequestItem | null) => useFetch<ApprovalTrail>(item ? `${REQUEST_ENDPOINTS[item.kind]}/${item.id}/approval` : null);

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-t pt-4">
      <h3 className="mb-2 font-semibold">{title}</h3>
      {children}
    </section>
  );
}

// Nội dung một đơn ở khung giữa: thanh nút theo quyền ở trên, rồi thông tin, quy trình duyệt nhiều cấp, trao đổi.
export function RequestPane({ item, onBack }: { item: RequestItem; onBack: () => void }) {
  const { me, hasRole } = useAuth();
  const [mode, setMode] = useState<'reject' | 'info' | 'supplement' | 'cancel' | null>(null);
  const trail = useTrail(item);
  const leave = useFetch<LeaveDetail>(item.kind === 'leave' ? `/lvo/leave/${item.id}` : null);
  const path = `${REQUEST_ENDPOINTS[item.kind]}/${item.id}`;
  const navigate = useNavigate();
  const refresh = ['/lvo', '/att', '/home', '/resignations', '/employees'];
  const close = { refresh, onDone: () => setMode(null) };
  const approve = useAction(() => api.post(`${path}/approve`), { refresh, success: 'Đã duyệt đơn.' });
  const reject = useAction((reason: string) => api.post(`${path}/reject`, { reason }), { ...close, success: 'Đã từ chối đơn.' });
  const requestInfo = useAction((note: string) => api.post(`${path}/request-info`, { note }), { ...close, success: 'Đã gửi yêu cầu bổ sung cho người gửi.' });
  const supplement = useAction((note: string) => api.post(`${path}/supplement`, { note }), { ...close, success: 'Đã gửi thông tin bổ sung.' });
  const cancel = useAction((reason?: string) => api.post(`${path}/cancel`, reason ? { reason } : {}), { ...close, success: 'Đã hủy đơn.' });
  const t = trail.data;
  const mine = item.employeeId === me?.employeeId;
  // Đơn đã duyệt vẫn hủy được trừ điều chỉnh công; back-end kiểm tra lại hạn hủy của từng loại.
  // Đơn xin nghỉ việc đã duyệt thì chỉ HR hủy được (nhân viên đổi ý).
  const cancellable =
    item.kind === 'resignation'
      ? (mine && item.status === 'PENDING') || ((item.status === 'PENDING' || item.status === 'APPROVED') && hasRole('HR'))
      : (mine && (item.status === 'PENDING' || (item.status === 'APPROVED' && item.kind !== 'adjustment'))) || (item.kind === 'leave' && (item.status === 'PENDING' || item.status === 'APPROVED') && hasRole('HR'));
  const askReason = item.kind === 'leave' || item.kind === 'onsite' || item.kind === 'resignation';

  return (
    <article className="bg-card flex min-h-0 flex-col rounded-xl border shadow-xs">
      <header className="sticky top-0 z-10 flex flex-wrap items-center gap-3 rounded-t-xl border-b bg-[var(--card)] px-4 py-3">
        <Button variant="ghost" size="icon" aria-label="Quay lại danh sách" className="lg:hidden" onClick={onBack}><ArrowLeft /></Button>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-base">{item.title}</h2>
          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs">
            <span className="code text-muted-foreground">{item.code}</span>
            <StatusBadge code={item.status} />
            {t?.needsInfo ? <StatusBadge label="Chờ bổ sung" tone="warn" /> : null}
            {t && t.levels > 1 && item.status === 'PENDING' ? <span className="text-muted-foreground">Cấp {t.level}/{t.levels}</span> : null}
          </div>
        </div>
        <div className="flex flex-wrap gap-2 max-sm:w-full">
          {t?.canDecide ? (
            <>
              <Button disabled={approve.isPending} onClick={() => approve.mutate()}><Check />Duyệt</Button>
              <Button variant="outline" className="text-destructive hover:text-destructive" onClick={() => setMode('reject')}><X />Từ chối</Button>
              <Button variant="outline" onClick={() => setMode('info')}><MessageSquareWarning />Yêu cầu bổ sung</Button>
            </>
          ) : null}
          {item.kind === 'resignation' && item.status === 'APPROVED' && hasRole('HR') ? <Button onClick={() => navigate(`/nhan-vien/${item.employeeId}?nghi-viec=1`)}><UserMinus />Cho nghỉ việc</Button> : null}
          {t?.canSupplement ? <Button onClick={() => setMode('supplement')}><MessageSquareReply />Bổ sung thông tin</Button> : null}
          {cancellable ? <Button variant="ghost" onClick={() => (askReason ? setMode('cancel') : cancel.mutate(undefined))}>Hủy đơn</Button> : null}
        </div>
      </header>

      <div className="space-y-4 p-4">
        {t?.needsInfo ? (
          <p className="tone-warn rounded-lg px-3 py-2 text-sm">
            Người duyệt yêu cầu bổ sung: {t.actions.filter((a) => a.action === 'REQUEST_INFO').at(-1)?.note}
            {t.canSupplement ? ' Bấm Bổ sung thông tin để trả lời.' : ''}
          </p>
        ) : null}
        <KeyValues
          items={[
            { label: 'Người gửi', value: item.employeeName },
            { label: 'Ngày gửi', value: fmtDateTime(item.createdAt) },
            { label: 'Thời gian đề xuất', value: item.when },
            { label: 'Nhóm đơn', value: item.group },
          ]}
        />
        {item.reason ? (
          <Section title="Lý do">
            <p className="whitespace-pre-line">{item.reason}</p>
          </Section>
        ) : null}
        {item.decisionReason ? (
          <Section title="Phản hồi của người duyệt">
            <p>{item.decisionReason}</p>
          </Section>
        ) : null}
        {item.status === 'PENDING' && (item.kind === 'leave' || item.kind === 'onsite' || item.kind === 'shift-change') && (t?.canDecide || hasRole('HR')) ? (
          <Section title="Người còn làm nếu duyệt">
            <StaffingImpact kind={item.kind} id={item.id} />
          </Section>
        ) : null}
        {leave.data ? (
          <Section title={`Ngày tính phép (${fmtNumber(leave.data.days.reduce((s, d) => s + d.value, 0), 1)})`}>
            <p className="num">{leave.data.days.map((d) => `${fmtDay(d.date)}${SESSION[d.session] ?? ''}`).join(', ') || 'Không có ngày làm việc nào bị trừ'}</p>
            {leave.data.files.map((f) => (
              <a key={f.id} className="text-primary mt-1 block font-medium hover:underline" href={fileUrl(f.id)} target="_blank" rel="noreferrer">{f.name}</a>
            ))}
          </Section>
        ) : null}

        <Section title="Quy trình duyệt">
          <DataBlock query={trail} rows={2}>
            {(data) => (
              <ol className="space-y-3">
                {data.steps.map((s) => (
                  <li key={s.level} className="flex gap-3">
                    <span className={cn('flex size-8 flex-none items-center justify-center rounded-full text-xs font-semibold', STEP_TONE[s.status])}>
                      {s.status === 'APPROVED' ? <Check className="size-4" /> : s.status === 'REJECTED' ? <X className="size-4" /> : s.status === 'CURRENT' ? <CircleDot className="size-4" /> : s.level}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">Cấp {s.level}: {s.approverName}</span>
                        <span className="text-muted-foreground text-xs">{s.kindLabel}</span>
                        <StatusBadge label={STEP_LABEL[s.status]} tone={s.status === 'APPROVED' ? 'good' : s.status === 'REJECTED' ? 'bad' : s.status === 'CURRENT' ? 'info' : 'none'} />
                      </div>
                      {s.actorName ? <p className="text-muted-foreground text-xs">{s.actorName}, {fmtDateTime(s.at)}{s.note ? `. ${s.note}` : ''}</p> : null}
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </DataBlock>
        </Section>

        {t?.actions.length || leave.data?.history.length ? (
          <Section title="Lịch sử xử lý">
            <ol className="border-border space-y-2 border-l pl-3">
              {[
                ...(leave.data?.history.map((h) => ({ key: `h${h.id}`, at: h.at, text: `${h.action}, ${h.actorName}`, note: h.reason })) ?? []),
                ...(t?.actions.filter((a) => item.kind !== 'leave' || a.action === 'REQUEST_INFO' || a.action === 'SUPPLEMENT' || (t.levels > 1 && a.action === 'APPROVE')).map((a) => ({ key: `a${a.id}`, at: a.at, text: `${ACTION_LABEL[a.action]}${a.action === 'APPROVE' && t.levels > 1 ? ` cấp ${a.level + 1}` : ''}, ${a.actorName}`, note: a.note })) ?? []),
              ]
                .sort((a, b) => a.at.localeCompare(b.at))
                .map((h) => (
                  <li key={h.key} className="relative text-sm">
                    <span className="bg-primary absolute top-1.5 -left-[17px] size-2 rounded-full" />
                    <span className="font-medium">{h.text}</span>
                    <span className="text-muted-foreground block text-xs">{fmtDateTime(h.at)}{h.note ? `. ${h.note}` : ''}</span>
                  </li>
                ))}
            </ol>
          </Section>
        ) : null}
      </div>

      <ReasonDialog open={mode === 'reject'} onOpenChange={() => setMode(null)} title="Từ chối đơn" submitLabel="Từ chối" busy={reject.isPending} onSubmit={(v) => reject.mutate(v)} />
      <ReasonDialog open={mode === 'info'} onOpenChange={() => setMode(null)} title="Yêu cầu bổ sung" label="Nội dung cần người gửi bổ sung" submitLabel="Gửi yêu cầu" busy={requestInfo.isPending} onSubmit={(v) => requestInfo.mutate(v)} />
      <ReasonDialog open={mode === 'supplement'} onOpenChange={() => setMode(null)} title="Bổ sung thông tin" label="Nội dung bổ sung" submitLabel="Gửi" busy={supplement.isPending} onSubmit={(v) => supplement.mutate(v)} />
      <ReasonDialog open={mode === 'cancel'} onOpenChange={() => setMode(null)} title="Hủy đơn" submitLabel="Hủy đơn" busy={cancel.isPending} onSubmit={(v) => cancel.mutate(v)} />
    </article>
  );
}
