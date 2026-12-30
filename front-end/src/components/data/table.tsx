import { MoreHorizontal } from 'lucide-react';
import { Fragment, useEffect, useState, type ReactNode } from 'react';
import { t } from '@i18n';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { cn } from '@/lib/utils';
import { Button } from '../ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '../ui/dropdown-menu';
import { EmptyBlock } from './page';

export interface Column<T> {
  header: ReactNode;
  cell: (row: T) => ReactNode;
  align?: 'right' | 'center';
  width?: string;
  // Dưới 640px bảng thành danh sách hai dòng: primary ở dòng đầu, các cột còn lại ở dòng phụ.
  primary?: boolean;
  hideOnMobile?: boolean;
  // Cột chữ dài (ghi chú, lý do) được xuống dòng; cột khác giữ một dòng, bảng cuộn ngang khi chật.
  wrap?: boolean;
  // Bảng rất rộng: giữ cột này đứng yên ở mép trái khi cuộn ngang.
  pinned?: boolean;
}

interface Props<T> {
  rows: T[];
  columns: Column<T>[];
  rowKey: (row: T) => string | number;
  empty?: ReactNode;
  onRowClick?: (row: T) => void;
  actions?: (row: T) => ReactNode;
  // Gom hàng theo nhãn, giữ thứ tự xuất hiện đầu tiên; muốn thứ tự nhóm khác thì sắp rows trước.
  groupBy?: (row: T) => string;
  // Danh sách đã tải đủ thì tự chia trang; bảng lấy từng trang từ máy chủ thì dùng Pager riêng.
  pageSize?: number;
}

// Bảng rộng hơn khung thì phải có dấu hiệu còn cột bị che: wide là phải cuộn, more là bên phải còn phần chưa thấy.
function useOverflow() {
  const [table, setTable] = useState<HTMLTableElement | null>(null);
  const [state, setState] = useState({ wide: false, more: false });
  useEffect(() => {
    const box = table?.parentElement;
    if (!table || !box) return;
    const check = () => {
      const wide = box.scrollWidth > box.clientWidth + 1;
      const more = wide && box.scrollLeft + box.clientWidth < box.scrollWidth - 1;
      setState((s) => (s.wide === wide && s.more === more ? s : { wide, more }));
    };
    const observer = new ResizeObserver(check);
    observer.observe(box);
    observer.observe(table);
    box.addEventListener('scroll', check, { passive: true });
    return () => {
      observer.disconnect();
      box.removeEventListener('scroll', check);
    };
  }, [table]);
  return { ref: setTable, ...state };
}

function groupRows<T>(rows: T[], groupBy?: (row: T) => string) {
  if (!groupBy) return [{ label: '', rows }];
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const label = groupBy(row);
    groups.set(label, [...(groups.get(label) ?? []), row]);
  }
  return [...groups].map(([label, list]) => ({ label, rows: list }));
}

function GroupTitle({ label, count }: { label: string; count: number }) {
  return (
    <span className="font-medium">
      {label} <span className="num text-muted-foreground font-normal">{count}</span>
    </span>
  );
}

