import { REQUEST_BASES } from '@/lib/labels';
import type { RequestKind } from './model';

// Màn quản lý loại đơn (chủ dự án chốt 22/12/2026): một bảng chung gồm loại nghỉ (LVO) và các loại đơn khác (CORE).
export interface LeaveType {
  id: number;
  code: string;
  name: string;
  paid: boolean;
  deductAnnual: boolean;
  countsAsWork: boolean;
  remoteWork: boolean;
  requirePunch: boolean;
  allowHalfDay: boolean;
  noticeDays: number;
  backdateDays: number;
  maxDays: number | null;
  requireAttachment: boolean;
  description: string | null;
  status: string;
  workflowId: number | null;
  isSystem: boolean;
  deletable: boolean;
}

export interface RequestType {
  id: number;
  code: string;
  name: string;
  base: RequestKind;
  workflowId: number;
  workflowName: string;
  description: string | null;
  status: string;
  isSystem: boolean;
  deletable: boolean;
}

export interface TypeRow {
  kind: 'leave' | 'request';
  id: number;
  code: string;
  name: string;
  base: RequestKind;
  group: string;
  isSystem: boolean;
  deletable: boolean;
  status: string;
  workflow: string;
  leave?: LeaveType;
  other?: RequestType;
}

interface Group {
  label: string;
  kinds: string[];
}

const DEFAULT_WORKFLOW = 'Quy trình mặc định';

// Xếp theo nhóm, rồi đơn gốc trong nhóm; loại gốc đứng đầu đơn gốc của nó, sau đó theo mã.
export function typeRows(leaves: LeaveType[], others: RequestType[], workflows: { id: number; name: string; defaultFor?: string | null }[], groups: Group[]): TypeRow[] {
  const defaultLeave = workflows.find((w) => w.defaultFor === 'leave')?.name ?? DEFAULT_WORKFLOW;
  const groupOf = (base: string) => groups.find((g) => g.kinds.includes(base));
  const rows: TypeRow[] = [
    ...leaves.map((t): TypeRow => ({ kind: 'leave', id: t.id, code: t.code, name: t.name, base: 'leave', group: groupOf('leave')?.label ?? '', isSystem: t.isSystem, deletable: t.deletable, status: t.status, workflow: workflows.find((w) => w.id === t.workflowId)?.name ?? defaultLeave, leave: t })),
    ...others.map((t): TypeRow => ({ kind: 'request', id: t.id, code: t.code, name: t.name, base: t.base, group: groupOf(t.base)?.label ?? '', isSystem: t.isSystem, deletable: t.deletable, status: t.status, workflow: t.workflowName, other: t })),
  ];
  const order = (r: TypeRow) => {
    const g = groups.findIndex((x) => x.kinds.includes(r.base));
    return [g, groups[g]?.kinds.indexOf(r.base) ?? 0, r.isSystem ? 0 : 1];
  };
  return rows.sort((a, b) => {
    const [x, y] = [order(a), order(b)];
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i]! - y[i]!;
    return a.code.localeCompare(b.code);
  });
}

export const tagOf = (r: TypeRow) => (r.isSystem ? 'Đơn gốc' : `Theo đơn gốc: ${REQUEST_BASES[r.base]}`);

export const typePath = (r: { kind: 'leave' | 'request'; id: number }) => `/don-tu/loai-don/${r.kind === 'leave' ? 'nghi' : 'don'}/${r.id}`;

export interface TypeFilters {
  group?: string;
  base?: string;
  status?: string;
  q?: string;
}

export function filterRows(rows: TypeRow[], { group, base, status, q }: TypeFilters) {
  const text = q?.trim().toLowerCase();
  return rows.filter(
    (r) => (!group || r.group === group) && (!base || r.base === base) && (!status || r.status === status) && (!text || r.code.toLowerCase().includes(text) || r.name.toLowerCase().includes(text)),
  );
}
