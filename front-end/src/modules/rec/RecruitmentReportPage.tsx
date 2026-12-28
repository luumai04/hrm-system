import { BriefcaseBusiness, Clock, MailCheck, UserCheck } from 'lucide-react';
import { useState } from 'react';
import { t } from '@i18n';
import { FilterSelect } from '@/components/data/form';
import { BarRow, Count } from '@/components/data/bars';
import { DataBlock, Dash, EmptyBlock, KpiStrip, PageHeader, Panel } from '@/components/data/page';
import { DataTable } from '@/components/data/table';
import { Input } from '@/components/ui/input';
import { fmtNumber, shiftDate, todayText } from '@/lib/format';
import { useFetch } from '@/lib/hooks';
import { FilterBar } from '../reports/PeriodSelect';

// REC-07: báo cáo hiệu quả tuyển dụng theo hồ sơ nộp trong khoảng ngày. Một chuỗi số liệu mỗi khối nên dùng một màu.
interface Report {
  total: number;
  hired: number;
  avgDaysToHire: number | null;
  funnel: { stage: string; label: string; count: number; rate: number | null }[];
  offers: { sent: number; accepted: number; declined: number; expired: number; pending: number; acceptRate: number | null };
  sources: { source: string; applications: number; interviewed: number; hired: number; hireRate: number | null }[];
  endReasons: { stage: 'REJECTED' | 'WITHDRAWN'; reason: string; count: number }[];
  ai: { outcome: 'HIRED' | 'ENDED' | 'OPEN'; count: number; avgScore: number | null }[];
  jobs: { jobId: number; jobTitle: string; applications: number; interviewed: number; offered: number; hired: number; avgDaysToHire: number | null }[];
}

const AI_LABELS = { HIRED: t('Đã tuyển'), ENDED: t('Không trúng tuyển hoặc rút hồ sơ'), OPEN: t('Đang xử lý') };
const pct = (value: number | null) => (value === null ? '–' : `${fmtNumber(value, 1)}%`);

