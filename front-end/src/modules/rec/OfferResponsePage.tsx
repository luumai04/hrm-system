import { CheckCircle2, XCircle } from 'lucide-react';
import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { language, t } from '@i18n';
import { KeyValues, LoadingRows } from '@/components/data/page';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { api } from '@/lib/api';
import { fmtDate, fmtDateTime, fmtNumber } from '@/lib/format';
import { useAction, useFetch } from '@/lib/hooks';

interface PublicOffer {
  company: string;
  candidate: string;
  jobTitle: string;
  startDate: string;
  contractType: string;
  workplace: string | null;
  salary: number | null;
  probationSalary: number | null;
  deadline: string;
  note: string | null;
  status: 'SENT' | 'ACCEPTED' | 'DECLINED' | 'EXPIRED' | 'CANCELLED';
  respondedAt: string | null;
}

const DONE: Record<Exclude<PublicOffer['status'], 'SENT'>, string> = {
  ACCEPTED: t('Bạn đã nhận việc. Bộ phận nhân sự sẽ liên hệ để hướng dẫn ngày đầu đi làm.'),
  DECLINED: t('Bạn đã từ chối thư mời này. Cảm ơn bạn đã dành thời gian cho chúng tôi.'),
  EXPIRED: t('Thư mời đã hết hạn phản hồi. Vui lòng liên hệ bộ phận nhân sự nếu bạn vẫn quan tâm.'),
  CANCELLED: t('Thư mời này đã được công ty hủy.'),
};

const money = (value: number | null) => (value ? t('{value} đ/tháng (gross)', { value: fmtNumber(value, 0) }) : null);

// Tiếng Anh viết chữ tháng như trong thư, để 08/01 không bị đọc thành ngày 1 tháng 8.
const longDate = (date: string) =>
  language() === 'en' ? new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : fmtDate(date);

// REC-06: ứng viên mở link trong thư mời nhận việc trên điện thoại, không cần tài khoản.
export function OfferResponsePage() {
  const { token } = useParams();
  const [note, setNote] = useState('');
  const query = useFetch<PublicOffer>(`/public/offers/${token}`);
  const respond = useAction((accept: boolean) => api.post(`/public/offers/${token}/respond`, { accept, note: note || null }), { refresh: '/public' });
  const offer = query.data;

  return (
    <main className="bg-background flex min-h-dvh items-start justify-center px-4 py-10 sm:items-center">
      <section className="bg-card w-full max-w-lg space-y-5 rounded-2xl border p-6 shadow-sm">
        {query.isLoading ? <LoadingRows rows={4} /> : null}
        {query.error ? <p className="tone-bad rounded-lg px-3 py-2">{t('Đường dẫn không đúng hoặc thư mời không còn. Vui lòng kiểm tra lại email.')}</p> : null}
        {offer ? (
          <>
            <header className="space-y-1">
              <p className="text-muted-foreground text-sm">{offer.company}</p>
              <h1 className="text-xl">{t('Thư mời nhận việc')}</h1>
              <p>{t('Chào {candidate}, chúng tôi mời bạn nhận vị trí', { candidate: offer.candidate })} <b>{offer.jobTitle}</b>.</p>
            </header>
            <KeyValues
              items={[
                { label: t('Ngày vào làm'), value: longDate(offer.startDate) },
                { label: t('Hợp đồng đầu tiên'), value: t(offer.contractType) },
                { label: t('Lương chính thức'), value: money(offer.salary) },
                ...(offer.probationSalary ? [{ label: t('Lương thử việc'), value: money(offer.probationSalary) }] : []),
                { label: t('Nơi làm việc'), value: offer.workplace },
                { label: t('Hạn phản hồi'), value: longDate(offer.deadline) },
              ]}
            />
            {offer.note ? <p className="bg-muted rounded-lg px-3 py-2 text-sm whitespace-pre-line">{offer.note}</p> : null}
            {offer.status === 'SENT' ? (
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <Label htmlFor="offer-note">{t('Lời nhắn cho công ty (không bắt buộc)')}</Label>
                  <Textarea id="offer-note" rows={3} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} />
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  <Button size="lg" variant="outline" disabled={respond.isPending} onClick={() => respond.mutate(false)}><XCircle />{t('Từ chối@@thu-moi')}</Button>
                  <Button size="lg" disabled={respond.isPending} onClick={() => respond.mutate(true)}><CheckCircle2 />{t('Nhận việc@@thu-moi')}</Button>
                </div>
              </div>
            ) : (
              <p className={offer.status === 'ACCEPTED' ? 'tone-good rounded-lg px-3 py-2' : 'bg-muted rounded-lg px-3 py-2'}>
                {DONE[offer.status]}
                {offer.respondedAt ? <span className="text-muted-foreground block text-xs">{t('Phản hồi lúc {respondedAt}', { respondedAt: fmtDateTime(offer.respondedAt) })}</span> : null}
              </p>
            )}
          </>
        ) : null}
      </section>
    </main>
  );
}
