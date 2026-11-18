import { BriefcaseBusiness, Clock, MailCheck, UserCheck } from 'lucide-react';
import { useState } from 'react';
import { FilterSelect } from '@/components/data/form';
import { DataBlock, Dash, EmptyBlock, KpiStrip, PageHeader, Panel } from '@/components/data/page';
import { DataTable } from '@/components/data/table';
import { Input } from '@/components/ui/input';
import { fmtNumber, shiftDate, todayText } from '@/lib/format';
import { useFetch } from '@/lib/hooks';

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

const AI_LABELS = { HIRED: 'Đã tuyển', ENDED: 'Bị loại hoặc rút', OPEN: 'Đang xử lý' };
const pct = (value: number | null) => (value === null ? '–' : `${fmtNumber(value, 1)}%`);

// Thanh ngang một màu, mọi thanh chung một gốc; số liệu ở đầu thanh, chữ dùng màu chữ (không dùng màu thanh).
function BarRow({ label, value, max, text, hint }: { label: string; value: number; max: number; text: string; hint: string }) {
  const width = max ? Math.max((value / max) * 100, value ? 1.5 : 0) : 0;
  return (
    <li className="grid grid-cols-[minmax(0,7.5rem)_minmax(0,1fr)] items-center gap-3 sm:grid-cols-[10rem_minmax(0,1fr)]" title={hint}>
      <span className="truncate text-sm">{label}</span>
      <span className="flex items-center gap-2">
        <span className="bg-muted relative h-5 flex-1 rounded-r">
          <span className="bg-primary absolute inset-y-0 left-0 rounded-r-[4px]" style={{ width: `${width}%` }} />
        </span>
        <span className="num w-24 flex-none text-right text-sm">{text}</span>
      </span>
    </li>
  );
}

