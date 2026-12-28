import { BellRing, CalendarClock, CheckCircle2, MessageSquareWarning, UserCheck } from 'lucide-react';
import { useState } from 'react';
import { t } from '@i18n';
import { FormDialog, type FormValues } from '@/components/data/form';
import { DataBlock, KpiStrip, StatusBadge } from '@/components/data/page';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { api } from '@/lib/api';
import { fmtDate, fmtDateTime, fmtDay, fmtMonth, fmtNumber, shiftDate, todayText } from '@/lib/format';
import { useAction, useFetch } from '@/lib/hooks';
import type { Tone } from '@/lib/labels';
import { cn } from '@/lib/utils';

// ATT-06: xác nhận bảng công. HR mở đợt sau khi kỳ kết thúc; nhân viên xác nhận hoặc báo ngày sai; quá hạn coi như đồng ý.
export interface ConfirmPeriod {
  id: number;
  startDate: string;
  endDate: string;
  status: 'OPEN' | 'CLOSED';
  confirmDeadline: string | null;
  confirmOpenedAt: string | null;
}

interface Feedback {
  id: number;
  dates: string[];
  content: string;
  status: 'OPEN' | 'RESOLVED';
  reply: string | null;
  resolvedBy: string | null;
  resolvedAt: string | null;
  createdAt: string;
}

type Status = 'CONFIRMED' | 'FEEDBACK' | 'WAITING' | 'AUTO';
const STATUSES: Record<Status, { label: string; tone: Tone }> = {
  CONFIRMED: { label: t('Đã xác nhận'), tone: 'good' },
  FEEDBACK: { label: t('Báo sai, chờ HR'), tone: 'bad' },
  WAITING: { label: t('Chưa xác nhận'), tone: 'warn' },
  AUTO: { label: t('Quá hạn, coi như đồng ý'), tone: 'none' },
};
const ORDER: Status[] = ['FEEDBACK', 'WAITING', 'AUTO', 'CONFIRMED'];

interface Progress {
  period: ConfirmPeriod;
  opened: boolean;
  windowOpen: boolean;
  deadline: string | null;
  total: number;
  counts: Record<Status, number>;
  openFeedback: number;
  rows: { employeeId: number; code: string; fullName: string; departmentName: string; standard: number; actual: number; confirmedAt: string | null; feedback: Feedback[]; status: Status }[];
}

interface Mine {
  period: ConfirmPeriod;
  deadline: string;
  windowOpen: boolean;
  status: Status;
  confirmedAt: string | null;
  feedback: Feedback[];
  summary: { standard: number; actual: number; lateCount: number; earlyCount: number; missing: number; absent: number; paidLeave: number; unpaidLeave: number };
}

const REFRESH = ['/att', '/home'];
const periodName = (p: { startDate: string }) => fmtMonth(p.startDate).replace(t('Tháng'), t('kỳ'));

function DateChips({ dates, onPick }: { dates: string[]; onPick?: (date: string) => void }) {
  return (
    <span className="inline-flex flex-wrap gap-1">
      {dates.map((date) =>
        onPick ? (
          <button key={date} type="button" onClick={() => onPick(date)} className="num bg-muted hover:bg-accent rounded px-1.5 py-0.5 text-xs font-medium underline-offset-2 hover:underline">
            {fmtDay(date)}
          </button>
        ) : (
          <span key={date} className="num bg-muted rounded px-1.5 py-0.5 text-xs">{fmtDay(date)}</span>
        ),
      )}
    </span>
  );
}

function FeedbackItem({ item, onPick, onResolve }: { item: Feedback; onPick?: (date: string) => void; onResolve?: () => void }) {
  return (
    <div className="space-y-1 rounded-md border px-3 py-2">
      <div className="flex flex-wrap items-center gap-2">
        <DateChips dates={item.dates} onPick={onPick} />
        <StatusBadge label={item.status === 'OPEN' ? t('Chờ HR xử lý') : t('Đã xử lý')} tone={item.status === 'OPEN' ? 'warn' : 'good'} />
        <span className="num text-muted-foreground text-xs">{fmtDateTime(item.createdAt)}</span>
        {onResolve && item.status === 'OPEN' ? <Button size="sm" className="ml-auto" onClick={onResolve}>{t('Xử lý')}</Button> : null}
      </div>
      <p>{item.content}</p>
      {item.reply ? <p className="text-muted-foreground text-xs">{t('HR ({resolvedBy}): {reply}', { resolvedBy: item.resolvedBy, reply: item.reply })}</p> : null}
    </div>
  );
}

