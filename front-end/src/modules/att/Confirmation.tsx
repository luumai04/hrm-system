import { BellRing, CalendarClock, CheckCircle2, MessageSquareWarning, UserCheck } from 'lucide-react';
import { useState } from 'react';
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
  CONFIRMED: { label: 'Đã xác nhận', tone: 'good' },
  FEEDBACK: { label: 'Báo sai, chờ HR', tone: 'bad' },
  WAITING: { label: 'Chưa xác nhận', tone: 'warn' },
  AUTO: { label: 'Quá hạn, coi như đồng ý', tone: 'none' },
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
const periodName = (p: { startDate: string }) => fmtMonth(p.startDate).replace('Tháng', 'kỳ');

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
        <StatusBadge label={item.status === 'OPEN' ? 'Chờ HR xử lý' : 'Đã xử lý'} tone={item.status === 'OPEN' ? 'warn' : 'good'} />
        <span className="num text-muted-foreground text-xs">{fmtDateTime(item.createdAt)}</span>
        {onResolve && item.status === 'OPEN' ? <Button size="sm" className="ml-auto" onClick={onResolve}>Xử lý</Button> : null}
      </div>
      <p>{item.content}</p>
      {item.reply ? <p className="text-muted-foreground text-xs">HR ({item.resolvedBy}): {item.reply}</p> : null}
    </div>
  );
}

