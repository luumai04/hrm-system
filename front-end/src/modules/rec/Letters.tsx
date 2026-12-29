import { Copy, Download, Send } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { t, type Language } from '@i18n';
import { FormDialog, ReasonDialog, type Field, type FormValues } from '@/components/data/form';
import { DataBlock, Panel, StatusBadge } from '@/components/data/page';
import { LANGUAGE_OPTIONS } from '@/components/shell/language';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { api } from '@/lib/api';
import { fmtDate, fmtDateTime, fmtNumber, shiftDate, todayText } from '@/lib/format';
import { useAction, useFetch } from '@/lib/hooks';
import { CONTRACT_TYPES, toOptions, type Tone } from '@/lib/labels';

// REC-06: HR xem thư dựng từ mẫu (Cấu hình / Tuyển dụng), sửa nếu cần rồi gửi.
interface Letter {
  to: string;
  subject: string;
  body: string;
}

const LANGUAGE_FIELD: Field = { name: 'language', label: t('Ngôn ngữ thư'), type: 'select', required: true, options: LANGUAGE_OPTIONS };

// Đổi ngôn ngữ thì dựng lại thư từ mẫu của ngôn ngữ đó; giữ thư cũ trên màn hình trong lúc chờ.
function useLetter(path: string | null) {
  const [language, setLanguage] = useState<Language>('vi');
  const preview = useFetch<Letter>(path, { language });
  const [letter, setLetter] = useState<Letter>();
  useEffect(() => {
    if (preview.data) setLetter(preview.data);
  }, [preview.data]);
  return { letter, setLanguage, loading: preview.isFetching, error: preview.error };
}

function LetterDialog({ open, title, letter, busy, onClose, onSend, onLanguage, submitLabel = t('Gửi thư'), note = t('Sửa trực tiếp nội dung nếu cần.') }: { open: boolean; title: string; letter: Letter | undefined; busy: boolean; onClose: () => void; onSend: (v: FormValues) => void; onLanguage?: (v: Language) => void; submitLabel?: string; note?: string }) {
  // Giữ một tham chiếu cho mỗi thư, để vẽ lại không đè chữ HR đang sửa.
  const patch = useMemo(() => (letter ? { subject: letter.subject, body: letter.body } : null), [letter]);
  return (
    <FormDialog
      open={open && Boolean(letter)}
      onOpenChange={(next) => !next && onClose()}
      title={title}
      description={letter ? t('Gửi tới {to}. {note}', { to: letter.to, note }) : undefined}
      wide
      submitLabel={submitLabel}
      busy={busy}
      initial={letter ? { ...(onLanguage ? { language: 'vi' } : {}), subject: letter.subject, body: letter.body } : undefined}
      patch={patch}
      onChange={(v) => v.language && onLanguage?.(v.language as Language)}
      fields={[
        ...(onLanguage ? [LANGUAGE_FIELD] : []),
        { name: 'subject', label: t('Tiêu đề'), required: true, full: true },
        { name: 'body', label: t('Nội dung'), type: 'textarea', required: true, full: true, rows: 14 },
      ]}
      onSubmit={onSend}
    />
  );
}

