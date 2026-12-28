import { useEffect, useState } from 'react';
import { t } from '@i18n';
import { fmtNumber } from '@/lib/format';
import { nameOf } from './PivotTable';
import type { Agg, Dimension, Measure, PivotResult } from './pivot';

export type ChartKind = 'bar' | 'line';

interface Props<F> {
  result: PivotResult;
  rowDim: Dimension<F>;
  colDim: Dimension<F> | null;
  measure: Measure<F>;
  agg: Agg;
  kind: ChartKind;
  // Màu cố định theo giá trị (vd. loại đơn); không có thì theo thứ tự chuỗi.
  colorOf?: (value: string) => string | null;
}

interface Series {
  key: string;
  name: string;
  color: string;
  keys: string[];
}

const MAX_SERIES = 8;
const MAX_BARS = 20;
const OTHER_COLOR = 'var(--series-other)';

function niceMax(max: number) {
  if (max <= 0) return 4;
  const magnitude = 10 ** Math.floor(Math.log10(max));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * magnitude).find((s) => s * 4 >= max)!;
  return step * 4;
}

// Đo chiều rộng khi phần tử xuất hiện; dùng callback ref vì khung vẽ chỉ có khi trục là thời gian.
function useWidth() {
  const [element, setElement] = useState<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);
  return [setElement, width] as const;
}

// Có chia theo một chiều thì luôn có chú thích, kể cả khi chỉ còn một giá trị, để biết thanh đó là gì.
function Legend({ series, split }: { series: Series[]; split: boolean }) {
  if (!split) return null;
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
      {series.map((s) => (
        <li key={s.key} className="flex items-center gap-1.5">
          <span aria-hidden className="size-3 rounded-[3px]" style={{ background: s.color }} />
          {s.name}
        </li>
      ))}
    </ul>
  );
}

