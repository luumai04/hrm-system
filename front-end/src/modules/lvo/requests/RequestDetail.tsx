import { ArrowLeft, Check, CircleDot, MessageSquareReply, MessageSquareWarning, X } from 'lucide-react';
import { useState } from 'react';
import { t } from '@i18n';
import { ReasonDialog } from '@/components/data/form';
import { DataBlock, KeyValues, StatusBadge } from '@/components/data/page';
import { RequestValues } from '@/components/data/request-values';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fmtDateTime } from '@/lib/format';
import { useAction, useFetch } from '@/lib/hooks';
import type { FieldValue } from '@/lib/request-fields';
import { cn } from '@/lib/utils';
import { groupOf } from './groups';
import { Section } from './groups/section';
import type { RequestItem } from './model';

export interface ApprovalTrail {
  fields: FieldValue[];
  level: number;
  levels: number;
  needsInfo: boolean;
  canDecide: boolean;
  canSupplement: boolean;
  canCancel: boolean;
  steps: {
    level: number;
    modeLabel: string;
    kindLabel: string;
    approverName: string;
    status: 'APPROVED' | 'REJECTED' | 'CURRENT' | 'WAITING';
    actorName: string | null;
    at: string | null;
    note: string | null;
    // Cấp nhiều người duyệt: trạng thái từng người.
    approvers: { name: string; kindLabel: string; status: 'APPROVED' | 'REJECTED' | 'SKIPPED' | 'CURRENT' | 'WAITING'; actorName: string | null; at: string | null }[];
  }[];
  actions: { id: number; level: number; action: 'APPROVE' | 'REJECT' | 'REQUEST_INFO' | 'SUPPLEMENT' | 'CANCEL'; actorName: string; note: string | null; at: string }[];
}

const STEP_LABEL = { APPROVED: t('Đã duyệt'), REJECTED: t('Từ chối'), CURRENT: t('Đang chờ duyệt'), WAITING: t('Chưa tới lượt') };
const STEP_TONE = { APPROVED: 'tone-good', REJECTED: 'tone-bad', CURRENT: 'tone-info', WAITING: 'tone-none' };
const APPROVER_STATUS = { APPROVED: t('Đã duyệt'), REJECTED: t('Từ chối'), SKIPPED: t('Không cần duyệt'), CURRENT: t('Đang chờ'), WAITING: t('Chưa tới lượt') };
const APPROVER_TONE = { APPROVED: 'good', REJECTED: 'bad', SKIPPED: 'none', CURRENT: 'info', WAITING: 'none' } as const;
const ACTION_LABEL = { APPROVE: t('Duyệt'), REJECT: t('Từ chối'), REQUEST_INFO: t('Yêu cầu bổ sung'), SUPPLEMENT: t('Bổ sung thông tin'), CANCEL: t('Hủy đơn') };

export const useTrail = (item: RequestItem | null) => useFetch<ApprovalTrail>(item ? `${item.path}/approval` : null);