export function RecruitmentReportPage() {
  const [from, setFrom] = useState(shiftDate(todayText(), -89));
  const [to, setTo] = useState(todayText());
  const [jobId, setJobId] = useState('');
  const jobs = useFetch<{ id: number; title: string }[]>('/rec/jobs');
  const query = useFetch<Report>(from && to && from <= to ? '/rec/report' : null, { from, to, jobId });

  return (
    <>
      <PageHeader title="Báo cáo tuyển dụng" note="Tính theo hồ sơ nộp trong khoảng ngày đã chọn, kể cả hồ sơ đã bị loại hoặc rút." />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2 text-sm">
          Từ
          <Input type="date" className="h-8 w-40" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className="flex items-center gap-2 text-sm">
          đến
          <Input type="date" className="h-8 w-40" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
        </label>
        <FilterSelect value={jobId} onChange={setJobId} options={(jobs.data ?? []).map((j) => ({ value: String(j.id), label: j.title }))} placeholder="Tất cả vị trí" className="w-60" />
      </div>
      <DataBlock query={query} rows={6}>
        {(r) =>
          !r.total ? (
            <EmptyBlock>Không có hồ sơ nào nộp trong khoảng ngày này.</EmptyBlock>
          ) : (
            <div className="space-y-4">
              <KpiStrip
                items={[
                  { label: 'Hồ sơ nộp', value: r.total, icon: BriefcaseBusiness, tone: 'info' },
                  { label: 'Đã tuyển', value: r.hired, note: pct(r.total ? (r.hired / r.total) * 100 : null), icon: UserCheck, tone: 'good' },
                  { label: 'Thời gian tuyển trung bình', value: r.avgDaysToHire === null ? '–' : fmtNumber(r.avgDaysToHire, 1), note: 'ngày từ lúc nộp đến Đã tuyển', icon: Clock, tone: 'off' },
                  { label: 'Tỷ lệ nhận offer', value: pct(r.offers.acceptRate), note: `${r.offers.accepted}/${r.offers.accepted + r.offers.declined + r.offers.expired} offer đã có kết quả`, icon: MailCheck, tone: 'warn' },
                ]}
              />
              <div className="grid gap-4 lg:grid-cols-2">
                <Panel title="Phễu tuyển dụng">
                  <ol className="space-y-2.5">
                    {r.funnel.map((s) => (
                      <BarRow key={s.stage} label={s.label} value={s.count} max={r.total} text={`${s.count} · ${pct(s.rate)}`} hint={`${s.label}: ${s.count} hồ sơ, ${pct(s.rate)} số hồ sơ nộp`} />
                    ))}
                  </ol>
                  <p className="text-muted-foreground mt-3 text-xs">Hồ sơ bị loại hoặc rút vẫn tính ở các bước đã qua.</p>
                </Panel>
                <Panel title="Thư mời nhận việc">
                  <ul className="space-y-2.5">
                    {[
                      { label: 'Đã nhận', value: r.offers.accepted },
                      { label: 'Từ chối', value: r.offers.declined },
                      { label: 'Hết hạn', value: r.offers.expired },
                      { label: 'Đang chờ', value: r.offers.pending },
                    ].map((o) => (
                      <BarRow key={o.label} label={o.label} value={o.value} max={r.offers.sent} text={String(o.value)} hint={`${o.label}: ${o.value} trên ${r.offers.sent} thư đã gửi`} />
                    ))}
                  </ul>
                  <p className="text-muted-foreground mt-3 text-xs">Đã gửi {r.offers.sent} thư. Tỷ lệ nhận tính trên thư đã có kết quả (nhận, từ chối, hết hạn).</p>
                </Panel>
              </div>
              <div className="grid gap-4 lg:grid-cols-2">
                <Panel title="Nguồn ứng viên">
                  <DataTable
                    rows={r.sources}
                    rowKey={(s) => s.source}
                    columns={[
                      { header: 'Nguồn', primary: true, cell: (s) => s.source },
                      { header: 'Hồ sơ', align: 'right', cell: (s) => <span className="num">{s.applications}</span> },
                      { header: 'Tới phỏng vấn', align: 'right', cell: (s) => <span className="num">{s.interviewed}</span> },
                      { header: 'Đã tuyển', align: 'right', cell: (s) => <span className="num font-medium">{s.hired}</span> },
                      { header: 'Tỷ lệ tuyển', align: 'right', cell: (s) => <span className="num">{pct(s.hireRate)}</span> },
                    ]}
                  />
                </Panel>
                <Panel title="Lý do loại, rút">
                  {r.endReasons.length ? (
                    <ul className="space-y-2.5">
                      {r.endReasons.map((e) => (
                        <BarRow key={`${e.stage}-${e.reason}`} label={e.reason} value={e.count} max={r.endReasons[0].count} text={`${e.count} · ${e.stage === 'REJECTED' ? 'Loại' : 'Rút'}`} hint={`${e.reason} (${e.stage === 'REJECTED' ? 'Loại' : 'Ứng viên rút'}): ${e.count} hồ sơ`} />
                      ))}
                    </ul>
                  ) : (
                    <p className="text-muted-foreground text-sm">Chưa có hồ sơ nào bị loại hoặc rút.</p>
                  )}
                </Panel>
              </div>
              <Panel title="Điểm AI chấm CV và kết quả tuyển">
                <p className="text-muted-foreground mb-3 text-xs">Chỉ tính lượt chấm HR đã xác nhận. Điểm của người được tuyển cao hơn rõ rệt nghĩa là AI đang xếp hạng hữu ích; chỉ để tham khảo.</p>
                <div className="grid gap-3 sm:grid-cols-3">
                  {r.ai.map((a) => (
                    <div key={a.outcome} className="rounded-lg border p-3">
                      <p className="text-muted-foreground text-xs">{AI_LABELS[a.outcome]}</p>
                      <p className="num text-2xl font-semibold">{a.avgScore === null ? '–' : fmtNumber(a.avgScore, 1)}</p>
                      <p className="text-muted-foreground text-xs">{a.count} hồ sơ có điểm</p>
                    </div>
                  ))}
                </div>
              </Panel>
              <Panel title="Theo vị trí">
                <DataTable
                  rows={r.jobs}
                  rowKey={(j) => j.jobId}
                  columns={[
                    { header: 'Vị trí', primary: true, cell: (j) => j.jobTitle },
                    { header: 'Hồ sơ', align: 'right', cell: (j) => <span className="num">{j.applications}</span> },
                    { header: 'Phỏng vấn', align: 'right', cell: (j) => <span className="num">{j.interviewed}</span> },
                    { header: 'Đề nghị', align: 'right', cell: (j) => <span className="num">{j.offered}</span> },
                    { header: 'Đã tuyển', align: 'right', cell: (j) => <span className="num font-medium">{j.hired}</span> },
                    { header: 'Ngày tuyển TB', align: 'right', cell: (j) => (j.avgDaysToHire === null ? <Dash /> : <span className="num">{fmtNumber(j.avgDaysToHire, 1)}</span>) },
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