// Chưa cấu hình email: thư nằm ở hộp thư chờ, HR chuyển tay (giống mật khẩu tạm ở CORE).
function ManualSend({ open, onClose, link, ics }: { open: boolean; onClose: () => void; link?: string; ics?: string }) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t('Chưa cấu hình email gửi đi')}</DialogTitle>
          <DialogDescription>{t('Thư đã được lưu nhưng chưa gửi tới ứng viên. Hãy gửi tay nội dung thư')}{link ? t(' kèm đường dẫn dưới đây') : t(' và tệp lịch hẹn')}.</DialogDescription>
        </DialogHeader>
        {link ? (
          <div className="flex gap-2">
            <Input readOnly value={link} aria-label={t('Đường dẫn phản hồi')} className="code text-xs" />
            <Button variant="outline" size="icon" aria-label={t('Sao chép đường dẫn')} onClick={() => navigator.clipboard.writeText(link).then(() => toast.success(t('Đã sao chép đường dẫn.')))}><Copy /></Button>
          </div>
        ) : null}
        {ics ? (
          <Button variant="outline" asChild>
            <a href={`data:text/calendar;charset=utf-8,${encodeURIComponent(ics)}`} download="lich-phong-van.ics"><Download />{t('Tải lịch hẹn .ics')}</a>
          </Button>
        ) : null}
        <DialogFooter>
          <Button onClick={onClose}>{t('Đã ghi lại')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// Thư mời phỏng vấn: mở từ dòng của vòng hoặc ngay sau khi tạo lịch (HR vẫn xem thư trước khi gửi).
export function InviteDialog({ interviewId, onClose }: { interviewId: number; onClose: () => void }) {
  const [open, setOpen] = useState(true);
  const [manual, setManual] = useState<{ ics?: string } | null>(null);
  const preview = useLetter(open ? `/rec/interviews/${interviewId}/invite/preview` : null);
  const send = useAction((v: FormValues) => api.post<{ mailLive: boolean; ics?: string }>(`/rec/interviews/${interviewId}/invite`, v), {
    refresh: '/rec',
    success: t('Đã gửi thư mời phỏng vấn.'),
    onDone: (r: { mailLive: boolean; ics?: string }) => {
      setOpen(false);
      if (r.mailLive) onClose();
      else setManual({ ics: r.ics });
    },
  });
  // Lỗi dựng thư (vd. chưa có email ứng viên) báo một lần rồi đóng.
  useEffect(() => {
    if (!preview.error) return;
    toast.error(preview.error.message);
    onClose();
  }, [preview.error]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <LetterDialog open={open} title={t('Thư mời phỏng vấn')} letter={preview.letter} busy={send.isPending || preview.loading} onLanguage={preview.setLanguage} onClose={onClose} onSend={(v) => send.mutate(v)} />
      <ManualSend open={Boolean(manual)} ics={manual?.ics} onClose={onClose} />
    </>
  );
}

// Chốt 17/12/2026: HR xem thư dựng từ mẫu rồi mới gửi; thư không kèm điểm AI.
export function RejectionDialog({ applicationId, onClose }: { applicationId: number; onClose: () => void }) {
  const preview = useLetter(`/rec/applications/${applicationId}/rejection/preview`);
  const [manual, setManual] = useState(false);
  const send = useAction((v: FormValues) => api.post<{ mailLive: boolean }>(`/rec/applications/${applicationId}/rejection`, v), {
    refresh: '/rec',
    success: t('Đã ghi nhận email từ chối.'),
    onDone: (r: { mailLive: boolean }) => (r.mailLive ? onClose() : setManual(true)),
  });
  useEffect(() => {
    if (!preview.error) return;
    toast.error(preview.error.message);
    onClose();
  }, [preview.error]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <LetterDialog open={!manual} title={t('Email từ chối')} letter={preview.letter} busy={send.isPending || preview.loading} onLanguage={preview.setLanguage} onClose={onClose} onSend={(v) => send.mutate(v)} />
      <ManualSend open={manual} onClose={onClose} />
    </>
  );
}

interface Offer {
  id: number;
  startDate: string;
  contractType: string;
  workplace: string | null;
  deadline: string;
  salary: number | null;
  probationSalary: number | null;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'SENT' | 'ACCEPTED' | 'DECLINED' | 'EXPIRED' | 'CANCELLED';
  decisionReason: string | null;
  responseNote: string | null;
  respondedAt: string | null;
  draftedBy: string | null;
  sentBy: string | null;
  sentAt: string | null;
  createdAt: string;
  canDecide: boolean;
  approvers: string[];
}

const OFFER_STATUS: Record<Offer['status'], { label: string; tone: Tone }> = {
  PENDING: { label: t('Chờ duyệt'), tone: 'warn' },
  APPROVED: { label: t('Đã duyệt, chờ gửi'), tone: 'info' },
  REJECTED: { label: t('Bị trả lại'), tone: 'bad' },
  SENT: { label: t('Chờ ứng viên phản hồi'), tone: 'warn' },
  ACCEPTED: { label: t('Đã nhận việc'), tone: 'good' },
  DECLINED: { label: t('Đã từ chối'), tone: 'bad' },
  EXPIRED: { label: t('Hết hạn'), tone: 'none' },
  CANCELLED: { label: t('Đã hủy'), tone: 'none' },
};
const ACTIVE: Offer['status'][] = ['PENDING', 'APPROVED', 'SENT'];

const money = (value: number) => t('{value} đ/tháng', { value: fmtNumber(value, 0) });

// Thư mời nhận việc của một hồ sơ: soạn khi ở Đề nghị, người duyệt duyệt ngay tại đây, HR gửi thư đã duyệt.
export function OfferPanel({ applicationId, stage, canEdit, defaultWorkplace }: { applicationId: number; stage: string; canEdit: boolean; defaultWorkplace: string | null }) {
  const query = useFetch<Offer[]>(`/rec/applications/${applicationId}/offers`);
  const [step, setStep] = useState<'form' | 'letter' | null>(null);
  const [input, setInput] = useState<FormValues>({});
  const [letter, setLetter] = useState<Letter>();
  const [link, setLink] = useState<string>();
  const [returning, setReturning] = useState<number | null>(null);
  const refresh = ['/rec', '/home'];
  const preview = useAction((v: FormValues) => api.post<Letter>(`/rec/applications/${applicationId}/offers/preview`, v), {
    onDone: (r: Letter) => {
      setLetter(r);
      setStep('letter');
    },
  });
  const submit = useAction((v: FormValues) => api.post(`/rec/applications/${applicationId}/offers`, { ...input, ...v }), {
    refresh,
    success: t('Đã gửi duyệt thư mời.'),
    onDone: () => setStep(null),
  });
  const approve = useAction((id: number) => api.post(`/rec/offers/${id}/approve`), { refresh, success: t('Đã duyệt thư mời.') });
  const reject = useAction(({ id, reason }: { id: number; reason: string }) => api.post(`/rec/offers/${id}/reject`, { reason }), { refresh, success: t('Đã trả lại thư mời.'), onDone: () => setReturning(null) });
  const send = useAction((id: number) => api.post<{ link?: string }>(`/rec/offers/${id}/send`), {
    refresh,
    success: t('Đã gửi thư mời nhận việc.'),
    onDone: (r: { link?: string }) => setLink(r.link),
  });
  const cancel = useAction((id: number) => api.post(`/rec/offers/${id}/cancel`), { refresh, success: t('Đã hủy thư mời.') });
  const offers = query.data ?? [];
  if (stage !== 'OFFER' && !offers.length) return null;
  const active = offers.some((o) => ACTIVE.includes(o.status));

  return (
    <Panel title={t('Thư mời nhận việc')} actions={canEdit && stage === 'OFFER' && !active ? <Button size="sm" onClick={() => setStep('form')}><Send />{t('Soạn thư mời nhận việc')}</Button> : null}>
      <DataBlock query={query} rows={2}>
        {(rows) =>
          rows.length ? (
            <ul className="divide-rule divide-y text-sm">
              {rows.map((o) => (
                <li key={o.id} className="space-y-1 py-2 first:pt-0">
                  <StatusBadge label={OFFER_STATUS[o.status].label} tone={OFFER_STATUS[o.status].tone} />
                  <p>
                    {t('Nhận việc')} <span className="num font-medium">{fmtDate(o.startDate)}</span>, {CONTRACT_TYPES[o.contractType]}
                  </p>
                  {o.salary ? (
                    <p>
                      {t('Lương')} <span className="num font-medium">{money(o.salary)}</span>
                      {o.probationSalary ? <>{t(', thử việc')} <span className="num">{money(o.probationSalary)}</span></> : null}
                    </p>
                  ) : null}
                  <p className="text-muted-foreground text-xs">
                    {o.sentAt ? t('Gửi {sentAt} bởi {sentBy}', { sentAt: fmtDateTime(o.sentAt), sentBy: o.sentBy }) : t('Soạn {createdAt}{x}', { createdAt: fmtDateTime(o.createdAt), x: o.draftedBy ? t(' bởi {draftedBy}', { draftedBy: o.draftedBy }) : '' })}{t('. Hạn phản hồi {deadline}.', { deadline: fmtDate(o.deadline) })}
                  </p>
                  {o.status === 'PENDING' && o.approvers.length ? <p className="text-muted-foreground text-xs">{t('Người duyệt: {approvers}', { approvers: o.approvers.join(t(', rồi ')) })}</p> : null}
                  {o.status === 'REJECTED' && o.decisionReason ? <p className="text-xs">{t('Lý do trả lại: {decisionReason}', { decisionReason: o.decisionReason })}</p> : null}
                  {o.respondedAt ? <p className="text-xs">{t('Ứng viên phản hồi {respondedAt}', { respondedAt: fmtDateTime(o.respondedAt) })}{o.responseNote ? `: ${o.responseNote}` : ''}</p> : null}
                  <div className="flex flex-wrap items-center gap-2 empty:hidden">
                    {o.canDecide ? (
                      <>
                        <Button size="sm" disabled={approve.isPending} onClick={() => approve.mutate(o.id)}>{t('Duyệt')}</Button>
                        <Button size="sm" variant="outline" onClick={() => setReturning(o.id)}>{t('Trả lại')}</Button>
                      </>
                    ) : null}
                    {canEdit && stage === 'OFFER' && o.status === 'APPROVED' ? <Button size="sm" disabled={send.isPending} onClick={() => send.mutate(o.id)}><Send />{t('Gửi cho ứng viên')}</Button> : null}
                    {canEdit && ACTIVE.includes(o.status) ? <Button size="sm" variant="ghost" onClick={() => cancel.mutate(o.id)}>{t('Hủy thư mời')}</Button> : null}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground text-sm">{t('Chưa có thư mời. Thư được duyệt rồi mới gửi; ứng viên nhận đường dẫn để bấm Nhận việc hoặc Từ chối.')}</p>
          )
        }
      </DataBlock>
      <FormDialog
        open={step === 'form'}
        onOpenChange={(next) => !next && setStep(null)}
        title={t('Thư mời nhận việc')}
        description={t('Lương là số gộp (gross) theo tháng, được ghi trong thư.')}
        submitLabel={t('Xem thư')}
        busy={preview.isPending}
        initial={{ language: 'vi', contractType: 'PROBATION', workplace: defaultWorkplace, deadline: shiftDate(todayText(), 3), startDate: shiftDate(todayText(), 10) }}
        fields={[
          { name: 'startDate', label: t('Ngày vào làm'), type: 'date', required: true },
          { name: 'contractType', label: t('Hợp đồng đầu tiên'), type: 'select', required: true, options: toOptions(CONTRACT_TYPES) },
          { name: 'salary', label: t('Lương chính thức (đồng/tháng)'), type: 'number', required: true },
          { name: 'probationSalary', label: t('Lương thử việc (đồng/tháng)'), type: 'number', required: true, when: (v) => v.contractType === 'PROBATION' },
          { name: 'workplace', label: t('Nơi làm việc') },
          { name: 'deadline', label: t('Hạn phản hồi'), type: 'date', required: true, help: t('Quá hạn chưa phản hồi thì thư tự hết hạn') },
          LANGUAGE_FIELD,
          { name: 'note', label: t('Ghi chú thêm trong thư'), type: 'textarea', placeholder: t('Ví dụ: mang theo CCCD và sổ BHXH ngày đầu đi làm') },
        ]}
        onSubmit={(v) => {
          // Đổi loại hợp đồng thì bỏ lương thử việc đã nhập ở ô đang ẩn.
          const next = { ...v, probationSalary: v.contractType === 'PROBATION' ? v.probationSalary : null };
          setInput(next);
          preview.mutate(next);
        }}
      />
      <LetterDialog open={step === 'letter'} title={t('Xem thư và gửi duyệt')} note={t('Thư chỉ gửi đi sau khi được duyệt.')} submitLabel={t('Gửi duyệt')} letter={letter} busy={submit.isPending} onClose={() => setStep(null)} onSend={(v) => submit.mutate(v)} />
      <ReasonDialog open={returning !== null} onOpenChange={(next) => !next && setReturning(null)} title={t('Trả lại thư mời')} submitLabel={t('Trả lại')} busy={reject.isPending} onSubmit={(reason) => returning !== null && reject.mutate({ id: returning, reason })} />
      <ManualSend open={Boolean(link)} link={link} onClose={() => setLink(undefined)} />
    </Panel>
  );
}