// Nội dung một đơn ở khung giữa: thanh nút theo quyền ở trên, rồi thông tin, quy trình duyệt nhiều cấp, trao đổi.
// onDecided: duyệt, từ chối, yêu cầu bổ sung xong thì trang mở đơn kế tiếp.
export function RequestPane({ item, onBack, onDecided }: { item: RequestItem; onBack: () => void; onDecided: () => void }) {
  const { actsAsHr } = useAuth();
  const [mode, setMode] = useState<'reject' | 'info' | 'supplement' | 'cancel' | null>(null);
  const trail = useTrail(item);
  const { path } = item;
  const { Detail } = groupOf(item.kind);
  const refresh = ['/lvo', '/att', '/home', '/resignations', '/proposals', '/hr-services', '/profile-requests', '/employees'];
  const close = { refresh, onDone: () => setMode(null) };
  const decided = { refresh, onDone: () => { setMode(null); onDecided(); } };
  const approve = useAction(() => api.post(`${path}/approve`), { ...decided, success: t('Đã duyệt đơn.') });
  const reject = useAction((reason: string) => api.post(`${path}/reject`, { reason }), { ...decided, success: t('Đã từ chối đơn.') });
  const requestInfo = useAction((note: string) => api.post(`${path}/request-info`, { note }), { ...decided, success: t('Đã gửi yêu cầu bổ sung cho người gửi.') });
  const supplement = useAction((note: string) => api.post(`${path}/supplement`, { note }), { ...close, success: t('Đã gửi thông tin bổ sung.') });
  const cancel = useAction((reason?: string) => api.post(`${path}/cancel`, reason ? { reason } : {}), { ...close, success: t('Đã hủy đơn.') });
  const approval = trail.data;
  // Chính sách hủy của từng loại gốc nằm ở back-end (người tạo, hạn hủy, HR).
  const cancellable = Boolean(approval?.canCancel);
  const showImpact = item.status === 'PENDING' && Boolean(approval?.canDecide || actsAsHr);

  return (
    <Detail item={item} showImpact={showImpact} actsAsHr={actsAsHr}>
      {(parts) => (
    <article className="bg-card flex min-h-0 flex-col rounded-xl border shadow-xs">
      <header className="sticky top-0 z-10 flex flex-wrap items-center gap-3 rounded-t-xl border-b bg-[var(--card)] px-4 py-3">
        <Button variant="ghost" size="icon" aria-label={t('Quay lại danh sách')} className="lg:hidden" onClick={onBack}><ArrowLeft /></Button>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-base">{item.title}</h2>
          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs">
            <span className="code text-muted-foreground">{item.code}</span>
            <StatusBadge code={item.status} />
            {approval?.needsInfo ? <StatusBadge label={t('Chờ bổ sung')} tone="warn" /> : null}
            {approval && approval.levels > 1 && item.status === 'PENDING' ? <span className="text-muted-foreground">{t('Cấp {level}/{levels}', { level: approval.level, levels: approval.levels })}</span> : null}
          </div>
        </div>
        <div className="flex flex-wrap gap-2 max-sm:w-full">
          {approval?.canDecide ? (
            <>
              <Button disabled={approve.isPending} onClick={() => approve.mutate()}><Check />{t('Duyệt')}</Button>
              <Button variant="outline" className="text-destructive hover:text-destructive" onClick={() => setMode('reject')}><X />{t('Từ chối')}</Button>
              <Button variant="outline" onClick={() => setMode('info')}><MessageSquareWarning />{t('Yêu cầu bổ sung')}</Button>
            </>
          ) : null}
          {parts.actions}
          {approval?.canSupplement ? <Button onClick={() => setMode('supplement')}><MessageSquareReply />{t('Bổ sung thông tin')}</Button> : null}
          {cancellable ? <Button variant="ghost" onClick={() => (parts.cancelNeedsReason ? setMode('cancel') : cancel.mutate(undefined))}>{t('Hủy đơn')}</Button> : null}
        </div>
      </header>

      <div className="space-y-4 p-4">
        {approval?.needsInfo ? (
          <p className="tone-warn rounded-lg px-3 py-2 text-sm">
            {t('Người duyệt yêu cầu bổ sung: {note}', { note: approval.actions.filter((a) => a.action === 'REQUEST_INFO').at(-1)?.note })}
          </p>
        ) : null}
        <KeyValues
          items={[
            { label: t('Người gửi'), value: item.employeeName },
            { label: t('Ngày gửi'), value: fmtDateTime(item.createdAt) },
            { label: parts.whenLabel ?? t('Thời gian đề xuất'), value: item.when },
            { label: t('Nhóm đơn'), value: item.group },
          ]}
        />
        {parts.before}
        {item.reason ? (
          <Section title={parts.reasonLabel ?? t('Lý do')}>
            <p className="whitespace-pre-line">{item.reason}</p>
          </Section>
        ) : null}
        {approval?.fields.length ? (
          <Section title={t('Thông tin trong đơn')}>
            <RequestValues values={approval.fields} />
          </Section>
        ) : null}
        {item.decisionReason ? (
          <Section title={t('Phản hồi của người duyệt')}>
            <p>{item.decisionReason}</p>
          </Section>
        ) : null}
        {parts.after}

        <Section title={t('Quy trình duyệt')}>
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
                        <span className="font-medium">{t('Cấp {level}', { level: s.level })}{s.approvers.length > 1 ? '' : `: ${s.approverName}`}</span>
                        {s.approvers.length > 1 || !s.approverName.includes(s.kindLabel) ? <span className="text-muted-foreground text-xs">{s.approvers.length > 1 ? s.modeLabel : s.kindLabel}</span> : null}
                        <StatusBadge label={STEP_LABEL[s.status]} tone={s.status === 'APPROVED' ? 'good' : s.status === 'REJECTED' ? 'bad' : s.status === 'CURRENT' ? 'info' : 'none'} />
                      </div>
                      {s.approvers.length > 1 ? (
                        <ul className="mt-1 space-y-1 text-sm">
                          {s.approvers.map((a) => (
                            <li key={a.name} className="flex flex-wrap items-center gap-x-2">
                              <span>{a.name}</span>
                              <StatusBadge label={APPROVER_STATUS[a.status]} tone={APPROVER_TONE[a.status]} />
                              {a.actorName ? <span className="text-muted-foreground text-xs">{a.actorName}, {fmtDateTime(a.at)}</span> : null}
                            </li>
                          ))}
                        </ul>
                      ) : null}
                      {s.actorName && s.approvers.length <= 1 ? <p className="text-muted-foreground text-xs">{s.actorName}, {fmtDateTime(s.at)}{s.note ? `. ${s.note}` : ''}</p> : null}
                      {s.note && s.approvers.length > 1 ? <p className="text-muted-foreground text-xs">{s.note}</p> : null}
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </DataBlock>
        </Section>

        {approval?.actions.length || parts.history?.length ? (
          <Section title={t('Lịch sử xử lý')}>
            <ol className="border-border space-y-2 border-l pl-3">
              {[
                ...(parts.history ?? []),
                ...(approval?.actions.filter((a) => !parts.history || a.action === 'REQUEST_INFO' || a.action === 'SUPPLEMENT' || (approval.levels > 1 && a.action === 'APPROVE')).map((a) => ({ key: `a${a.id}`, at: a.at, text: `${ACTION_LABEL[a.action]}${a.action === 'APPROVE' && approval.levels > 1 ? t(' cấp {level}', { level: a.level + 1 }) : ''}, ${a.actorName}`, note: a.note })) ?? []),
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

      <ReasonDialog open={mode === 'reject'} onOpenChange={() => setMode(null)} title={t('Từ chối đơn')} submitLabel={t('Từ chối')} danger busy={reject.isPending} onSubmit={(v) => reject.mutate(v)} />
      <ReasonDialog open={mode === 'info'} onOpenChange={() => setMode(null)} title={t('Yêu cầu bổ sung')} label={t('Nội dung cần người gửi bổ sung')} submitLabel={t('Gửi yêu cầu')} busy={requestInfo.isPending} onSubmit={(v) => requestInfo.mutate(v)} />
      <ReasonDialog open={mode === 'supplement'} onOpenChange={() => setMode(null)} title={t('Bổ sung thông tin')} label={t('Nội dung bổ sung')} submitLabel={t('Gửi')} busy={supplement.isPending} onSubmit={(v) => supplement.mutate(v)} />
      <ReasonDialog open={mode === 'cancel'} onOpenChange={() => setMode(null)} title={t('Hủy đơn')} submitLabel={t('Hủy đơn')} danger busy={cancel.isPending} onSubmit={(v) => cancel.mutate(v)} />
    </article>
      )}
    </Detail>
  );
}
