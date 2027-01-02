import { ArrowDownWideNarrow, ChevronDown, MoreHorizontal, RefreshCw } from 'lucide-react';
import { useState, type DragEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { t } from '@i18n';
import { ConfirmDialog, FormDialog, ReasonDialog } from '@/components/data/form';
import { Dash, EmptyBlock, Panel, StatusBadge } from '@/components/data/page';
import { DataTable } from '@/components/data/table';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { daysBetween, fmtDate, fmtNumber, initials, todayText } from '@/lib/format';
import { useAction, useFetch } from '@/lib/hooks';
import { BOARD_STAGES, ENDED_STAGES, OUTCOMES, stageLabel, SUB_STATUSES } from '@/lib/labels';
import { cn } from '@/lib/utils';
import { ConfirmQueue } from './AddCandidate';

export interface BoardCard {
  id: number;
  fullName: string;
  jobTitle: string;
  stage: string;
  stageAt: string;
  aiScore: number | null;
  aiStale: boolean;
  interviewScore: number | null;
  outcome: string | null;
  offerAccepted: boolean;
  subStatus: SubStatus | null;
}

export interface SubStatus {
  code: string;
  at?: string;
}

export function SubStatusTag({ value }: { value: SubStatus | null }) {
  if (!value) return null;
  const { label, tone } = SUB_STATUSES[value.code];
  return <StatusBadge tone={tone} label={value.at ? `${label} ${fmtDate(value.at.slice(0, 10)).slice(0, 5)}` : label} />;
}

export function OutcomeTag({ outcome }: { outcome: string | null }) {
  return outcome ? <StatusBadge tone={OUTCOMES[outcome]?.tone} label={OUTCOMES[outcome]?.label ?? outcome} /> : null;
}

// Chốt 17/12/2026: vòng gần nhất là Cân nhắc vẫn sang Đề nghị được, nhưng HR phải thấy cảnh báo trước.
export const needsConsiderWarning = (outcome: string | null, to: string) => to === 'OFFER' && outcome === 'CONSIDER';

export function ConsiderDialog({ open, onClose, busy, onConfirm }: { open: boolean; onClose: () => void; busy: boolean; onConfirm: () => void }) {
  return <ConfirmDialog open={open} onOpenChange={onClose} title={t('Ứng viên đang ở mức Cân nhắc')} description={t('Vòng phỏng vấn gần nhất có kết quả Cân nhắc, chưa phải Đạt. Bạn vẫn muốn chuyển sang Mời nhận việc?')} confirmLabel={t('Vẫn chuyển')} busy={busy} onConfirm={onConfirm} />;
}

// Chốt 02/01/2027: ứng viên chưa nhận thư mời thì sang Đã tuyển phải ghi lý do.
export const needsHireReason = (offerAccepted: boolean | undefined, to: string) => to === 'HIRED' && !offerAccepted;

export function HireDialog({ open, onClose, busy, onSubmit }: { open: boolean; onClose: () => void; busy: boolean; onSubmit: (reason: string) => void }) {
  return <ReasonDialog open={open} onOpenChange={onClose} title={t('Ứng viên chưa nhận thư mời nhận việc')} submitLabel={t('Vẫn chuyển')} busy={busy} onSubmit={onSubmit} />;
}

// BR-REC-11: chỉ tiến hoặc lùi 1 bước trong Mới → Đã tuyển; Chờ xác nhận phải xác nhận ở hồ sơ, Đã tuyển không lùi.
const PIPELINE = BOARD_STAGES.slice(1);
const nextOf = (stage: string) => (PIPELINE.includes(stage) ? PIPELINE[PIPELINE.indexOf(stage) + 1] : undefined);
const prevOf = (stage: string) => (PIPELINE.includes(stage) && stage !== 'HIRED' ? PIPELINE[PIPELINE.indexOf(stage) - 1] : undefined);
const daysIn = (card: BoardCard) => daysBetween(card.stageAt.slice(0, 10), todayText());

type Pending = { kind: 'back'; id: number; to: string } | { kind: 'consider' | 'hire' | 'REJECTED' | 'WITHDRAWN'; id: number } | null;

export function sortByAi<T extends { aiScore: number | null }>(rows: T[]) {
  return [...rows].sort((a, b) => (b.aiScore ?? -1) - (a.aiScore ?? -1));
}

// BR-REC-03: điểm cũ vẫn hiện để HR tham khảo trong lúc chờ AI chấm lại.
export function AiScore({ score, stale, empty }: { score: number | null; stale: boolean; empty?: string }) {
  if (score === null) return empty ?? <Dash />;
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="num">{fmtNumber(score, 1)}</span>
      {stale ? <StatusBadge tone="warn" label={t('Cần đánh giá lại')} /> : null}
    </span>
  );
}