function Tooltip({ title, series, values, total, digits, unit, style }: { title: string; series: Series[]; values: (number | null)[]; total: number | null; digits: number; unit?: string; style: React.CSSProperties }) {
  return (
    <div role="tooltip" className="bg-popover text-popover-foreground pointer-events-none absolute z-30 w-52 rounded-lg border p-2.5 text-xs shadow-md" style={style}>
      <p className="mb-1 font-medium">
        {title}
        {series.length > 1 ? `: ${fmtNumber(total, digits)}${unit ? ` ${unit}` : ''}` : ''}
      </p>
      <ul className="space-y-0.5">
        {series.map((s, i) => (
          <li key={s.key} className="flex items-center justify-between gap-2">
            <span className="flex min-w-0 items-center gap-1.5">
              <span aria-hidden className="size-2.5 flex-none rounded-[2px]" style={{ background: s.color }} />
              <span className="truncate">{s.name}</span>
            </span>
            <span className="num">{values[i] === null ? '–' : fmtNumber(values[i], digits)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// Biểu đồ của bảng pivot. Trục thời gian: cột đứng hoặc đường. Chiều khác: thanh ngang xếp theo giá trị, dễ đọc tên dài.
// Cột chồng chỉ khi giá trị cộng dồn được (Tổng của chỉ số cộng được); tỷ lệ, trung bình thì đặt cạnh nhau.
export function PivotChart<F>({ result, rowDim, colDim, measure, agg, kind, colorOf }: Props<F>) {
  const [ref, width] = useWidth();
  const [active, setActive] = useState<number | null>(null);
  const digits = measure.digits ?? 2;
  const additive = Boolean(measure.additive) && agg === 'sum';

  // Chuỗi: tối đa 8 màu; nhiều hơn thì giữ 7 chuỗi lớn nhất, phần còn lại gộp "Khác".
  let seriesKeys = result.colKeys;
  let others: string[] = [];
  if (colDim && seriesKeys.length > MAX_SERIES) {
    const top = new Set([...seriesKeys].sort((a, b) => (result.value(null, [b]) ?? 0) - (result.value(null, [a]) ?? 0)).slice(0, MAX_SERIES - 1));
    others = seriesKeys.filter((k) => !top.has(k));
    seriesKeys = seriesKeys.filter((k) => top.has(k));
  }
  const series: Series[] = colDim
    ? [...seriesKeys.map((k, i) => ({ key: k, name: nameOf(colDim, k), color: colorOf?.(k) ?? `var(--series-${i + 1})`, keys: [k] })), ...(others.length ? [{ key: '__other', name: t('Khác ({n})', { n: others.length }), color: OTHER_COLOR, keys: others }] : [])]
    : [{ key: '__all', name: measure.label, color: 'var(--series-1)', keys: [] }];

  // Danh mục trên trục: thời gian theo thứ tự; chiều khác xếp giảm dần và giữ 20 mục đầu.
  let categories = result.rowKeys;
  let clipped = 0;
  if (!rowDim.time) {
    categories = [...categories].sort((a, b) => (result.value([b], null) ?? 0) - (result.value([a], null) ?? 0));
    clipped = Math.max(categories.length - MAX_BARS, 0);
    categories = categories.slice(0, MAX_BARS);
  }
  const valueOf = (category: string, s: Series) => result.value([category], colDim ? s.keys : null);
  const matrix = categories.map((c) => series.map((s) => valueOf(c, s)));
  const totals = categories.map((c) => result.value([c], null));
  const stacked = series.length > 1 && additive && kind === 'bar';
  const peak = Math.max(0, ...matrix.map((row, i) => (stacked ? (totals[i] ?? 0) : Math.max(0, ...row.map((v) => v ?? 0)))));
  const top = niceMax(peak);
  const unit = measure.unit;

  if (!categories.length) return <p className="text-muted-foreground py-8 text-center text-sm">{t('Không có dữ liệu để vẽ.')}</p>;

  // --- Thanh ngang cho chiều không phải thời gian ---
  if (!rowDim.time) {
    return (
      <figure className="space-y-3">
        <Legend series={series} split={Boolean(colDim)} />
        <ul className="space-y-2">
          {categories.map((c, i) => (
            <li
              key={c}
              tabIndex={0}
              className="focus-visible:ring-ring relative grid grid-cols-[minmax(0,8rem)_minmax(0,1fr)_auto] items-center gap-3 rounded-sm outline-none focus-visible:ring-2 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)_auto]"
              aria-label={`${nameOf(rowDim, c)}: ${series.map((s, j) => `${series.length > 1 ? `${s.name} ` : ''}${fmtNumber(matrix[i][j], digits)}`).join(', ')}`}
              onMouseEnter={() => setActive(i)}
              onMouseLeave={() => setActive(null)}
              onFocus={() => setActive(i)}
              onBlur={() => setActive(null)}
            >
              <span className="truncate text-sm" title={nameOf(rowDim, c)}>
                {nameOf(rowDim, c)}
              </span>
              <span className="bg-muted/60 flex min-h-5 flex-col justify-center gap-[2px] rounded-r py-0.5">
                {stacked || series.length === 1 ? (
                  <span className="flex h-4 gap-[2px]">
                    {series.map((s, j) => {
                      const v = matrix[i][j] ?? 0;
                      return v > 0 ? <span key={s.key} className="h-full first:rounded-l-none last:rounded-r-[4px]" style={{ width: `${(v / top) * 100}%`, background: s.color }} /> : null;
                    })}
                  </span>
                ) : (
                  series.map((s, j) => <span key={s.key} className="block h-2 rounded-r-[3px]" style={{ width: `${((matrix[i][j] ?? 0) / top) * 100}%`, background: s.color }} />)
                )}
              </span>
              <span className="num w-16 text-right text-sm">{series.length === 1 || stacked ? fmtNumber(series.length === 1 ? matrix[i][0] : totals[i], digits) : ''}</span>
              {active === i && series.length > 1 ? <Tooltip title={nameOf(rowDim, c)} series={series} values={matrix[i]} total={totals[i]} digits={digits} unit={unit} style={{ right: 0, top: '100%', marginTop: 4 }} /> : null}
            </li>
          ))}
        </ul>
        <figcaption className="text-muted-foreground text-xs">
          {measure.label}
          {unit ? ` (${unit})` : ''}{t(', xếp từ lớn đến nhỏ.')}
          {clipped ? t(' Hiện {MAX_BARS} mục đầu, còn {clipped} mục; xem đủ ở chế độ Pivot.', { MAX_BARS, clipped }) : ''}
        </figcaption>
      </figure>
    );
  }

  // --- Cột đứng hoặc đường cho chiều thời gian ---
  const height = 260;
  const margin = { left: 44, right: 8, top: 12, bottom: 28 };
  const plotW = Math.max(width - margin.left - margin.right, 0);
  const plotH = height - margin.top - margin.bottom;
  const band = categories.length ? plotW / categories.length : 0;
  const y = (v: number) => margin.top + plotH - (v / top) * plotH;
  const ticks = [0, 1, 2, 3, 4].map((i) => (top / 4) * i);
  const every = Math.max(1, Math.ceil((categories.length * 44) / Math.max(plotW, 1)));
  const barW = Math.min(stacked || series.length === 1 ? band * 0.6 : (band * 0.8) / series.length, 48);
  const xOf = (i: number) => margin.left + band * i + band / 2;

  return (
    <figure className="space-y-3">
      <Legend series={series} split={Boolean(colDim)} />
      <div ref={ref} className="relative w-full">
        {width ? (
          <svg width={width} height={height} role="img" aria-label={t('{measure} theo {dimension}', { measure: measure.label, dimension: rowDim.label.toLowerCase() })}>
            {ticks.map((item) => (
              <g key={item}>
                <line x1={margin.left} x2={width - margin.right} y1={y(item)} y2={y(item)} stroke="var(--rule)" />
                <text x={margin.left - 6} y={y(item)} dy="0.32em" textAnchor="end" className="fill-muted-foreground text-[11px]">
                  {fmtNumber(item, 1)}
                </text>
              </g>
            ))}
            {categories.map((c, i) =>
              i % every === 0 ? (
                <text key={c} x={xOf(i)} y={height - 8} textAnchor="middle" className="fill-muted-foreground text-[11px]">
                  {nameOf(rowDim, c)}
                </text>
              ) : null,
            )}
            {kind === 'bar'
              ? categories.map((c, i) => {
                  if (stacked || series.length === 1) {
                    let base = 0;
                    const parts = series.map((s, j) => ({ s, v: matrix[i][j] ?? 0 })).filter((p) => p.v > 0);
                    return (
                      <g key={c}>
                        {parts.map((p, k) => {
                          // Đoạn trên chừa 2px nền với đoạn dưới; đoạn trên cùng bo góc.
                          const y0 = y(base);
                          base += p.v;
                          const y1 = y(base);
                          return <rect key={p.s.key} x={xOf(i) - barW / 2} y={y1} width={barW} height={Math.max(y0 - y1 - (k ? 2 : 0), 1)} rx={k === parts.length - 1 ? 3 : 0} fill={p.s.color} />;
                        })}
                      </g>
                    );
                  }
                  return (
                    <g key={c}>
                      {series.map((s, j) => {
                        const v = matrix[i][j] ?? 0;
                        const x = xOf(i) - (barW * series.length) / 2 + barW * j;
                        return v > 0 ? <rect key={s.key} x={x + 1} y={y(v)} width={Math.max(barW - 2, 1)} height={y(0) - y(v)} rx={2} fill={s.color} /> : null;
                      })}
                    </g>
                  );
                })
              : series.map((s, j) => {
                  const points = categories.map((_, i) => (matrix[i][j] === null ? null : [xOf(i), y(matrix[i][j]!)])).filter(Boolean) as number[][];
                  return (
                    <g key={s.key}>
                      <path d={points.map(([px, py], k) => `${k ? 'L' : 'M'}${px},${py}`).join(' ')} fill="none" stroke={s.color} strokeWidth={2} />
                      {points.map(([px, py], k) => (
                        <circle key={k} cx={px} cy={py} r={4} fill={s.color} stroke="var(--card)" strokeWidth={2} />
                      ))}
                    </g>
                  );
                })}
            {active !== null ? <line x1={xOf(active)} x2={xOf(active)} y1={margin.top} y2={margin.top + plotH} stroke="var(--muted-foreground)" strokeDasharray="3 3" /> : null}
            {categories.map((c, i) => (
              <rect
                key={c}
                x={margin.left + band * i}
                y={margin.top}
                width={band}
                height={plotH}
                fill="transparent"
                tabIndex={0}
                aria-label={`${nameOf(rowDim, c)}: ${series.map((s, j) => `${series.length > 1 ? `${s.name} ` : ''}${fmtNumber(matrix[i][j], digits)}`).join(', ')}`}
                className="outline-none"
                onMouseEnter={() => setActive(i)}
                onMouseLeave={() => setActive(null)}
                onFocus={() => setActive(i)}
                onBlur={() => setActive(null)}
              />
            ))}
          </svg>
        ) : (
          <div style={{ height }} />
        )}
        {active !== null ? (
          <Tooltip title={nameOf(rowDim, categories[active])} series={series} values={matrix[active]} total={totals[active]} digits={digits} unit={unit} style={{ top: 8, left: Math.min(Math.max(xOf(active) - 104, 0), Math.max(width - 208, 0)) }} />
        ) : null}
      </div>
      <figcaption className="text-muted-foreground text-xs">
        {measure.label}
        {unit ? ` (${unit})` : ''} {t('theo {label}. Rê chuột hoặc dùng phím Tab để xem từng số.', { label: rowDim.label.toLowerCase() })}
      </figcaption>
    </figure>
  );
}
