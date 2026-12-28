import { ArrowLeftRight, BarChart3, Grid3x3, LineChart, Table2 } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { t } from '@i18n';
import { EmptyBlock, ViewSwitch } from '@/components/data/page';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { api } from '@/lib/api';
import { useAction } from '@/lib/hooks';
import { PivotChart, type ChartKind } from './PivotChart';
import { PivotTable, pivotRows } from './PivotTable';
import { pivot, type Agg, type Dimension, type Measure, type PivotConfig } from './pivot';

export type ReportMode = 'table' | 'chart' | 'pivot';

interface ExplorerConfig extends PivotConfig {
  mode: ReportMode;
  kind: ChartKind;
}

interface Props<F> {
  // Khóa lưu lựa chọn của người xem trên máy này (chế độ, chiều, chỉ số).
  id: string;
  title: string;
  facts: F[];
  dimensions: Dimension<F>[];
  measures: Measure<F>[];
  defaults: Omit<ExplorerConfig, 'mode'> & { mode?: ReportMode };
  modes?: ReportMode[];
  // Nội dung chế độ Bảng: bảng chi tiết sẵn có của từng báo cáo.
  table: ReactNode;
  colorOf?: (dimension: string, value: string) => string | null;
}

const MODE_OPTIONS = { table: { label: t('Bảng'), icon: Table2 }, chart: { label: t('Biểu đồ'), icon: BarChart3 }, pivot: { label: t('Pivot'), icon: Grid3x3 } };
const NONE = '__none';

function load<T>(key: string, fallback: T): T {
  try {
    const saved = localStorage.getItem(key);
    return saved ? { ...fallback, ...JSON.parse(saved) } : fallback;
  } catch {
    return fallback;
  }
}

function save(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Trình duyệt chặn bộ nhớ: lựa chọn chỉ mất khi tải lại trang.
  }
}

// Ô chọn bắt buộc có nhãn đứng trước (không có mục "tất cả" như ô lọc).
function Pick({ label, value, onChange, options, className = 'w-40' }: { label: string; value: string; onChange: (value: string) => void; options: { value: string; label: string }[]; className?: string }) {
  return (
    <div className="flex items-center gap-2 text-sm">
      <span className="text-muted-foreground whitespace-nowrap">{label}</span>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger className={`h-8 ${className}`} aria-label={label}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

// Một báo cáo, ba cách xem: Bảng (bảng chi tiết của báo cáo), Biểu đồ và Pivot (chọn dòng, cột, chỉ số, cách tính).
// Biểu đồ và Pivot dùng chung cấu hình nên đổi qua lại vẫn giữ đúng góc nhìn.
export function ReportExplorer<F>({ id, title, facts, dimensions, measures, defaults, modes = ['table', 'chart', 'pivot'], table, colorOf }: Props<F>) {
  const storageKey = `hrm.report.${id}`;
  const [config, setConfig] = useState<ExplorerConfig>(() => {
    const saved = load<ExplorerConfig>(storageKey, { mode: 'table', ...defaults });
    // Cấu hình đã lưu trỏ tới chiều, chỉ số không còn thì quay về mặc định.
    const known = (key: string | null) => key === null || dimensions.some((d) => d.key === key);
    if (!known(saved.rows) || !known(saved.cols) || !measures.some((m) => m.key === saved.measure) || !modes.includes(saved.mode)) return { mode: 'table', ...defaults };
    return saved;
  });
  const update = (patch: Partial<ExplorerConfig>) =>
    setConfig((current) => {
      const next = { ...current, ...patch };
      if (next.cols === next.rows) next.cols = null;
      save(storageKey, next);
      return next;
    });

  const rowDim = dimensions.find((d) => d.key === config.rows)!;
  const colDim = config.cols ? (dimensions.find((d) => d.key === config.cols) ?? null) : null;
  const measure = measures.find((m) => m.key === config.measure)!;
  const agg: Agg = measure.avgLabel ? config.agg : 'sum';
  const kind: ChartKind = rowDim.time ? config.kind : 'bar';
  const result = useMemo(() => pivot(facts, dimensions, measures, { rows: config.rows, cols: config.cols, measure: config.measure, agg }), [facts, dimensions, measures, config.rows, config.cols, config.measure, agg]);

  const exporter = useAction(() => {
    const { header, rows } = pivotRows({ result, rowDim, colDim, measure });
    return api.download('/reports/table-export', { title, header, rows }, `${id}-pivot.xlsx`);
  });

  const dimensionOptions = dimensions.map((d) => ({ value: d.key, label: d.label }));
  const isChart = config.mode === 'chart';
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <ViewSwitch value={config.mode} onChange={(mode) => update({ mode: mode as ReportMode })} options={modes.map((m) => ({ value: m, ...MODE_OPTIONS[m] }))} />
        {config.mode !== 'table' ? (
          <>
            <Pick label={isChart ? t('Trục') : t('Dòng')} value={config.rows} onChange={(rows) => update({ rows })} options={dimensionOptions} />
            {dimensions.length > 1 ? (
              <Pick
                label={isChart ? t('Chia theo') : t('Cột')}
                value={config.cols ?? NONE}
                onChange={(cols) => update({ cols: cols === NONE ? null : cols })}
                options={[{ value: NONE, label: t('Không chia') }, ...dimensionOptions.filter((d) => d.value !== config.rows)]}
              />
            ) : null}
            <Pick label={t('Chỉ số')} value={config.measure} onChange={(m) => update({ measure: m })} options={measures.map((m) => ({ value: m.key, label: m.unit ? `${m.label} (${m.unit})` : m.label }))} className="w-56" />
            {measure.avgLabel ? (
              <Pick
                label={t('Cách tính')}
                value={agg}
                onChange={(a) => update({ agg: a as Agg })}
                options={[
                  { value: 'sum', label: t('Tổng') },
                  { value: 'avg', label: measure.avgLabel },
                ]}
                className="w-52"
              />
            ) : null}
            {isChart && rowDim.time ? (
              <ViewSwitch
                value={kind}
                onChange={(k) => update({ kind: k as ChartKind })}
                options={[
                  { value: 'bar', label: t('Cột'), icon: BarChart3 },
                  { value: 'line', label: t('Đường'), icon: LineChart },
                ]}
              />
            ) : null}
            {config.cols && dimensions.length > 1 ? (
              <Button variant="ghost" size="sm" onClick={() => update({ rows: config.cols!, cols: config.rows })}>
                <ArrowLeftRight aria-hidden className="size-4" />
                {t('Đổi chiều')}
              </Button>
            ) : null}
            {config.mode === 'pivot' ? (
              <Button variant="outline" size="sm" className="ml-auto" disabled={exporter.isPending || !result.rowKeys.length} onClick={() => exporter.mutate()}>
                {t('Xuất bảng pivot')}
              </Button>
            ) : null}
          </>
        ) : null}
      </div>
      {config.mode === 'table' ? (
        table
      ) : !facts.length ? (
        <EmptyBlock>{t('Không có dữ liệu trong khoảng đã chọn.')}</EmptyBlock>
      ) : (
        <div className="bg-card rounded-xl border p-4 shadow-xs">
          {config.mode === 'chart' ? (
            <PivotChart result={result} rowDim={rowDim} colDim={colDim} measure={measure} agg={agg} kind={kind} colorOf={colDim && colorOf ? (value) => colorOf(colDim.key, value) : undefined} />
          ) : (
            <PivotTable result={result} rowDim={rowDim} colDim={colDim} measure={measure} />
          )}
        </div>
      )}
    </div>
  );
}
