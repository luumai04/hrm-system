// Tính bảng pivot từ dữ liệu chi tiết (mỗi phần tử một dòng dữ liệu của báo cáo). Hàm thuần, không đụng giao diện.

export type Agg = 'sum' | 'avg';

export interface Dimension<F> {
  key: string;
  label: string;
  value: (fact: F) => string;
  format?: (value: string) => string;
  // Thứ tự cố định (vd. loại đơn theo bảng màu); không có thì chiều thời gian theo thời gian, chiều khác theo bảng chữ cái.
  order?: (a: string, b: string) => number;
  time?: boolean;
  // Đủ các giá trị cần hiện kể cả khi không có dữ liệu (vd. 12 tháng của năm), để trục thời gian không bị khuyết.
  domain?: string[];
}

// Bối cảnh khi tính một ô: chỉ số tồn (đầu kỳ, cuối kỳ) lấy tháng đầu, tháng cuối khi thời gian không nằm trên trục.
export interface MeasureContext<F> {
  timeOnAxis: boolean;
  timeOf: ((fact: F) => string) | null;
  first: string | null;
  last: string | null;
}

export interface Measure<F> {
  key: string;
  label: string;
  unit?: string;
  digits?: number;
  // Cộng dồn được (cột chồng, "Loại khác" là tổng); tỷ lệ, số người thì không.
  additive?: boolean;
  // Có thì cho chọn Trung bình, nhãn nói rõ trung bình trên đơn vị nào.
  avgLabel?: string;
  value: (facts: F[], agg: Agg, ctx: MeasureContext<F>) => number | null;
}

const round = (n: number) => Math.round(n * 100) / 100;

// Chỉ số cộng dồn: Tổng hoặc Trung bình trên số dòng dữ liệu.
export function sumOf<F>(pick: (fact: F) => number) {
  return (facts: F[], agg: Agg) => {
    const total = facts.reduce((sum, f) => sum + pick(f), 0);
    return round(agg === 'avg' ? (facts.length ? total / facts.length : 0) : total);
  };
}

// Chỉ số tồn (quân số đầu kỳ, cuối kỳ): cộng theo phòng ban, nhưng theo thời gian thì lấy tháng đầu hoặc tháng cuối.
// Thời gian nằm trên trục thì lấy trong chính nhóm (ô một tháng, dòng tổng nhiều tháng); không thì lấy tháng đầu, cuối của cả báo cáo.
export function stockOf<F>(pick: (fact: F) => number, at: 'first' | 'last') {
  return (facts: F[], _agg: Agg, ctx: MeasureContext<F>) => {
    if (!ctx.timeOf) return facts.reduce((sum, f) => sum + pick(f), 0);
    const own = facts.map(ctx.timeOf).sort();
    const month = ctx.timeOnAxis ? (at === 'first' ? own[0] : own.at(-1)) : ctx[at];
    return facts.filter((f) => ctx.timeOf!(f) === month).reduce((sum, f) => sum + pick(f), 0);
  };
}

export const distinctOf =
  <F>(pick: (fact: F) => string) =>
  (facts: F[]) =>
    new Set(facts.map(pick)).size;

export const ratioOf =
  <F>(part: (fact: F) => number, whole: (fact: F) => number) =>
  (facts: F[]) => {
    const below = facts.reduce((sum, f) => sum + whole(f), 0);
    return below ? round((facts.reduce((sum, f) => sum + part(f), 0) / below) * 100) : null;
  };

export function sortValues<F>(dimension: Dimension<F>, values: Iterable<string>) {
  const list = [...new Set(values)];
  return list.sort(dimension.order ?? (dimension.time ? (a, b) => a.localeCompare(b) : (a, b) => a.localeCompare(b, 'vi')));
}

export interface PivotConfig {
  rows: string;
  cols: string | null;
  measure: string;
  agg: Agg;
}

export interface PivotResult {
  rowKeys: string[];
  colKeys: string[];
  // Giá trị của một nhóm: rows, cols là danh sách giá trị gộp lại (null là tất cả), nhờ vậy dòng tổng và "Loại khác" tính đúng cả với tỷ lệ.
  value: (rows: string[] | null, cols: string[] | null) => number | null;
}

export function pivot<F>(facts: F[], dimensions: Dimension<F>[], measures: Measure<F>[], config: PivotConfig): PivotResult {
  const rowDim = dimensions.find((d) => d.key === config.rows)!;
  const colDim = config.cols ? (dimensions.find((d) => d.key === config.cols) ?? null) : null;
  const measure = measures.find((m) => m.key === config.measure)!;
  const timeDim = dimensions.find((d) => d.time) ?? null;
  const times = timeDim ? sortValues(timeDim, facts.map(timeDim.value)) : [];
  const ctx: MeasureContext<F> = {
    timeOnAxis: Boolean(timeDim && (timeDim.key === rowDim.key || timeDim.key === colDim?.key)),
    timeOf: timeDim?.value ?? null,
    first: times[0] ?? null,
    last: times.at(-1) ?? null,
  };
  const cache = new Map<string, number | null>();
  return {
    rowKeys: sortValues(rowDim, [...(rowDim.domain ?? []), ...facts.map(rowDim.value)]),
    colKeys: colDim ? sortValues(colDim, [...(colDim.domain ?? []), ...facts.map(colDim.value)]) : [],
    value(rows, cols) {
      const key = `${rows?.join('\u0001') ?? '*'}\u0002${cols?.join('\u0001') ?? '*'}`;
      if (!cache.has(key)) {
        const rowSet = rows ? new Set(rows) : null;
        const colSet = cols && colDim ? new Set(cols) : null;
        const group = facts.filter((f) => (!rowSet || rowSet.has(rowDim.value(f))) && (!colSet || colSet.has(colDim!.value(f))));
        cache.set(key, group.length ? measure.value(group, config.agg, ctx) : null);
      }
      return cache.get(key)!;
    },
  };
}