// Điểm trên thẻ: chưa có điểm thì không hiện. Điểm AI một màu cho mọi mức vì hệ thống không có ngưỡng đạt cho điểm tổng (chốt 02/01/2027).
function ScoreTag({ label, value, tone, stale }: { label: string; value: number | null; tone: 'info' | 'off'; stale?: boolean }) {
  if (value === null) return null;
  const note = stale ? t('Cần đánh giá lại') : undefined;
  return (
    <span title={note} className={cn('num inline-flex h-6 flex-none items-center gap-1 rounded-full px-1.5 text-xs font-medium', `tone-${stale ? 'warn' : tone}`)}>
      {label} {fmtNumber(value, 1)}
      {stale ? <RefreshCw role="img" aria-label={note} className="size-3" /> : null}
    </span>
  );
}

// Dòng trên là trạng thái phụ, dòng dưới là điểm; số ngày ở cuối dòng cuối cùng có nội dung.
function CardTags({ card }: { card: BoardCard }) {
  const scored = card.aiScore !== null || card.interviewScore !== null;
  const days = (
    <span className="num text-muted-foreground ml-auto flex-none text-xs" title={t('Vào giai đoạn ngày {stageAt}', { stageAt: fmtDate(card.stageAt.slice(0, 10)) })}>{t('{card} ngày', { card: daysIn(card) })}</span>
  );
  return (
    <div className="mt-2 space-y-1">
      {card.subStatus ? <div className="flex flex-wrap items-center gap-1"><SubStatusTag value={card.subStatus} />{scored ? null : days}</div> : null}
      {scored || !card.subStatus ? (
        <div className="flex items-center gap-1">
          <ScoreTag label="AI" value={card.aiScore} tone="info" stale={card.aiStale} />
          <ScoreTag label={t('PV')} value={card.interviewScore} tone="off" />
          {days}
        </div>
      ) : null}
    </div>
  );
}

function CardMenu({ card, onMove, onPending }: { card: BoardCard; onMove: (to: string) => void; onPending: (pending: Pending) => void }) {
  const next = nextOf(card.stage);
  const prev = prevOf(card.stage);
  const open = card.stage !== 'HIRED';
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="size-7 flex-none" aria-label={t('Thao tác với {fullName}', { fullName: card.fullName })} onClick={(e) => e.stopPropagation()}>
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
        {next ? <DropdownMenuItem onSelect={() => onMove(next)}>{t('Chuyển sang {next}', { next: stageLabel(next) })}</DropdownMenuItem> : null}
        {prev ? <DropdownMenuItem onSelect={() => onPending({ kind: 'back', id: card.id, to: prev })}>{t('Lùi về {prev}', { prev: stageLabel(prev) })}</DropdownMenuItem> : null}
        {card.stage === 'CONFIRMING' ? (
          <DropdownMenuItem asChild>
            <Link to={`/tuyen-dung/ho-so/${card.id}`}>{t('Mở hồ sơ để xác nhận')}</Link>
          </DropdownMenuItem>
        ) : null}
        {open && card.stage !== 'CONFIRMING' ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => onPending({ kind: 'REJECTED', id: card.id })}>{t('Không trúng tuyển')}</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => onPending({ kind: 'WITHDRAWN', id: card.id })}>{t('Ứng viên rút hồ sơ')}</DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// Trang chứa bảng giữ trạng thái này để nút đứng cùng hàng bộ lọc.
