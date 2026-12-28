import { useEffect, useRef } from 'react';
import { t } from '@i18n';
import { EmptyBlock } from '@/components/data/page';
import { fmtDate, fmtNumber, todayText, weekdayOf } from '@/lib/format';
import { cn } from '@/lib/utils';
import { toneLabels, ToneLegend, type DayTone } from './shared';

interface MatrixCell {
  first: string | null;
  last: string | null;
  shifts: { code: string; name: string; startTime: string; endTime: string }[];
  leaveCode: string | null;
  workValue: number;
  // Bán thời gian: ô là số ca có chấm công thay vì số công.
  unit: 'WORK' | 'SHIFT';
  edited: boolean;
  tone: DayTone;
}

export interface MatrixRow {
  employeeId: number;
  code: string;
  fullName: string;
  departmentName: string;
  workType: 'FULL_TIME' | 'PART_TIME';
  cells: Record<string, MatrixCell>;
}

export interface MatrixData {
  days: { date: string; type: string }[];
  rows: MatrixRow[];
}

export type MatrixMode = 'TIME' | 'SHIFT' | 'WORK';

function CellContent({ cell, mode }: { cell: MatrixCell; mode: MatrixMode }) {
  if (mode === 'SHIFT') {
    return cell.shifts.map((s) => <span key={s.code} className="block">{s.startTime}–{s.endTime}</span>);
  }
  if (mode === 'WORK') return cell.workValue ? <span className="font-medium">{fmtNumber(cell.workValue)}{cell.unit === 'SHIFT' ? ` ${t('ca')}` : ''}{cell.edited ? '*' : ''}</span> : null;
  if (!cell.first) return cell.leaveCode;
  return (
    <>
      <span className="block">{cell.first}</span>
      {cell.last ? <span className="block">{cell.last}</span> : null}
    </>
  );
}

// Bảng chấm công: ghim cột nhân viên và dòng ngày để cuộn ngang dọc vẫn biết đang xem ô nào.
// Đổi chế độ xem chỉ đổi cách vẽ, cùng một dữ liệu đã tải.
export function TimesheetMatrix({ data, mode, onPick }: { data: MatrixData; mode: MatrixMode; onPick: (row: MatrixRow, date: string) => void }) {
  const frame = useRef<HTMLDivElement>(null);
  const firstDay = data.days[0]?.date;
  const hasRows = data.rows.length > 0;

  // HR mở bảng chủ yếu để xem hôm nay. Chỉ cuộn khi đổi kỳ, đổi chế độ, không cuộn khi dữ liệu tải lại.
  useEffect(() => {
    const column = frame.current?.querySelector<HTMLElement>('[data-today]');
    if (column) frame.current!.scrollLeft = column.offsetLeft - frame.current!.clientWidth / 2;
  }, [firstDay, mode, hasRows]);

  if (!hasRows) return <EmptyBlock>{t('Không có nhân viên phù hợp với bộ lọc.')}</EmptyBlock>;
  const today = todayText();
  const colored = mode !== 'SHIFT';
  return (
    <>
      <div ref={frame} className="max-h-[calc(100dvh-19rem)] min-h-64 md:max-h-[calc(100dvh-20.5rem)] overflow-auto rounded-t-xl">
        <table className="border-separate border-spacing-0 text-sm">
          <thead>
            <tr>
              <th className="bg-muted sticky top-0 left-0 z-30 border-r border-b px-3 py-2 text-left text-xs font-semibold">{t('Nhân viên')}</th>
              {data.days.map((d) => (
                <th key={d.date} data-today={d.date === today || undefined} className={cn('sticky top-0 z-20 border-b px-1 py-1.5 text-center text-xs font-medium', mode === 'SHIFT' ? 'min-w-[88px]' : 'min-w-[54px]', d.date === today ? 'bg-primary-soft text-primary' : d.type === 'WORK' ? 'bg-muted' : 'bg-muted text-destructive/80')}>
                  <div className="num text-sm font-semibold">{Number(d.date.slice(8, 10))}</div>
                  <div>{weekdayOf(d.date)}</div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.rows.map((row) => (
              <tr key={row.employeeId}>
                <th scope="row" className="bg-card sticky left-0 z-10 max-w-36 min-w-36 border-r border-b px-3 py-1.5 text-left font-normal md:max-w-56 md:min-w-56">
                  <span className="block truncate font-medium">{row.fullName}</span>
                  <span className="text-muted-foreground block truncate text-xs"><span className="code">{row.code}</span>, {row.workType === 'PART_TIME' ? t('Bán thời gian, ') : ''}{row.departmentName}</span>
                </th>
                {data.days.map(({ date }) => {
                  const cell = row.cells[date];
                  const label = `${row.fullName}, ${weekdayOf(date)} ${fmtDate(date)}: ${toneLabels[cell.tone]}`;
                  return (
                    <td key={date} className={cn('border-rule border-b p-0.5', date === today && 'bg-primary-soft')}>
                      <button
                        type="button"
                        title={label}
                        aria-label={label}
                        onClick={() => onPick(row, date)}
                        className={cn('num flex min-h-10 w-full cursor-pointer flex-col items-center justify-center rounded px-0.5 text-xs leading-tight whitespace-nowrap transition-opacity duration-150 hover:opacity-70', colored && cell.tone !== 'none' && `tone-${cell.tone}`)}
                      >
                        <CellContent cell={cell} mode={mode} />
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {colored ? <div className="border-t p-3"><ToneLegend /></div> : null}
    </>
  );
}