// Nhân viên: khối đầu trang Công của tôi cho từng kỳ đang mở xác nhận.
export function MyConfirmation({ onPickDay, onShowPeriod }: { onPickDay: (date: string) => void; onShowPeriod: (date: string) => void }) {
  const query = useFetch<Mine[]>('/att/confirmation/mine');
  const [reporting, setReporting] = useState<Mine | null>(null);
  const confirm = useAction((periodId: number) => api.post(`/att/periods/${periodId}/confirm`), { refresh: REFRESH, success: t('Đã xác nhận bảng công.') });
  const report = useAction((values: FormValues) => api.post(`/att/periods/${reporting?.period.id}/feedback`, values), {
    refresh: REFRESH,
    success: t('Đã gửi HR. Nếu sai do thiếu lượt chấm, bấm vào ngày để gửi đơn điều chỉnh.'),
    onDone: () => setReporting(null),
  });
  if (!query.data?.length) return null;
  return (
    <>
      {query.data.map((item) => {
        const tone = item.status === 'CONFIRMED' ? 'tone-good' : item.status === 'AUTO' ? 'bg-muted' : item.status === 'FEEDBACK' ? 'tone-bad' : 'tone-warn';
        return (
          <section key={item.period.id} className={cn('space-y-3 rounded-xl px-4 py-3', tone)}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 space-y-0.5">
                <h2 className="text-foreground">{t('Xác nhận bảng công {period}', { period: periodName(item.period) })}</h2>
                <p className="text-foreground/80 text-xs">
                  {t('{startDate} – {endDate} · Hạn {deadline}', { startDate: fmtDate(item.period.startDate), endDate: fmtDate(item.period.endDate), deadline: fmtDate(item.deadline) })}
                </p>
                <p className="text-foreground">
                  {t('Công thực tế')} <b className="num">{fmtNumber(item.summary.actual)}</b> {t('/ {standard} công chuẩn · đi muộn', { standard: fmtNumber(item.summary.standard) })} <b className="num">{item.summary.lateCount}</b> {t('· thiếu chấm công')}
                  <b className="num">{item.summary.missing}</b> {t('ca · vắng')} <b className="num">{item.summary.absent}</b> {t('ca')}
                </p>
              </div>
              <StatusBadge label={STATUSES[item.status].label} tone={STATUSES[item.status].tone} />
            </div>
            {item.feedback.length ? (
              <div className="bg-card text-foreground space-y-2 rounded-lg p-2">
                {item.feedback.map((f) => <FeedbackItem key={f.id} item={f} onPick={onPickDay} />)}
              </div>
            ) : null}
            {item.status === 'CONFIRMED' ? <p className="text-foreground text-xs">{t('Bạn đã xác nhận lúc')} <span className="num">{fmtDateTime(item.confirmedAt)}</span>.</p> : null}
            {item.status === 'AUTO' ? <p className="text-foreground text-xs">{t('Đã hết hạn xác nhận nên bảng công được coi như bạn đồng ý.')}</p> : null}
            {item.windowOpen && item.status !== 'CONFIRMED' ? (
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" className="bg-card" onClick={() => onShowPeriod(item.period.startDate)}>{t('Xem kỳ này')}</Button>
                {item.status === 'WAITING' ? <Button size="sm" variant="outline" className="bg-card" onClick={() => setReporting(item)}>{t('Báo ngày sai')}</Button> : null}
                <Button size="sm" disabled={item.status === 'FEEDBACK' || confirm.isPending} title={item.status === 'FEEDBACK' ? t('Chờ HR xử lý phản hồi rồi xác nhận') : undefined} onClick={() => confirm.mutate(item.period.id)}>
                  <CheckCircle2 />
                  {t('Xác nhận đúng')}
                </Button>
              </div>
            ) : null}
          </section>
        );
      })}
      <FormDialog
        open={Boolean(reporting)}
        onOpenChange={(open) => !open && setReporting(null)}
        title={t('Báo sai bảng công {period}', { period: reporting ? periodName(reporting.period) : '' })}
        description={t('Ngày thiếu lượt chấm thì bạn gửi thêm đơn điều chỉnh.')}
        fields={[
          { name: 'dates', label: t('Ngày bị sai'), type: 'dates', required: true },
          { name: 'content', label: t('Nội dung'), type: 'textarea', required: true, placeholder: t('Ví dụ: ngày 05/11 em có chấm ra lúc 12:00 nhưng không thấy') },
        ]}
        initial={{ dates: [] }}
        submitLabel={t('Gửi HR')}
        busy={report.isPending}
        onSubmit={(values) => report.mutate(values)}
      />
    </>
  );
}

