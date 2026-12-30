import { ChevronRight } from 'lucide-react';
import { useEffect, useState } from 'react';
import { t } from '@i18n';
import { cn } from '@/lib/utils';
import { pathTo } from './OrgChart';
import type { DepartmentNode } from './OrgPage';

function Row({ node, depth, value, expanded, onToggle, onChange }: { node: DepartmentNode; depth: number; value: string; expanded: Set<number>; onToggle: (id: number) => void; onChange: (id: string) => void }) {
  const active = value === String(node.id);
  const open = expanded.has(node.id);
  return (
    <li>
      <div className={cn('flex min-h-8 items-center rounded-md pr-2 transition-colors duration-150', active ? 'bg-primary-soft text-primary font-medium' : 'hover:bg-muted')} style={{ paddingLeft: depth * 14 }}>
        {node.children.length ? (
          <button type="button" aria-label={`${open ? t('Thu gọn') : t('Mở')} ${node.name}`} aria-expanded={open} onClick={() => onToggle(node.id)} className="text-muted-foreground hover:text-foreground flex size-7 flex-none items-center justify-center">
            <ChevronRight aria-hidden className={cn('size-4 transition-transform duration-200', open && 'rotate-90')} />
          </button>
        ) : (
          <span className="size-7 flex-none" />
        )}
        <button type="button" aria-pressed={active} onClick={() => onChange(String(node.id))} className="flex min-w-0 flex-1 items-center justify-between gap-2 py-1 text-left">
          <span className="truncate">{node.name}</span>
          <span className="num text-muted-foreground text-xs">{node.employeeCount}</span>
        </button>
      </div>
      {open && node.children.length ? (
        <ul>
          {node.children.map((child) => (
            <Row key={child.id} node={child} depth={depth + 1} value={value} expanded={expanded} onToggle={onToggle} onChange={onChange} />
          ))}
        </ul>
      ) : null}
    </li>
  );
}

// Cột lọc theo phòng ban kiểu Odoo, mở từng nhánh (drill-down); số người là nhân viên của chính phòng đó.
export function DepartmentTree({ tree, value, onChange }: { tree: DepartmentNode[]; value: string; onChange: (id: string) => void }) {
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  // Chọn phòng ở nơi khác (sơ đồ, ô lọc) thì mở sẵn các nhánh cha của nó.
  useEffect(() => {
    if (!value) return;
    setExpanded((set) => new Set([...set, ...pathTo(tree, Number(value)).map((n) => n.id)]));
  }, [value, tree]);
  // Mở sẵn tầng đầu: công ty thường chỉ có một gốc, thu gọn thì cột lọc gần như trống.
  useEffect(() => setExpanded((set) => new Set([...set, ...tree.map((n) => n.id)])), [tree]);
  const toggle = (id: number) =>
    setExpanded((set) => {
      const next = new Set(set);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  return (
    <nav aria-label={t('Lọc theo phòng ban')}>
      <button type="button" aria-pressed={!value} onClick={() => onChange('')} className={cn('flex min-h-8 w-full items-center rounded-md px-2 text-left transition-colors duration-150', !value ? 'bg-primary-soft text-primary font-medium' : 'hover:bg-muted')}>
        {t('Tất cả phòng ban')}
      </button>
      <ul className="mt-1">
        {tree.map((node) => (
          <Row key={node.id} node={node} depth={0} value={value} expanded={expanded} onToggle={toggle} onChange={onChange} />
        ))}
      </ul>
    </nav>
  );
}