export function SortByAi({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) {
  return <Button variant="outline" size="sm" aria-pressed={on} className={on ? 'border-primary bg-primary-soft text-primary' : undefined} onClick={() => onChange(!on)}><ArrowDownWideNarrow />{t('Sắp xếp theo điểm AI')}</Button>;
}

// F08.1, F08.2: Kanban theo giai đoạn, kéo thẻ hoặc dùng menu trên thẻ (menu là cách dùng trên điện thoại).
export function PipelineBoard({ applications, showJob, sortAi, view = 'kanban', empty }: { applications: BoardCard[]; showJob: boolean; sortAi: boolean; view?: 'kanban' | 'table'; empty: string }) {
  const { can } = useAuth();
  const navigate = useNavigate();
  const canMove = can('rec.pipeline', 'update');
  const [over, setOver] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending>(null);
  const [confirming, setConfirming] = useState<number[] | null>(null);
  const [showEnded, setShowEnded] = useState(false);
  const canConfirm = can('rec.candidate', 'update');
  const { data: settings } = useFetch<{ key: string; value: string[] }[]>(pending?.kind === 'REJECTED' ? '/settings/rec' : null);
  const rejectReasons = (settings?.find((s) => s.key === 'rec.reject_reasons')?.value ?? []).map((value) => ({ value, label: t(value) }));
  const close = () => setPending(null);
  const move = useAction(({ id, to, reason }: { id: number; to: string; reason?: string }) => api.post(`/rec/applications/${id}/move`, { to, reason }), { refresh: '/rec', onDone: close });
  const conclude = useAction(({ id, ...body }: { id: number; stage: string; reason: unknown; note?: unknown }) => api.post(`/rec/applications/${id}/conclude`, body), { refresh: '/rec', success: t('Đã kết luận hồ sơ.'), onDone: close });

  function drop(event: DragEvent, to: string) {
    event.preventDefault();
    setOver(null);
    const { id, from } = JSON.parse(event.dataTransfer.getData('application/json')) as { id: number; from: string };
    if (from === to) return;
    if (prevOf(from) === to) setPending({ kind: 'back', id, to });
    else advance(id, to);
  }

  function advance(id: number, to: string) {
    const card = applications.find((a) => a.id === id);
    if (needsConsiderWarning(card?.outcome ?? null, to)) setPending({ kind: 'consider', id });
    else if (card?.stage === 'OFFER' && needsHireReason(card.offerAccepted, to)) setPending({ kind: 'hire', id });
    else move.mutate({ id, to });
  }

  const has = applications.length > 0;
  const sorted = sortAi ? sortByAi(applications) : applications;
  const ended = sorted.filter((a) => ENDED_STAGES.includes(a.stage));
  // Chờ xác nhận chỉ có sau khi tải CV; không có hồ sơ nào thì bỏ cột cho bảng gọn.
  const stages = BOARD_STAGES.filter((stage) => stage !== 'CONFIRMING' || sorted.some((a) => a.stage === stage));
  const menu = (card: BoardCard) => (canMove ? <CardMenu card={card} onMove={(to) => advance(card.id, to)} onPending={setPending} /> : null);

  return (
    <>
      {!has ? <EmptyBlock>{empty}</EmptyBlock> : null}
      {has && view === 'table' ? (
        <DataTable
          rows={sorted}
          rowKey={(r) => r.id}
          onRowClick={(r) => navigate(`/tuyen-dung/ho-so/${r.id}`)}
          columns={[
            { header: t('Họ tên'), cell: (r) => r.fullName, primary: true },
            ...(showJob ? [{ header: t('Vị trí'), cell: (r: BoardCard) => r.jobTitle }] : []),
            { header: t('Giai đoạn'), cell: (r) => <StatusBadge code={r.stage} label={stageLabel(r.stage)} /> },
            { header: t('Trạng thái'), cell: (r) => <SubStatusTag value={r.subStatus} /> },
            { header: t('Điểm AI'), cell: (r) => <AiScore score={r.aiScore} stale={r.aiStale} />, align: 'right' },
            { header: t('Điểm PV'), cell: (r) => (r.interviewScore === null ? <Dash /> : fmtNumber(r.interviewScore, 1)), align: 'right' },
            { header: t('Vào giai đoạn'), cell: (r) => <span className="num">{fmtDate(r.stageAt.slice(0, 10))}</span> },
          ]}
          actions={canMove ? menu : undefined}
        />
      ) : null}
      {has && view === 'kanban' ? (
        <>
          <div className="flex gap-2 overflow-x-auto pb-2">
            {stages.map((stage) => {
              const cards = sorted.filter((a) => a.stage === stage);
              return (
                <section
                  key={stage}
                  aria-label={stageLabel(stage)}
                  onDragOver={canMove ? (e) => { e.preventDefault(); setOver(stage); } : undefined}
                  onDragLeave={() => setOver(null)}
                  onDrop={canMove ? (e) => drop(e, stage) : undefined}
                  className={cn('bg-muted flex max-h-[max(20rem,calc(100dvh-18rem))] min-h-48 flex-col rounded-lg p-2 transition-colors duration-150', cards.length ? 'min-w-60 max-w-80 flex-1 md:min-w-52' : 'w-28 flex-none', over === stage && 'bg-primary-soft ring-primary/40 ring-2')}
                >
                  <h3 className="mb-2 flex flex-none justify-between gap-1 px-1 text-xs font-medium">
                    {stageLabel(stage)} <span className="num text-muted-foreground">{cards.length}</span>
                  </h3>
                  {stage === 'CONFIRMING' && canConfirm ? (
                    <Button size="sm" className="mb-2 w-full flex-none" onClick={() => setConfirming(cards.map((c) => c.id))}>{t('Xác nhận lần lượt')}</Button>
                  ) : null}
                  <ul className="-mx-1 min-h-0 flex-1 space-y-1.5 overflow-y-auto px-1">
                    {cards.map((card) => (
                      <li
                        key={card.id}
                        draggable={canMove && PIPELINE.includes(card.stage) && card.stage !== 'HIRED'}
                        onDragStart={(e) => e.dataTransfer.setData('application/json', JSON.stringify({ id: card.id, from: stage }))}
                        onClick={() => navigate(`/tuyen-dung/ho-so/${card.id}`)}
                        className="bg-card hover:border-primary/40 cursor-pointer rounded-lg border p-2.5 shadow-xs transition-colors duration-150"
                      >
                        <div className="flex items-start gap-2">
                          <span className="bg-muted text-muted-foreground flex size-7 flex-none items-center justify-center rounded-full text-xs font-medium">{initials(card.fullName)}</span>
                          <div className="min-w-0 flex-1">
                            <div className="line-clamp-2 font-medium">{card.fullName}</div>
                            {showJob ? <div className="text-muted-foreground truncate text-xs" title={card.jobTitle}>{card.jobTitle}</div> : null}
                          </div>
                          {menu(card)}
                        </div>
                        <CardTags card={card} />
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
          {ended.length ? (
            <Panel
              title={t('Đã kết thúc ({n})', { n: ended.length })}
              className="mt-3"
              actions={
                <Button variant="ghost" size="sm" aria-expanded={showEnded} onClick={() => setShowEnded(!showEnded)}>
                  {showEnded ? t('Thu gọn') : t('Xem')}
                  <ChevronDown className={cn('transition-transform duration-150', showEnded && 'rotate-180')} />
                </Button>
              }
            >
              {showEnded ? (
                <ul className="divide-rule divide-y">
                  {ended.map((card) => (
                    <li key={card.id} className="flex items-center justify-between gap-2 py-2">
                      <Link className="min-w-0 truncate hover:underline" to={`/tuyen-dung/ho-so/${card.id}`}>
                        {card.fullName}
                        {showJob ? <span className="text-muted-foreground">, {card.jobTitle}</span> : null}
                      </Link>
                      <StatusBadge code={card.stage} label={stageLabel(card.stage)} />
                    </li>
                  ))}
                </ul>
              ) : null}
            </Panel>
          ) : null}
        </>
      ) : null}
      {confirming ? <ConfirmQueue ids={confirming} onClose={() => setConfirming(null)} /> : null}
      <ConsiderDialog open={pending?.kind === 'consider'} onClose={close} busy={move.isPending} onConfirm={() => pending?.kind === 'consider' && move.mutate({ id: pending.id, to: 'OFFER' })} />
      <HireDialog open={pending?.kind === 'hire'} onClose={close} busy={move.isPending} onSubmit={(reason) => pending?.kind === 'hire' && move.mutate({ id: pending.id, to: 'HIRED', reason })} />
      <ReasonDialog open={pending?.kind === 'back'} onOpenChange={close} title={t('Lùi giai đoạn')} submitLabel={t('Lùi')} busy={move.isPending} onSubmit={(reason) => pending?.kind === 'back' && move.mutate({ id: pending.id, to: pending.to, reason })} />
      <FormDialog
        open={pending?.kind === 'REJECTED'}
        onOpenChange={close}
        title={t('Đánh dấu không trúng tuyển')}
        submitLabel={t('Không trúng tuyển')}
        danger
        busy={conclude.isPending}
        fields={[{ name: 'reason', label: t('Lý do'), type: 'select', required: true, options: rejectReasons }, { name: 'note', label: t('Ghi chú'), type: 'textarea' }]}
        onSubmit={(v) => pending && conclude.mutate({ id: pending.id, stage: 'REJECTED', reason: v.reason, note: v.note })}
      />
      <ReasonDialog open={pending?.kind === 'WITHDRAWN'} onOpenChange={close} title={t('Ứng viên rút hồ sơ')} danger busy={conclude.isPending} onSubmit={(reason) => pending && conclude.mutate({ id: pending.id, stage: 'WITHDRAWN', reason })} />
    </>
  );
}
