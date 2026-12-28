import { t } from '@i18n';
import { fmtNumber } from '@/lib/format';
import type { Dimension, Measure, PivotResult } from './pivot';

interface Props<F> {
  result: PivotResult;
  rowDim: Dimension<F>;
  colDim: Dimension<F> | null;
  measure: Measure<F>;
}

export const cellText = (value: number | null, digits = 2) => (value === null ? '' : fmtNumber(value, digits));
export const nameOf = <F,>(dimension: Dimension<F>, value: string) => dimension.format?.(value) ?? value;

// Bảng pivot: cột đầu ghim bên trái, có cột Tổng và dòng Tổng. Ô trống là không có dữ liệu, khác với số 0.
export function PivotTable<F>({ result, rowDim, colDim, measure }: Props<F>) {
  const { rowKeys, colKeys, value } = result;
  const digits = measure.digits ?? 2;
  const head = 'border-b p-2 text-right font-medium whitespace-nowrap';
  const cell = 'num border-rule border-b p-2 text-right whitespace-nowrap';
  return (
    <div className="max-h-[70vh] overflow-auto">
      <table className="w-full border-separate border-spacing-0 text-sm">
        <thead className="bg-card sticky top-0 z-20">
          <tr className="text-muted-foreground text-xs">
            <th scope="col" className="bg-card sticky left-0 z-10 border-b p-2 text-left font-medium whitespace-nowrap">
              {rowDim.label}
              {colDim ? <span className="font-normal"> \ {colDim.label}</span> : null}
            </th>
            {colKeys.map((c) => (
              <th key={c} scope="col" className={head}>
                {nameOf(colDim!, c)}
              </th>
            ))}
            <th scope="col" className={head}>
              {colDim ? t('Tổng') : measure.label}
            </th>
          </tr>
        </thead>
        <tbody>
          {rowKeys.map((r) => (
            <tr key={r}>
              <th scope="row" className="bg-card border-rule sticky left-0 z-10 border-b p-2 text-left font-normal whitespace-nowrap">
                {nameOf(rowDim, r)}
              </th>
              {colKeys.map((c) => (
                <td key={c} className={cell}>
                  {cellText(value([r], [c]), digits)}
                </td>
              ))}
              <td className={`${cell} font-medium`}>{cellText(value([r], null), digits)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot className="bg-card sticky bottom-0 z-20">
          <tr className="font-semibold">
            <th scope="row" className="bg-card sticky left-0 z-10 p-2 text-left">
              {t('Tổng')}
            </th>
            {colKeys.map((c) => (
              <td key={c} className="num p-2 text-right whitespace-nowrap">
                {cellText(value(null, [c]), digits)}
              </td>
            ))}
            <td className="num p-2 text-right whitespace-nowrap">{cellText(value(null, null), digits)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

// Cùng bảng dưới dạng mảng hàng để xuất Excel.
export function pivotRows<F>({ result, rowDim, colDim, measure }: Props<F>) {
  const { rowKeys, colKeys, value } = result;
  const label = `${measure.label}${measure.unit ? ` (${measure.unit})` : ''}`;
  const header = [colDim ? `${rowDim.label} \\ ${colDim.label}` : rowDim.label, ...colKeys.map((c) => nameOf(colDim!, c)), colDim ? t('Tổng') : label];
  const rows = [...rowKeys.map((r) => [nameOf(rowDim, r), ...colKeys.map((c) => value([r], [c])), value([r], null)]), [t('Tổng'), ...colKeys.map((c) => value(null, [c])), value(null, null)]];
  return { header, rows };
}