// Nhân viên: khối đầu trang Công của tôi cho từng kỳ đang mở xác nhận.
export function MyConfirmation({ onPickDay, onShowPeriod }: { onPickDay: (date: string) => void; onShowPeriod: (date: string) => void }) {
  const query = useFetch<Mine[]>('/att/confirmation/mine');
  const [reporting, setReporting] = useState<Mine | null>(null);
  const confirm = useAction((periodId: number) => api.post(`/att/periods/${periodId}/confirm`), { refresh: REFRESH, success: 'Đã xác nhận bảng công.' });
  const report = useAction((values: FormValues) => api.post(`/att/periods/${reporting?.period.id}/feedback`, values), {
    refresh: REFRESH,
    success: 'Đã gửi HR. Nếu sai do thiếu lượt chấm, bấm vào ngày để gửi đơn điều chỉnh.',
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
                <h2 className="text-foreground">Xác nhận bảng công {periodName(item.period)}</h2>
                <p className="text-foreground/80 text-xs">
                  {fmtDate(item.period.startDate)} – {fmtDate(item.period.endDate)} · Hạn {fmtDate(item.deadline)}
                </p>
                <p className="text-foreground">
                  Công thực tế <b className="num">{fmtNumber(item.summary.actual)}</b> / {fmtNumber(item.summary.standard)} công chuẩn · đi muộn <b className="num">{item.summary.lateCount}</b> · thiếu chấm công{' '}
                  <b className="num">{item.summary.missing}</b> ca · vắng <b className="num">{item.summary.absent}</b> ca
                </p>
              </div>
              <StatusBadge label={STATUSES[item.status].label} tone={STATUSES[item.status].tone} />
            </div>
            {item.feedback.length ? (
              <div className="bg-card text-foreground space-y-2 rounded-lg p-2">
                {item.feedback.map((f) => <FeedbackItem key={f.id} item={f} onPick={onPickDay} />)}
              </div>
            ) : null}
            {item.status === 'CONFIRMED' ? <p className="text-foreground text-xs">Bạn đã xác nhận lúc <span className="num">{fmtDateTime(item.confirmedAt)}</span>.</p> : null}
            {item.status === 'AUTO' ? <p className="text-foreground text-xs">Đã hết hạn xác nhận nên bảng công được coi như bạn đồng ý.</p> : null}
            {item.windowOpen && item.status !== 'CONFIRMED' ? (
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" className="bg-card" onClick={() => onShowPeriod(item.period.startDate)}>Xem kỳ này</Button>
                {item.status === 'WAITING' ? <Button size="sm" variant="outline" className="bg-card" onClick={() => setReporting(item)}>Báo ngày sai</Button> : null}
                <Button size="sm" disabled={item.status === 'FEEDBACK' || confirm.isPending} title={item.status === 'FEEDBACK' ? 'Chờ HR xử lý phản hồi rồi xác nhận' : undefined} onClick={() => confirm.mutate(item.period.id)}>
                  <CheckCircle2 />
                  Xác nhận đúng
                </Button>
              </div>
            ) : null}
          </section>
        );
      })}
      <FormDialog
        open={Boolean(reporting)}
        onOpenChange={(open) => !open && setReporting(null)}
        title={`Báo sai bảng công ${reporting ? periodName(reporting.period) : ''}`}
        description="Chọn các ngày bị sai và ghi rõ sai thế nào. HR sẽ kiểm tra và trả lời; ngày thiếu lượt chấm thì bạn gửi thêm đơn điều chỉnh."
        fields={[
          { name: 'dates', label: 'Ngày bị sai', type: 'dates', required: true },
          { name: 'content', label: 'Nội dung', type: 'textarea', required: true, placeholder: 'Ví dụ: ngày 05/11 em có chấm ra lúc 12:00 nhưng không thấy' },
        ]}
        initial={{ dates: [] }}
        submitLabel="Gửi HR"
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
  const start = useAction((values: FormValues) => api.post(`/att/periods/${period.id}/confirmation`, values), { refresh: REFRESH, success: 'Đã mở xác nhận và báo cho nhân viên.', onDone: () => setOpening(false) });
  const remind = useAction(() => api.post<{ count: number }>(`/att/periods/${period.id}/confirmation/remind`), { refresh: REFRESH, success: 'Đã gửi nhắc.' });
  const resolve = useAction((values: FormValues) => api.post(`/att/feedback/${resolving?.id}/resolve`, values), { refresh: REFRESH, success: 'Đã trả lời nhân viên.', onDone: () => setResolving(null) });
  const ended = period.endDate < todayText();

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Xác nhận bảng công {periodName(period)}</DialogTitle>
            <DialogDescription>
              {fmtDate(period.startDate)} – {fmtDate(period.endDate)}.
              {period.confirmDeadline ? ` Hạn xác nhận ${fmtDate(period.confirmDeadline)}; quá hạn mà chưa xác nhận thì coi như đồng ý.` : ' Mở xác nhận để nhân viên tự kiểm tra công trước khi chốt kỳ.'}
            </DialogDescription>
          </DialogHeader>
          <DataBlock query={query} rows={4}>
            {(data) =>
              !data.opened ? (
                <div className="space-y-3">
                  <p>{ended ? `${data.total} người có lịch làm việc trong kỳ sẽ nhận thông báo.` : 'Kỳ công chưa kết thúc, chỉ mở xác nhận được từ ngày sau ngày cuối kỳ.'}</p>
                  <Button disabled={!ended || period.status !== 'OPEN'} onClick={() => setOpening(true)}>Mở xác nhận</Button>
                </div>
              ) : (
                <div className="space-y-4">
                  <KpiStrip
                    items={[
                      { label: 'Đã xác nhận', value: `${data.counts.CONFIRMED}/${data.total}`, icon: UserCheck, tone: 'good' },
                      { label: 'Báo sai, chờ xử lý', value: data.counts.FEEDBACK, icon: MessageSquareWarning, tone: 'bad' },
                      { label: data.windowOpen ? 'Chưa xác nhận' : 'Coi như đồng ý', value: data.windowOpen ? data.counts.WAITING : data.counts.AUTO, icon: CalendarClock, tone: 'warn' },
                    ]}
                  />
                  {period.status === 'OPEN' ? (
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" variant="outline" onClick={() => setOpening(true)}>Đổi hạn</Button>
                      {data.windowOpen && data.counts.WAITING ? (
                        <Button size="sm" variant="outline" disabled={remind.isPending} onClick={() => remind.mutate()}>
                          <BellRing />
                          {remind.data ? `Đã nhắc ${remind.data.count} người` : `Nhắc ${data.counts.WAITING} người chưa xác nhận`}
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
                            <span className="num text-muted-foreground text-xs">{fmtNumber(r.actual)}/{fmtNumber(r.standard)} công</span>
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
        title={period.confirmOpenedAt ? 'Đổi hạn xác nhận' : 'Mở xác nhận bảng công'}
        description={period.confirmOpenedAt ? 'Người chưa xác nhận sẽ nhận thông báo hạn mới.' : 'Mỗi người có lịch trong kỳ nhận thông báo và tự kiểm tra công của mình.'}
        fields={[{ name: 'deadline', label: 'Hạn xác nhận', type: 'date', required: true }]}
        initial={{ deadline: period.confirmDeadline ?? shiftDate(todayText(), 3) }}
        submitLabel={period.confirmOpenedAt ? 'Lưu hạn mới' : 'Mở và báo nhân viên'}
        busy={start.isPending}
        onSubmit={(values) => start.mutate(values)}
      />
      <FormDialog
        open={Boolean(resolving)}
        onOpenChange={(next) => !next && setResolving(null)}
        title="Xử lý phản hồi bảng công"
        description="Sửa ô công hoặc điều chỉnh trực tiếp nếu cần (bấm vào ngày), rồi trả lời nhân viên."
        fields={[{ name: 'reply', label: 'Trả lời nhân viên', type: 'textarea', required: true, placeholder: 'Ví dụ: đã điều chỉnh lượt ra ca sáng 05/11' }]}
        submitLabel="Đánh dấu đã xử lý"
        busy={resolve.isPending}
        onSubmit={(values) => resolve.mutate(values)}
      />
    </>
  );
}
