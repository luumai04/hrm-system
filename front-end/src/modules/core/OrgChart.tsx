import { Building2, ChevronRight, List, Network, Users } from 'lucide-react';
import { t } from '@i18n';
import { EmptyBlock, PersonAvatar } from '@/components/data/page';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/lib/auth';
import type { EmployeeRow } from './EmployeesPage';
import type { DepartmentNode } from './OrgPage';

// Chuỗi phòng ban từ gốc tới phòng có id, để dựng breadcrumb và mở sẵn nhánh trong cây.
export function pathTo(tree: DepartmentNode[], id: number): DepartmentNode[] {
  for (const node of tree) {
    if (node.id === id) return [node];
    const sub = pathTo(node.children, id);
    if (sub.length) return [node, ...sub];
  }
  return [];
}

// Số người của phòng tính cả phòng con.
export const total = (node: DepartmentNode): number => node.employeeCount + node.children.reduce((sum, c) => sum + total(c), 0);

function DepartmentCard({ node, onOpen }: { node: DepartmentNode; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} className="bg-card hover:border-primary/40 group flex w-full items-start gap-3 rounded-xl border p-4 text-left shadow-xs transition-[border-color,box-shadow] duration-150 hover:shadow-md">
      <span className="tone-info flex size-10 flex-none items-center justify-center rounded-lg">
        <Building2 aria-hidden className="size-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold">{node.name}</span>
        <span className="text-muted-foreground block truncate text-xs">{node.headName ? t('Trưởng phòng: {headName}', { headName: node.headName }) : t('Chưa có Trưởng phòng')}</span>
        <span className="text-muted-foreground mt-2 flex flex-wrap gap-x-3 text-xs">
          <span className="inline-flex items-center gap-1">
            <Users aria-hidden className="size-3.5" />
            <span className="num">{total(node)}</span> {t('người')}
          </span>
          {node.children.length ? (
            <span className="inline-flex items-center gap-1">
              <Network aria-hidden className="size-3.5" />
              <span className="num">{node.children.length}</span> {t('phòng con')}
            </span>
          ) : null}
        </span>
      </span>
      <ChevronRight aria-hidden className="text-muted-foreground group-hover:text-primary mt-2 size-5 flex-none" />
    </button>
  );
}

// Sơ đồ tổ chức drill-down: mỗi lần xem một cấp, bấm phòng ban để đi sâu, bấm breadcrumb để quay lên.
// Phòng đang xem dùng chung bộ lọc phòng ban với danh sách, nên chuyển sang Danh sách vẫn đúng phòng.
export function OrgChart({ tree, value, onChange, people, onShowList }: { tree: DepartmentNode[]; value: string; onChange: (id: string) => void; people?: EmployeeRow[]; onShowList: () => void }) {
  const { me } = useAuth();
  if (!tree.length) return <EmptyBlock>{t('Chưa có phòng ban. Tạo phòng ban ở mục Cấu hình, Tổ chức.')}</EmptyBlock>;
  const path = value ? pathTo(tree, Number(value)) : [];
  const current = path.at(-1);
  const children = current ? current.children : tree;
  // Trưởng phòng lên đầu.
  const members = current ? (people ?? []).filter((p) => p.departmentId === current.id).sort((a, b) => Number(b.id === current.headEmployeeId) - Number(a.id === current.headEmployeeId)) : [];
  return (
    <div className="space-y-4">
      <nav aria-label={t('Vị trí trong sơ đồ')} className="flex flex-wrap items-center gap-1 text-sm">
        <button type="button" onClick={() => onChange('')} className={current ? 'text-primary hover:underline' : 'font-semibold'}>
          {me?.company.name ?? t('Toàn công ty')}
        </button>
        {path.map((node, index) => (
          <span key={node.id} className="inline-flex items-center gap-1">
            <ChevronRight aria-hidden className="text-muted-foreground size-4" />
            {index === path.length - 1 ? (
              <span className="font-semibold">{node.name}</span>
            ) : (
              <button type="button" onClick={() => onChange(String(node.id))} className="text-primary hover:underline">
                {node.name}
              </button>
            )}
          </span>
        ))}
      </nav>

      {current ? (
        <section className="bg-card rounded-xl border p-4 shadow-xs">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h2>
                {current.name} <span className="code text-muted-foreground text-xs font-normal">{current.code}</span>
              </h2>
              <p className="text-muted-foreground text-sm">
                {current.headName ? t('Trưởng phòng: {headName}', { headName: current.headName }) : t('Chưa có Trưởng phòng')}{t('. {employeeCount} người trực thuộc, {current} người tính cả phòng con.', { employeeCount: current.employeeCount, current: total(current) })}
              </p>
              {current.description ? <p className="mt-1 text-sm">{current.description}</p> : null}
            </div>
            <Button variant="outline" size="sm" onClick={onShowList}>
              <List />
              {t('Xem dạng danh sách')}
            </Button>
          </div>
          {members.length ? (
            <ul className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {members.map((p) => (
                <li key={p.id} className="flex items-center gap-2.5 rounded-lg border px-3 py-2">
                  <PersonAvatar name={p.fullName} fileId={p.avatarFileId} className="size-8 text-xs" />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{p.fullName}</span>
                    <span className="text-muted-foreground block truncate text-xs">{p.id === current.headEmployeeId ? t('Trưởng phòng') : p.positionName}</span>
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      ) : null}

      <div>
        <h3 className="text-muted-foreground mb-2 text-xs font-semibold">{current ? t('Phòng ban con') : t('Các phòng ban cấp 1')}</h3>
        {children.length ? (
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {children.map((node) => (
              <li key={node.id}>
                <DepartmentCard node={node} onOpen={() => onChange(String(node.id))} />
              </li>
            ))}
          </ul>
        ) : (
          <EmptyBlock icon={Network}>{t('{name} không có phòng ban con.', { name: current?.name })}</EmptyBlock>
        )}
      </div>
    </div>
  );
}
