import { useState } from 'react';
import { t } from '@i18n';
import { ReasonDialog } from '@/components/data/form';
import { DataBlock, Panel, StatusBadge } from '@/components/data/page';
import { DataTable } from '@/components/data/table';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fmtNumber } from '@/lib/format';
import { useAction, useFetch } from '@/lib/hooks';
import { RECOMMENDATIONS } from '@/lib/labels';
import type { Evaluation, SubmittedCard } from './types';

// Phiếu đã nộp, chỉ đọc, cho HR và quản lý xem lại.
function CardView({ card, onClose }: { card: SubmittedCard; onClose: () => void }) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{t('Phiếu của {interviewerName}', { interviewerName: card.interviewerName })}</DialogTitle>
          <DialogDescription>{t('Vòng {round}: {interviewName}', { round: card.round, interviewName: card.interviewName })}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <section>
            <h3 className="font-semibold">{t('Khung năng lực')}</h3>
            <ul className="mt-1 space-y-2">
              {card.items.map((i) => (
                <li key={i.id}>
                  <span className="font-medium">{i.criterionName}</span>: {i.unrated ? <span className="text-muted-foreground">{t('Chưa đánh giá được')}</span> : <b className="num">{i.score}/5</b>}
                  {i.note ? <span className="text-muted-foreground block text-xs">{i.note}</span> : null}
                </li>
              ))}
            </ul>
          </section>
          {(['GENERAL', 'SPECIFIC'] as const).map((section) =>
            card.questions.some((q) => q.section === section) ? (
              <section key={section}>
                <h3 className="font-semibold">{section === 'GENERAL' ? t('Câu hỏi chung') : t('Câu hỏi riêng')}</h3>
                <ol className="mt-1 list-decimal space-y-2 pl-5">
                  {card.questions.filter((q) => q.section === section).map((q, index) => (
                    <li key={index}>
                      {q.question}
                      <span className="text-muted-foreground block text-xs">{q.answer || t('Không ghi chép.')}</span>
                    </li>
                  ))}
                </ol>
              </section>
            ) : null,
          )}
          <section>
            <h3 className="font-semibold">{t('Kết luận')}</h3>
            <p>
              {t('Điểm')} <b className="num">{card.scorecard.score === null ? '–' : fmtNumber(card.scorecard.score, 1)}</b>{t(', đã đánh giá')} <span className="num">{card.coverage.rated}/{card.coverage.total}</span> {t('tiêu chí. Đề xuất: {RECOMMENDATIONS}.', { RECOMMENDATIONS: RECOMMENDATIONS[card.scorecard.recommendation] })}
            </p>
            <p className="mt-1 whitespace-pre-line">{card.scorecard.comment}</p>
          </section>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// Điểm chỉ có khi vòng đã chốt kết quả (BR-REC); phiếu đã nộp mà vòng chưa xong thì nói rõ đang chờ vòng nào.
export function InterviewScore({ id }: { id: number }) {
  const { data } = useFetch<Evaluation>(`/rec/applications/${id}/evaluations`);
  if (data && data.interviewScore === null && data.cards.length) return <span className="text-muted-foreground text-xs font-normal">{t('Chờ hoàn thành vòng {round}', { round: Math.min(...data.cards.map((c) => c.round)) })}</span>;
  return data?.interviewScore == null ? t('Chưa có') : <span className="num">{fmtNumber(data.interviewScore, 1)}</span>;
}

export function Evaluations({ id }: { id: number }) {
  const { can } = useAuth();
  const [reopening, setReopening] = useState<number | null>(null);
  const [viewing, setViewing] = useState<SubmittedCard | null>(null);
  const query = useFetch<Evaluation>(`/rec/applications/${id}/evaluations`);
  const reopen = useAction((reason: string) => api.post(`/rec/scorecards/${reopening}/reopen`, { reason }), { refresh: ['/rec', '/aie'], success: t('Đã mở lại phiếu.'), onDone: () => setReopening(null) });
  return (
    <Panel title={t('Tổng hợp đánh giá')}>
      <DataBlock query={query}>
        {(data) => (
          <>
            {data.blind ? <p className="tone-info mb-2 rounded-md px-3 py-2 text-sm">{t('Bạn còn phiếu đánh giá phỏng vấn chưa nộp ở hồ sơ này. Điểm AI, điểm phỏng vấn và phiếu của người khác hiện sau khi bạn nộp phiếu.')}</p> : null}
            {data.requiredWarning ? <p className="mb-2"><StatusBadge tone="bad" label={t('Chưa đạt tiêu chí bắt buộc')} /></p> : null}
            <DataTable
              rows={data.cards}
              rowKey={(c) => c.scorecard.id}
              empty={t('Chưa có phiếu đánh giá phỏng vấn.')}
              columns={[
                { header: t('Vòng'), cell: (c) => c.round, width: '60px' },
                { header: t('Người phỏng vấn'), cell: (c) => c.interviewerName, primary: true },
                { header: t('Điểm'), cell: (c) => fmtNumber(c.scorecard.score, 1) || '–', align: 'right' },
                {
                  header: t('Đã đánh giá'),
                  cell: (c) => (
                    <span className="flex flex-wrap items-center gap-1.5">
                      <span className="num">{c.coverage.rated}/{c.coverage.total}</span>
                      {c.coverage.needsCheck ? <StatusBadge tone="warn" label={t('Cần xác minh')} /> : null}
                    </span>
                  ),
                },
                { header: t('Đề xuất'), cell: (c) => RECOMMENDATIONS[c.scorecard.recommendation] },
                { header: t('Nhận xét'), cell: (c) => c.scorecard.comment, wrap: true },
              ]}
              onRowClick={setViewing}
              actions={(c) => (
                <>
                  <Button size="sm" variant="ghost" onClick={() => setViewing(c)}>{t('Xem')}</Button>
                  {can('rec.interview', 'update') ? <Button size="sm" variant="ghost" onClick={() => setReopening(c.scorecard.id)}>{t('Mở lại')}</Button> : null}
                </>
              )}
            />
          </>
        )}
      </DataBlock>
      <ReasonDialog open={Boolean(reopening)} onOpenChange={() => setReopening(null)} title={t('Mở lại phiếu đánh giá phỏng vấn')} submitLabel={t('Mở lại')} busy={reopen.isPending} onSubmit={(reason) => reopen.mutate(reason)} />
      {viewing ? <CardView card={viewing} onClose={() => setViewing(null)} /> : null}
    </Panel>
  );
}