export function DataTable<T>({ rows, columns, rowKey, empty = t('Chưa có dữ liệu.'), onRowClick, actions, groupBy, pageSize = 50 }: Props<T>) {
  const { ref, wide, more } = useOverflow();
  const [page, setPage] = useState(1);
  useEffect(() => setPage(1), [rows.length]);
  if (!rows.length) return <EmptyBlock>{empty}</EmptyBlock>;
  const primary = columns.find((c) => c.primary) ?? columns[0];
  const secondary = columns.filter((c) => c !== primary && !c.hideOnMobile);
  const current = Math.min(page, Math.ceil(rows.length / pageSize));
  const groups = groupRows(rows.slice((current - 1) * pageSize, current * pageSize), groupBy);
  // Ô bảng không vẽ được box-shadow khi viền gộp nên vệt mờ ở mép cột ghim vẽ bằng lớp phủ.
  const pinned = (column: Column<T>) => wide && column.pinned && 'bg-card group-hover:bg-primary-soft sticky left-0 z-10 after:from-muted-foreground/15 after:absolute after:inset-y-0 after:-right-3 after:w-3 after:bg-gradient-to-r after:to-transparent';
  const pinnedAction = wide && cn('bg-card group-hover:bg-primary-soft sticky right-0 z-10', more && 'before:from-muted-foreground/15 before:absolute before:inset-y-0 before:-left-3 before:w-3 before:bg-gradient-to-l before:to-transparent');
  return (
    <>
      <div className="relative hidden sm:block">
        <Table ref={ref}>
          <TableHeader>
            <TableRow>
              {columns.map((column, index) => (
                <TableHead key={index} className={cn('h-10', column.align === 'right' && 'text-right', column.align === 'center' && 'text-center', wide && column.pinned && 'bg-muted sticky left-0 z-10')} style={{ width: column.width }}>
                  {column.header}
                </TableHead>
              ))}
              {actions ? <TableHead className={cn('w-px', wide && 'bg-muted sticky right-0 z-10')} /> : null}
            </TableRow>
          </TableHeader>
          <TableBody>
            {groups.map((group) => (
              <Fragment key={group.label}>
                {groupBy ? (
                  <TableRow className="border-rule bg-muted hover:bg-muted">
                    <TableCell colSpan={columns.length + (actions ? 1 : 0)} className="h-9 py-1.5">
                      <GroupTitle label={group.label} count={group.rows.length} />
                    </TableCell>
                  </TableRow>
                ) : null}
                {group.rows.map((row) => (
                  <TableRow key={rowKey(row)} onClick={onRowClick ? () => onRowClick(row) : undefined} className={cn('border-rule group', onRowClick && 'cursor-pointer')}>
                    {columns.map((column, index) => (
                      <TableCell key={index} className={cn('h-11 px-3 py-1.5', column.wrap ? 'max-w-md min-w-48' : 'whitespace-nowrap', column.align === 'right' && 'num text-right', column.align === 'center' && 'text-center', pinned(column))}>
                        {column.cell(row)}
                      </TableCell>
                    ))}
                    {actions ? (
                      <TableCell className={cn('py-1.5 text-right whitespace-nowrap', pinnedAction)} onClick={(event) => event.stopPropagation()}>
                        {actions(row)}
                      </TableCell>
                    ) : null}
                  </TableRow>
                ))}
              </Fragment>
            ))}
          </TableBody>
        </Table>
        {more && !actions ? <div aria-hidden className="from-muted-foreground/15 pointer-events-none absolute inset-y-0 right-0 w-3 bg-gradient-to-l to-transparent" /> : null}
      </div>
      <ul className="divide-rule divide-y sm:hidden">
        {groups.map((group) => (
          <Fragment key={group.label}>
            {groupBy ? (
              <li className="-mx-4 bg-muted px-4 py-1.5">
                <GroupTitle label={group.label} count={group.rows.length} />
              </li>
            ) : null}
            {group.rows.map((row) => (
              <li key={rowKey(row)} onClick={onRowClick ? () => onRowClick(row) : undefined} className="py-2.5">
                {/* Nút ⋯ nằm góc phải trên; nhóm nút chữ dài thì tự xuống dòng. */}
                <div className="flex flex-wrap items-start justify-between gap-x-2 gap-y-1">
                  <div className="min-w-0 flex-1 basis-40 font-medium">{primary.cell(row)}</div>
                  {actions ? (
                    <div className="flex max-w-full flex-wrap gap-2" onClick={(event) => event.stopPropagation()}>
                      {actions(row)}
                    </div>
                  ) : null}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                  {/* Điện thoại không có hàng tiêu đề nên mỗi giá trị đi kèm tên cột; nhãn trạng thái tự nói đủ nghĩa. */}
                  {secondary.map((column, index) => (
                    <span key={index} className="flex max-w-full items-baseline gap-1">
                      {column.header && column.header !== t('Trạng thái') ? <span className="text-muted-foreground flex-none">{column.header}:</span> : null}
                      <span className={cn('min-w-0', column.align === 'right' && 'num')}>{column.cell(row)}</span>
                    </span>
                  ))}
                </div>
              </li>
            ))}
          </Fragment>
        ))}
      </ul>
      <Pager page={current} size={pageSize} total={rows.length} onPage={setPage} />
    </>
  );
}

export function Pager({ page, size, total, onPage }: { page: number; size: number; total: number; onPage: (page: number) => void }) {
  if (total <= size) return null;
  const end = Math.min(page * size, total);
  return (
    <div className="text-muted-foreground mt-3 flex items-center justify-between">
      <span className="num">
        {t('{page}–{end} trên {total}', { page: (page - 1) * size + 1, end, total })}
      </span>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>
          {t('Trước')}
        </Button>
        <Button variant="outline" size="sm" disabled={end >= total} onClick={() => onPage(page + 1)}>
          {t('Sau')}
        </Button>
      </div>
    </div>
  );
}

export interface RowAction {
  label: string;
  onSelect: () => void;
  // Xóa, thu hồi: tách bằng đường kẻ, chữ đỏ, luôn đứng cuối.
  danger?: boolean;
}

// Thao tác trên một dòng gom vào nút ⋯ để mọi bảng danh mục giống nhau (chủ dự án chốt 25/12/2026).
// `header`: nút ⋯ cạnh nút chính ở tiêu đề trang, `label` là cả câu.
export function RowActions({ label, items, header }: { label: string; items: (RowAction | false | null | undefined)[]; header?: boolean }) {
  const list = items.filter((item): item is RowAction => Boolean(item));
  if (!list.length) return null;
  const normal = list.filter((item) => !item.danger);
  const danger = list.filter((item) => item.danger);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="icon" variant={header ? 'outline' : 'ghost'} className={header ? undefined : 'size-8'} aria-label={header ? label : t('Thao tác với {label}', { label })}>
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-40">
        {normal.map((item) => (
          <DropdownMenuItem key={item.label} onSelect={item.onSelect}>{item.label}</DropdownMenuItem>
        ))}
        {normal.length && danger.length ? <DropdownMenuSeparator /> : null}
        {danger.map((item) => (
          <DropdownMenuItem key={item.label} className="text-destructive focus:text-destructive" onSelect={item.onSelect}>{item.label}</DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