// HR: mở đợt, theo dõi ai đã xác nhận, nhắc, xử lý phản hồi.
export function ConfirmationReview({ period, open, onOpenChange, onPickDay }: { period: ConfirmPeriod; open: boolean; onOpenChange: (open: boolean) => void; onPickDay: (employeeId: number, date: string) => void }) {
  const [opening, setOpening] = useState(false);
  const [resolving, setResolving] = useState<Feedback | null>(null);
  const query = useFetch<Progress>(open ? `/att/periods/${period.id}/confirmation` : null);
  const start = useAction((values: FormValues) => api.post(`/att/periods/${period.id}/confirmation`, values), { refresh: REFRESH, success: t('Đã mở xác nhận và báo cho nhân viên.'), onDone: () => setOpening(false) });
  const remind = useAction(() => api.post<{ count: number }>(`/att/periods/${period.id}/confirmation/remind`), { refresh: REFRESH, success: t('Đã gửi nhắc.') });
  const resolve = useAction((values: FormValues) => api.post(`/att/feedback/${resolving?.id}/resolve`, values), { refresh: REFRESH, success: t('Đã trả lời nhân viên.'), onDone: () => setResolving(null) });
  const ended = period.endDate < todayText();

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>{t('Xác nhận bảng công {period}', { period: periodName(period) })}</DialogTitle>
            <DialogDescription>
              {fmtDate(period.startDate)} – {fmtDate(period.endDate)}.
              {period.confirmDeadline ? t(' Hạn xác nhận {confirmDeadline}; quá hạn mà chưa xác nhận thì coi như đồng ý.', { confirmDeadline: fmtDate(period.confirmDeadline) }) : t(' Mở xác nhận để nhân viên tự kiểm tra công trước khi chốt kỳ.')}
            </DialogDescription>
          </DialogHeader>
          <DataBlock query={query} rows={4}>
            {(data) =>
              !data.opened ? (
                <div className="space-y-3">
                  <p>{ended ? t('{total} người có lịch làm việc trong kỳ sẽ nhận thông báo.', { total: data.total }) : t('Kỳ công chưa kết thúc, chỉ mở xác nhận được từ ngày sau ngày cuối kỳ.')}</p>
                  <Button disabled={!ended || period.status !== 'OPEN'} onClick={() => setOpening(true)}>{t('Mở xác nhận')}</Button>
                </div>
              ) : (
                <div className="space-y-4">
                  <KpiStrip
                    items={[
                      { label: t('Đã xác nhận'), value: `${data.counts.CONFIRMED}/${data.total}`, icon: UserCheck, tone: 'good' },
                      { label: t('Báo sai, chờ xử lý'), value: data.counts.FEEDBACK, icon: MessageSquareWarning, tone: 'bad' },
                      { label: data.windowOpen ? t('Chưa xác nhận') : t('Coi như đồng ý'), value: data.windowOpen ? data.counts.WAITING : data.counts.AUTO, icon: CalendarClock, tone: 'warn' },
                    ]}
                  />
                  {period.status === 'OPEN' ? (
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" variant="outline" onClick={() => setOpening(true)}>{t('Đổi hạn')}</Button>
                      {data.windowOpen && data.counts.WAITING ? (
                        <Button size="sm" variant="outline" disabled={remind.isPending} onClick={() => remind.mutate()}>
                          <BellRing />
                          {remind.data ? t('Đã nhắc {count} người', { count: remind.data.count }) : t('Nhắc {WAITING} người chưa xác nhận', { WAITING: data.counts.WAITING })}
                        </Button>
                      ) : null}
                    </div>
                  ) : null}
                  <ul className="divide-rule divide-y">
                    {[...data.rows]
                      .sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status))
                      .map((r) => (
                        <li key={r.employeeId} className="space-y-2 py-2">
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                            <span className="font-medium">{r.fullName}</span>
                            <span className="code text-muted-foreground text-xs">{r.code}</span>
                            <span className="text-muted-foreground text-xs">{r.departmentName}</span>
                            <span className="num text-muted-foreground text-xs">{t('{actual}/{standard} công', { actual: fmtNumber(r.actual), standard: fmtNumber(r.standard) })}</span>
                            <span className="ml-auto"><StatusBadge label={STATUSES[r.status].label} tone={STATUSES[r.status].tone} /></span>
                          </div>
                          {r.feedback.map((f) => <FeedbackItem key={f.id} item={f} onPick={(date) => onPickDay(r.employeeId, date)} onResolve={() => setResolving(f)} />)}
                        </li>
                      ))}
                  </ul>
                </div>
              )
            }
          </DataBlock>
        </DialogContent>
      </Dialog>
      <FormDialog
        open={opening}
        onOpenChange={setOpening}
        title={period.confirmOpenedAt ? t('Đổi hạn xác nhận') : t('Mở xác nhận bảng công')}
        description={period.confirmOpenedAt ? t('Người chưa xác nhận sẽ nhận thông báo hạn mới.') : t('Mỗi người có lịch trong kỳ nhận thông báo và tự kiểm tra công của mình.')}
        fields={[{ name: 'deadline', label: t('Hạn xác nhận'), type: 'date', required: true }]}
        initial={{ deadline: period.confirmDeadline ?? shiftDate(todayText(), 3) }}
        submitLabel={period.confirmOpenedAt ? t('Lưu hạn mới') : t('Mở và báo nhân viên')}
        busy={start.isPending}
        onSubmit={(values) => start.mutate(values)}
      />
      <FormDialog
        open={Boolean(resolving)}
        onOpenChange={(next) => !next && setResolving(null)}
        title={t('Xử lý phản hồi bảng công')}
        fields={[{ name: 'reply', label: t('Trả lời nhân viên'), type: 'textarea', required: true, placeholder: t('Ví dụ: đã điều chỉnh lượt ra ca sáng 05/11') }]}
        submitLabel={t('Đánh dấu đã xử lý')}
        busy={resolve.isPending}
        onSubmit={(values) => resolve.mutate(values)}
      />
    </>
  );
}