export function RecruitmentReportPage() {
  const [from, setFrom] = useState(shiftDate(todayText(), -89));
  const [to, setTo] = useState(todayText());
  const [jobId, setJobId] = useState('');
  const jobs = useFetch<{ id: number; title: string }[]>('/rec/jobs');
  const query = useFetch<Report>(from && to && from <= to ? '/rec/report' : null, { from, to, jobId });

  return (
    <>
      <PageHeader title={t('Báo cáo tuyển dụng')} note={t('Tính theo hồ sơ nộp trong khoảng ngày đã chọn, kể cả hồ sơ không trúng tuyển hoặc đã rút.')} />
      <FilterBar>
        <label className="flex items-center gap-2 text-sm">
          {t('Từ')}
          <Input type="date" className="h-8 min-w-0 flex-1 sm:w-40 sm:flex-none" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className="flex items-center gap-2 text-sm">
          {t('đến')}
          <Input type="date" className="h-8 min-w-0 flex-1 sm:w-40 sm:flex-none" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
        </label>
        <FilterSelect value={jobId} onChange={setJobId} options={(jobs.data ?? []).map((j) => ({ value: String(j.id), label: j.title }))} placeholder={t('Tất cả vị trí')} className="col-span-2 w-full sm:w-60" />
      </FilterBar>
      <DataBlock query={query} rows={6}>
        {(r) =>
          !r.total ? (
            <EmptyBlock>{t('Không có hồ sơ nào nộp trong khoảng ngày này.')}</EmptyBlock>
          ) : (
            <div className="space-y-4">
              <KpiStrip
                items={[
                  { label: t('Hồ sơ nộp'), value: r.total, icon: BriefcaseBusiness, tone: 'info' },
                  { label: t('Đã tuyển'), value: r.hired, note: pct(r.total ? (r.hired / r.total) * 100 : null), icon: UserCheck, tone: 'good' },
                  { label: t('Thời gian tuyển trung bình'), value: r.avgDaysToHire === null ? '–' : fmtNumber(r.avgDaysToHire, 1), note: t('ngày từ lúc nộp đến Đã tuyển'), icon: Clock, tone: 'off' },
                  { label: t('Tỷ lệ đồng ý nhận việc'), value: pct(r.offers.acceptRate), note: t('{accepted}/{accepted2} thư mời nhận việc đã có kết quả', { accepted: r.offers.accepted, accepted2: r.offers.accepted + r.offers.declined + r.offers.expired }), icon: MailCheck, tone: 'warn' },
                ]}
              />
              <div className="grid items-start gap-4 lg:grid-cols-2">
                <Panel title={t('Phễu tuyển dụng')}>
                  <ol className="space-y-2.5">
                    {r.funnel.map((s) => (
                      <BarRow key={s.stage} label={s.label} value={s.count} max={r.total} text={`${s.count} · ${pct(s.rate)}`} hint={t('{label}: {count} hồ sơ, {rate} số hồ sơ nộp', { label: s.label, count: s.count, rate: pct(s.rate) })} />
                    ))}
                  </ol>
                  <p className="text-muted-foreground mt-3 text-xs">{t('Hồ sơ không trúng tuyển hoặc đã rút vẫn tính ở các bước đã qua.')}</p>
                </Panel>
                <Panel title={t('Thư mời nhận việc')}>
                  {!r.offers.sent ? (
                    <p className="text-muted-foreground text-sm">{t('Chưa gửi thư mời nào trong khoảng ngày này.')}</p>
                  ) : (
                    <>
                      <ul className="space-y-2.5">
                        {[
                          { label: t('Đã nhận'), value: r.offers.accepted },
                          { label: t('Từ chối'), value: r.offers.declined },
                          { label: t('Hết hạn'), value: r.offers.expired },
                          { label: t('Đang chờ'), value: r.offers.pending },
                        ].map((o) => (
                          <BarRow key={o.label} label={o.label} value={o.value} max={r.offers.sent} text={String(o.value)} hint={t('{label}: {value} trên {sent} thư đã gửi', { label: o.label, value: o.value, sent: r.offers.sent })} />
                        ))}
                      </ul>
                      <p className="text-muted-foreground mt-3 text-xs">{t('Đã gửi {sent} thư. Tỷ lệ nhận tính trên thư đã có kết quả (nhận, từ chối, hết hạn).', { sent: r.offers.sent })}</p>
                    </>
                  )}
                </Panel>
              </div>
              <div className="grid items-start gap-4 lg:grid-cols-2">
                <Panel title={t('Nguồn ứng viên')}>
                  <DataTable
                    rows={r.sources}
                    rowKey={(s) => s.source}
                    columns={[
                      { header: t('Nguồn'), primary: true, cell: (s) => t(s.source) },
                      { header: t('Hồ sơ@@menu'), align: 'right', cell: (s) => <Count value={s.applications} /> },
                      { header: t('Tới phỏng vấn'), align: 'right', cell: (s) => <Count value={s.interviewed} /> },
                      { header: t('Đã tuyển'), align: 'right', cell: (s) => <Count value={s.hired} strong /> },
                      { header: t('Tỷ lệ tuyển'), align: 'right', cell: (s) => <span className="num">{pct(s.hireRate)}</span> },
                    ]}
                  />
                </Panel>
                <Panel title={t('Lý do không trúng tuyển, rút hồ sơ')}>
                  {r.endReasons.length ? (
                    <ul className="space-y-2.5">
                      {r.endReasons.map((e) => (
                        <BarRow key={`${e.stage}-${e.reason}`} label={t(e.reason)} value={e.count} max={r.endReasons[0].count} text={`${e.count} · ${e.stage === 'REJECTED' ? t('Không trúng tuyển') : t('Rút')}`} hint={t('{reason} ({x}): {count} hồ sơ', { reason: t(e.reason), x: e.stage === 'REJECTED' ? t('Không trúng tuyển') : t('Ứng viên rút hồ sơ'), count: e.count })} />
                      ))}
                    </ul>
                  ) : (
                    <p className="text-muted-foreground text-sm">{t('Chưa có hồ sơ nào không trúng tuyển hoặc đã rút.')}</p>
                  )}
                </Panel>
              </div>
              <Panel title={t('Điểm AI chấm CV và kết quả tuyển')}>
                <p className="text-muted-foreground mb-3 text-xs">{t('Chỉ tính lượt chấm HR đã xác nhận. Điểm của người được tuyển cao hơn rõ rệt nghĩa là AI đang xếp hạng hữu ích; chỉ để tham khảo.')}</p>
                <div className="grid gap-3 sm:grid-cols-3">
                  {r.ai.map((a) => (
                    <div key={a.outcome} className="rounded-lg border p-3">
                      <p className="text-muted-foreground text-xs">{AI_LABELS[a.outcome]}</p>
                      <p className="num text-2xl font-semibold">{a.avgScore === null ? '–' : fmtNumber(a.avgScore, 1)}</p>
                      <p className="text-muted-foreground text-xs">{t('{count} hồ sơ có điểm', { count: a.count })}</p>
                    </div>
                  ))}
                </div>
              </Panel>
              <Panel title={t('Theo vị trí')}>
                <DataTable
                  rows={r.jobs}
                  rowKey={(j) => j.jobId}
                  columns={[
                    { header: t('Vị trí'), primary: true, cell: (j) => j.jobTitle },
                    { header: t('Hồ sơ@@menu'), align: 'right', cell: (j) => <Count value={j.applications} /> },
                    { header: t('Phỏng vấn@@menu'), align: 'right', cell: (j) => <Count value={j.interviewed} /> },
                    { header: t('Mời nhận việc'), align: 'right', cell: (j) => <Count value={j.offered} /> },
                    { header: t('Đã tuyển'), align: 'right', cell: (j) => <Count value={j.hired} strong /> },
                    { header: t('Ngày tuyển TB'), align: 'right', cell: (j) => (j.avgDaysToHire === null ? <Dash /> : <span className="num">{fmtNumber(j.avgDaysToHire, 1)}</span>) },
                  ]}
                />
              </Panel>
            </div>
          )
        }
      </DataBlock>
    </>
  );
}
