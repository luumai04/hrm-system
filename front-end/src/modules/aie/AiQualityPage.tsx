import { CircleHelp, ListChecks, PencilLine } from 'lucide-react';
import { useState } from 'react';
import { t } from '@i18n';
import { FilterBar, FilterSelect } from '@/components/data/form';
import { DataBlock, EmptyBlock, KpiStrip, PageHeader, Panel } from '@/components/data/page';
import { DataTable } from '@/components/data/table';
import { Button } from '@/components/ui/button';
import { fmtNumber } from '@/lib/format';
import { useFetch } from '@/lib/hooks';
import { rangeText, usePeriodRange } from '@/modules/reports/PeriodSelect';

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

const TOP = 10;
const pct = (value: number) => `${fmtNumber(value, 1)}%`;

const columns = [
  { header: t('Tiêu chí đã chấm'), align: 'right' as const, cell: (r: Stats) => <span className="num">{r.total}</span> },
  { header: t('HR điều chỉnh'), align: 'right' as const, cell: (r: Stats) => <span className="num">{r.adjusted} ({pct(r.adjustedRate)})</span> },
  { header: t('Không đủ thông tin'), align: 'right' as const, cell: (r: Stats) => <span className="num">{r.unknown} ({pct(r.unknownRate)})</span> },
];

// AIE mục 8.4, AC-06.8–06.10: HR xem AI hay sai ở vị trí, tiêu chí nào để chỉnh bộ tiêu chí hoặc mô hình.
export function AiQualityPage() {
  const { range, select } = usePeriodRange('3');
  const [jobId, setJobId] = useState('');
  const [allCriteria, setAllCriteria] = useState(false);
  const jobs = useFetch<{ id: number; title: string }[]>('/rec/jobs');
  const query = useFetch<Quality>('/aie/quality', { ...range, jobId });

  return (
    <>
      <PageHeader title={t('Chất lượng AI')} note={rangeText(range)} />
      <FilterBar>
        {select}
        <FilterSelect value={jobId} onChange={setJobId} options={(jobs.data ?? []).map((j) => ({ value: String(j.id), label: j.title }))} placeholder={t('Tất cả vị trí')} className="w-60" />
      </FilterBar>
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
              <div className="grid items-start gap-4 lg:grid-cols-2">
                <Panel title={t('Theo vị trí')}>
                  <DataTable rows={r.byJob} rowKey={(j) => j.jobId} columns={[{ header: t('Vị trí'), cell: (j) => j.title, primary: true, wrap: true }, ...columns]} />
                </Panel>
                <Panel title={t('Theo tiêu chí')}>
                  <DataTable
                    rows={allCriteria ? r.byCriterion : r.byCriterion.slice(0, TOP)}
                    rowKey={(c) => c.name}
                    empty={t('Chưa có tiêu chí nào đủ 5 lượt chấm.')}
                    columns={[{ header: t('Tiêu chí'), cell: (c) => c.name, primary: true, wrap: true }, ...columns]}
                  />
                  {r.byCriterion.length > TOP ? <Button variant="ghost" size="sm" className="text-primary mt-2" aria-expanded={allCriteria} onClick={() => setAllCriteria(!allCriteria)}>{allCriteria ? t('Thu gọn') : t('Xem thêm {n} tiêu chí', { n: r.byCriterion.length - TOP })}</Button> : null}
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
