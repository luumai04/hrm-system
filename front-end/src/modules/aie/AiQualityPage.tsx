import { CircleHelp, ListChecks, PencilLine } from 'lucide-react';
import { useState } from 'react';
import { t } from '@i18n';
import { FilterSelect } from '@/components/data/form';
import { DataBlock, EmptyBlock, KpiStrip, PageHeader, Panel } from '@/components/data/page';
import { DataTable } from '@/components/data/table';
import { Input } from '@/components/ui/input';
import { fmtNumber, shiftDate, todayText } from '@/lib/format';
import { useFetch } from '@/lib/hooks';

interface Stats {
  total: number;
  adjusted: number;
  adjustedRate: number;
  unknown: number;
  unknownRate: number;
}

interface Quality extends Stats {
  byJob: (Stats & { jobId: number; title: string })[];
  byCriterion: (Stats & { name: string })[];
}

const pct = (value: number) => `${fmtNumber(value, 1)}%`;

const columns = [
  { header: t('Tiêu chí đã chấm'), align: 'right' as const, cell: (r: Stats) => <span className="num">{r.total}</span> },
  { header: t('HR điều chỉnh'), align: 'right' as const, cell: (r: Stats) => <span className="num">{r.adjusted} ({pct(r.adjustedRate)})</span> },
  { header: t('Không đủ thông tin'), align: 'right' as const, cell: (r: Stats) => <span className="num">{r.unknown} ({pct(r.unknownRate)})</span> },
];

// AIE mục 8.4, AC-06.8–06.10: HR xem AI hay sai ở vị trí, tiêu chí nào để chỉnh bộ tiêu chí hoặc mô hình.
export function AiQualityPage() {
  const [from, setFrom] = useState(shiftDate(todayText(), -89));
  const [to, setTo] = useState(todayText());
  const [jobId, setJobId] = useState('');
  const jobs = useFetch<{ id: number; title: string }[]>('/rec/jobs');
  const query = useFetch<Quality>(from && to && from <= to ? '/aie/quality' : null, { from, to, jobId });

  return (
    <>
      <PageHeader title={t('Chất lượng AI')} note={t('Tính theo các lượt AI chấm xong trong khoảng ngày, kể cả lượt đã được chạy lại.')} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2 text-sm">
          {t('Từ')}
          <Input type="date" className="h-8 w-40" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className="flex items-center gap-2 text-sm">
          {t('đến')}
          <Input type="date" className="h-8 w-40" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
        </label>
        <FilterSelect value={jobId} onChange={setJobId} options={(jobs.data ?? []).map((j) => ({ value: String(j.id), label: j.title }))} placeholder={t('Tất cả vị trí')} className="w-60" />
      </div>
      <DataBlock query={query} rows={6}>
        {(r) =>
          !r.total ? (
            <EmptyBlock>{t('Chưa có kết quả AI trong khoảng này.')}</EmptyBlock>
          ) : (
            <div className="space-y-4">
              <KpiStrip
                items={[
                  { label: t('Tiêu chí đã chấm'), value: r.total, icon: ListChecks, tone: 'info' },
                  { label: t('HR điều chỉnh'), value: pct(r.adjustedRate), note: t('{adjusted} tiêu chí HR đổi mức', { adjusted: r.adjusted }), icon: PencilLine, tone: 'warn' },
                  { label: t('Không đủ thông tin'), value: pct(r.unknownRate), note: t('{unknown} tiêu chí CV thiếu thông tin', { unknown: r.unknown }), icon: CircleHelp, tone: 'off' },
                ]}
              />
              <div className="grid gap-4 lg:grid-cols-2">
                <Panel title={t('Theo vị trí')}>
                  <DataTable rows={r.byJob} rowKey={(j) => j.jobId} columns={[{ header: t('Vị trí'), cell: (j) => j.title, primary: true, wrap: true }, ...columns]} />
                </Panel>
                <Panel title={t('Theo tiêu chí')}>
                  <DataTable
                    rows={r.byCriterion}
                    rowKey={(c) => c.name}
                    empty={t('Chưa có tiêu chí nào đủ 5 lượt chấm.')}
                    columns={[{ header: t('Tiêu chí'), cell: (c) => c.name, primary: true, wrap: true }, ...columns]}
                  />
                  <p className="text-muted-foreground mt-2 text-xs">{t('Chỉ liệt kê tiêu chí có từ 5 lượt chấm, sắp theo tỷ lệ HR điều chỉnh. Tỷ lệ cao nghĩa là nên viết lại mức yêu cầu của tiêu chí cho rõ.')}</p>
                </Panel>
              </div>
            </div>
          )
        }
      </DataBlock>
    </>
  );
}
