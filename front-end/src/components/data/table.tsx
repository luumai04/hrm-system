import { MoreHorizontal } from 'lucide-react';
import { Fragment, type ReactNode } from 'react';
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

export function DataTable<T>({ rows, columns, rowKey, empty = t('Chưa có dữ liệu.'), onRowClick, actions, groupBy }: Props<T>) {
  if (!rows.length) return <EmptyBlock>{empty}</EmptyBlock>;
  const primary = columns.find((c) => c.primary) ?? columns[0];
  const secondary = columns.filter((c) => c !== primary && !c.hideOnMobile);
  const groups = groupRows(rows, groupBy);
  return (
    <>
      <div className="hidden overflow-x-auto sm:block">
        <Table>
          <TableHeader>
            <TableRow>
              {columns.map((column, index) => (
                <TableHead key={index} className={cn('h-10', column.align === 'right' && 'text-right', column.align === 'center' && 'text-center')} style={{ width: column.width }}>
                  {column.header}
                </TableHead>
              ))}
              {actions ? <TableHead className="w-px" /> : null}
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
                  <TableRow key={rowKey(row)} onClick={onRowClick ? () => onRowClick(row) : undefined} className={cn('border-rule', onRowClick && 'cursor-pointer')}>
                    {columns.map((column, index) => (
                      <TableCell key={index} className={cn('h-11 px-3 py-1.5', column.wrap ? 'max-w-md min-w-48' : 'whitespace-nowrap', column.align === 'right' && 'num text-right', column.align === 'center' && 'text-center')}>
                        {column.cell(row)}
                      </TableCell>
                    ))}
                    {actions ? (
                      <TableCell className="py-1.5 text-right whitespace-nowrap" onClick={(event) => event.stopPropagation()}>
                        {actions(row)}
                      </TableCell>
                    ) : null}
                  </TableRow>
                ))}
              </Fragment>
            ))}
          </TableBody>
        </Table>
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
                <div className="font-medium">{primary.cell(row)}</div>
                <div className="text-muted-foreground mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                  {secondary.map((column, index) => (
                    <span key={index}>{column.cell(row)}</span>
                  ))}
                </div>
                {actions ? (
                  <div className="mt-2 flex flex-wrap gap-2" onClick={(event) => event.stopPropagation()}>
                    {actions(row)}
                  </div>
                ) : null}
              </li>
            ))}
          </Fragment>
        ))}
      </ul>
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
export function RowActions({ label, items }: { label: string; items: (RowAction | false | null | undefined)[] }) {
  const list = items.filter((item): item is RowAction => Boolean(item));
  if (!list.length) return null;
  const normal = list.filter((item) => !item.danger);
  const danger = list.filter((item) => item.danger);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="icon" variant="ghost" className="size-8" aria-label={t('Thao tác với {label}', { label })}>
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
