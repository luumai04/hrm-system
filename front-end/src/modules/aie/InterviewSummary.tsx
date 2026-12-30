import { Sparkles } from 'lucide-react';
import { useState } from 'react';
import { t } from '@i18n';
import { FilterSelect } from '@/components/data/form';
import { DataBlock, Dash, Panel, StatusBadge } from '@/components/data/page';
import { DataTable } from '@/components/data/table';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fmtDateTime, fmtNumber } from '@/lib/format';
import { useAction, useFetch } from '@/lib/hooks';
import { MATCH_LEVELS, RECOMMENDATIONS } from '@/lib/labels';

interface Divergence {
  criterionName: string;
  weight: number;
  spread: number;
  scores: { interviewer: string; score: number; note: string | null }[];
}

interface SummaryData {
  note: string;
  available: number;
  blind: boolean;
  summary: { summary: string; divergences: Divergence[]; recommendations: Record<string, number>; scorecardCount: number; stale: boolean; llmModel: string; createdAt: string } | null;
  comparison: { criterionName: string; weight: number; ai: { level: string; score: number } | null; interview: { average: number; count: number } | null }[] | null;
}

// AIE-05: HR bấm Tổng hợp; bảng lệch điểm và so với AI do hệ thống tính, đoạn tóm tắt do AI viết.
export function InterviewSummary({ applicationId, interviews }: { applicationId: number; interviews: { id: number; round: number; name: string }[] }) {
  const { can } = useAuth();
  const [scope, setScope] = useState('');
  const path = `/aie/applications/${applicationId}/interview-summary`;
  const query = useFetch<SummaryData>(path, { interviewId: scope });
  const generate = useAction(() => api.post(path, { interviewId: scope ? Number(scope) : null }), { refresh: path, success: t('Đã tổng hợp phiếu đánh giá phỏng vấn.') });
  const data = query.data;

  return (
    <Panel
      title={<span className="inline-flex items-center gap-1.5"><Sparkles aria-hidden className="text-primary size-4" />{t('Tổng hợp phỏng vấn')}</span>}
      actions={
        <span className="flex flex-wrap justify-end gap-2">
          <FilterSelect value={scope} onChange={setScope} options={interviews.map((i) => ({ value: String(i.id), label: t('Vòng {round}: {name}', { round: i.round, name: i.name }) }))} placeholder={t('Mọi vòng')} className="w-48" />
          {can('aie.result', 'update') ? (
            <Button size="sm" disabled={!data?.available || generate.isPending} onClick={() => generate.mutate()}>
              {generate.isPending ? t('Đang tổng hợp...') : data?.summary ? t('Tổng hợp lại') : t('Tổng hợp')}
            </Button>
          ) : null}
        </span>
      }
    >
      <DataBlock query={query} rows={3}>
        {(d) => (
          <div className="space-y-4">
            {!d.summary ? (
              <p className="text-muted-foreground">{d.blind ? t('Bạn còn phiếu đánh giá phỏng vấn chưa nộp ở hồ sơ này. Tổng hợp hiện sau khi bạn nộp phiếu.') : d.available ? t('Có {available} phiếu đã nộp.', { available: d.available }) : t('Chưa có phiếu đánh giá phỏng vấn nào đã nộp.')}</p>
            ) : (
              <>
                {d.summary.stale ? <p role="status" className="tone-warn rounded-lg px-3 py-2 text-xs">{t('Có phiếu mới nộp hoặc được mở lại sau lần tổng hợp này.')}</p> : null}
                <p>{d.summary.summary}</p>
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="text-muted-foreground">{t('{scorecardCount} phiếu:', { scorecardCount: d.summary.scorecardCount })}</span>
                  {Object.entries(d.summary.recommendations).filter(([, n]) => n).map(([code, n]) => (
                    <StatusBadge key={code} tone={code === 'PASS' ? 'good' : code === 'FAIL' ? 'bad' : 'warn'} label={`${RECOMMENDATIONS[code]} ${n}`} />
                  ))}
                </div>
                <div>
                  <h3 className="mb-1 text-xs font-semibold">{t('Tiêu chí chấm lệch (chênh từ 2 điểm)')}</h3>
                  <DataTable
                    rows={d.summary.divergences}
                    rowKey={(r) => r.criterionName}
                    empty={t('Các người phỏng vấn chấm khá đồng đều.')}
                    columns={[
                      { header: t('Tiêu chí'), cell: (r) => r.criterionName, primary: true, wrap: true },
                      { header: t('Chênh'), cell: (r) => <b className="num">{r.spread}</b>, align: 'right' },
                      {
                        header: t('Điểm từng người'),
                        wrap: true,
                        cell: (r) => (
                          <ul className="space-y-0.5">
                            {r.scores.map((s) => <li key={s.interviewer}>{s.interviewer}: <b className="num">{s.score}</b>/5{s.note ? <span className="text-muted-foreground">. {s.note}</span> : null}</li>)}
                          </ul>
                        ),
                      },
                    ]}
                  />
                </div>
                <p className="text-muted-foreground text-xs">{t('Tổng hợp lúc {createdAt}.', { createdAt: fmtDateTime(d.summary.createdAt) })}</p>
              </>
            )}
            {d.comparison ? (
              <div>
                <h3 className="mb-1 text-xs font-semibold">{t('Kết quả AI chấm CV so với phỏng vấn')}</h3>
                <DataTable
                  rows={d.comparison}
                  rowKey={(r) => r.criterionName}
                  columns={[
                    { header: t('Tiêu chí'), cell: (r) => <span>{r.criterionName}<span className="text-muted-foreground font-normal"> {r.weight}%</span></span>, primary: true, wrap: true },
                    { header: t('AI chấm CV'), cell: (r) => (r.ai ? <StatusBadge tone={MATCH_LEVELS[r.ai.level].tone} label={`${fmtNumber(r.ai.score, 1)} · ${MATCH_LEVELS[r.ai.level].label}`} /> : <Dash />) },
                    { header: t('Phỏng vấn'), align: 'right', cell: (r) => (r.interview ? <span className="num">{fmtNumber(r.interview.average, 1)}/5 <span className="text-muted-foreground text-xs">{t('({count} phiếu)', { count: r.interview.count })}</span></span> : <Dash />) },
                  ]}
                />
              </div>
            ) : null}
            <p className="text-muted-foreground text-xs">{t('{note}. Hệ thống không kết luận tuyển hay loại.', { note: d.note })}</p>
          </div>
        )}
      </DataBlock>
    </Panel>
  );
}
