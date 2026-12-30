import { FileText } from 'lucide-react';
import type { ReactNode } from 'react';
import { t } from '@i18n';
import { Dash, StatusBadge } from '@/components/data/page';
import { Button } from '@/components/ui/button';
import { fileUrl } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fmtDate } from '@/lib/format';
import { AiScore, OutcomeTag } from '../PipelineBoard';
import { InterviewScore } from './Evaluations';
import type { ApplicationDetail } from './types';
import { useSeesCards } from './useApplicationActions';

// Những thứ cần ở mọi giai đoạn, luôn thấy dù đang mở tab nào.
export function SummaryStrip({ app }: { app: ApplicationDetail }) {
  const { hasRole, actsAsHr } = useAuth();
  const seesAll = actsAsHr || hasRole('BOARD');
  const seesCards = useSeesCards();
  const cv = app.cvs[0];
  const since = app.history.filter((h) => h.toStage === app.stage).map((h) => h.at).sort().at(-1);
  const items: { label: string; value: ReactNode; wide?: boolean }[] = [
    { label: t('Giai đoạn'), value: <span className="flex flex-wrap items-center gap-1.5"><StatusBadge code={app.stage} /><OutcomeTag outcome={app.outcome} />{since ? <span className="text-muted-foreground text-xs font-normal">{t('từ {date}', { date: fmtDate(since.slice(0, 10)) })}</span> : null}</span>, wide: true },
    ...(seesCards
      ? [
          { label: t('Điểm AI'), value: app.aiHidden ? <span className="text-muted-foreground text-xs font-normal">{t('Hiện sau khi bạn nộp phiếu đánh giá phỏng vấn')}</span> : <AiScore score={app.aiScore} stale={app.aiStale} empty={t('Chưa có')} /> },
          { label: t('Điểm phỏng vấn'), value: <InterviewScore id={app.id} /> },
        ]
      : []),
    ...(seesAll
      ? [
          { label: 'Email', value: app.email ? <a className="break-all hover:underline" href={`mailto:${app.email}`}>{app.email}</a> : <Dash />, wide: true },
          { label: t('Số điện thoại'), value: app.phone ? <a className="num hover:underline" href={`tel:${app.phone}`}>{app.phone}</a> : <Dash /> },
        ]
      : []),
  ];
  return (
    <section className="bg-card mb-4 flex flex-wrap items-center gap-x-8 gap-y-3 rounded-xl border px-4 py-3 shadow-xs" aria-label={t('Tóm tắt hồ sơ')}>
      <dl className="grid flex-1 grid-cols-2 gap-x-8 gap-y-3 md:flex md:flex-wrap">
        {items.map((item) => (
          <div key={item.label} className={item.wide ? 'max-md:col-span-2' : undefined}>
            <dt className="text-muted-foreground text-xs">{item.label}</dt>
            <dd className="mt-0.5 font-medium">{item.value}</dd>
          </div>
        ))}
      </dl>
      {cv ? (
        <Button variant="outline" asChild className="max-md:w-full">
          <a href={fileUrl(cv.fileId)} target="_blank" rel="noreferrer"><FileText />{t('Xem CV')}</a>
        </Button>
      ) : null}
    </section>
  );
}
