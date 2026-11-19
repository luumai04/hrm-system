import { addDays } from '../../../shared/clock.ts';
import type { ApprovalAction, ApprovalStep, ApprovalType, ApproverKind } from './schema.ts';

export type ContractStatus = 'UPCOMING' | 'ACTIVE' | 'EXPIRING' | 'EXPIRED' | 'ENDED' | 'TERMINATED';

interface ContractPeriod {
  startDate: string;
  endDate: string | null;
  terminatedDate: string | null;
}

// settled: đã có hợp đồng nối tiếp hoặc nhân viên đã nghỉ, nên hết hạn không còn là việc HR phải xử lý.
export function contractStatus(c: ContractPeriod, today: string, noticeDays: number, settled: boolean): ContractStatus {
  if (c.terminatedDate && c.terminatedDate <= today) return 'TERMINATED';
  if (c.startDate > today) return 'UPCOMING';
  if (!c.endDate) return 'ACTIVE';
  if (c.endDate < today) return settled ? 'ENDED' : 'EXPIRED';
  return !settled && !c.terminatedDate && c.endDate <= addDays(today, noticeDays) ? 'EXPIRING' : 'ACTIVE';
}

const lastDayOf = (c: ContractPeriod) => c.terminatedDate ?? c.endDate ?? '9999-12-31';

export const contractsOverlap = (a: ContractPeriod, b: ContractPeriod) => a.startDate <= lastDayOf(b) && b.startDate <= lastDayOf(a);

// Một cấp duyệt đã tra ra người cụ thể; employeeId null nghĩa là nhóm HR (ai có vai trò HR cũng duyệt được).
export interface Approver {
  kind: ApproverKind;
  employeeId: number | null;
}

const DEFAULT_CHAIN: ApprovalStep[] = [{ kind: 'MANAGER' }];

// Đơn xin nghỉ việc mặc định qua Quản lý trực tiếp rồi HR; các đơn khác chỉ Quản lý trực tiếp.
export const defaultChain = (type: ApprovalType): ApprovalStep[] => (type === 'resignation' ? [{ kind: 'MANAGER' }, { kind: 'HR' }] : DEFAULT_CHAIN);

// employeeId null là cả nhóm, nên hai cấp liền nhau chỉ trùng khi cùng người hoặc cùng nhóm.
const sameApprover = (a: Approver, b: Approver) => a.employeeId === b.employeeId && (a.employeeId !== null || a.kind === b.kind);

// Cấp Ban giám đốc: ai trong nhóm cũng duyệt được. Người gửi là thành viên duy nhất thì bỏ qua như cấp rơi vào chính mình; chưa ai giữ vai trò này thì HR duyệt.
function boardStep(employeeId: number, boardIds: number[]): Approver[] {
  if (boardIds.some((id) => id !== employeeId)) return [{ kind: 'BOARD', employeeId: null }];
  return boardIds.length ? [] : [{ kind: 'HR', employeeId: null }];
}

// Quản lý trực tiếp / Trưởng phòng không có thì HR duyệt (ATT, LVO mục 2.3). Không ai tự duyệt đơn của mình
// nên cấp rơi vào chính người gửi bị bỏ qua; hai cấp liền nhau cùng một người thì gộp làm một.
export function resolveChain(steps: ApprovalStep[], who: { employeeId: number; managerId: number | null; headId: number | null; boardIds?: number[] }): Approver[] {
  const chain = steps
    .flatMap((step): Approver[] => {
      if (step.kind === 'BOARD') return boardStep(who.employeeId, who.boardIds ?? []);
      const id = step.kind === 'MANAGER' ? who.managerId : step.kind === 'HEAD' ? who.headId : step.kind === 'EMPLOYEE' ? (step.employeeId ?? null) : null;
      return [{ kind: id || step.kind === 'HR' ? step.kind : 'HR', employeeId: id ?? null }];
    })
    .filter((a) => a.employeeId !== who.employeeId)
    .filter((a, i, all) => i === 0 || !sameApprover(a, all[i - 1]));
  return chain.length ? chain : [{ kind: 'HR', employeeId: null }];
}

// Cấp hiện tại = số lần đã duyệt; đang chờ bổ sung khi lần trao đổi gần nhất là yêu cầu bổ sung.
export function approvalProgress(levels: number, actions: { action: ApprovalAction }[]) {
  const approved = actions.filter((a) => a.action === 'APPROVE').length;
  const lastTalk = actions.filter((a) => a.action === 'REQUEST_INFO' || a.action === 'SUPPLEMENT').at(-1);
  return { level: Math.min(approved, levels - 1), isLast: approved >= levels - 1, needsInfo: lastTalk?.action === 'REQUEST_INFO' };
}

// Thâm niên tính từ ngày vào làm đến hôm nay, người đã nghỉ tính đến ngày nghỉ việc.
export function seniority(joinDate: string, endDate: string) {
  if (endDate < joinDate) return { years: 0, months: 0 };
  const [y1, m1, d1] = joinDate.split('-').map(Number);
  const [y2, m2, d2] = endDate.split('-').map(Number);
  const months = (y2 - y1) * 12 + (m2 - m1) - (d2 < d1 ? 1 : 0);
  return { years: Math.floor(months / 12), months: months % 12 };
}

// CORE-05 (chủ dự án chốt): nhân viên đề nghị sửa được mọi trường Cá nhân, Liên hệ, Học vấn; trường Công việc vẫn chỉ HR sửa.
export const PERSONAL_FIELDS = [
  'fullName',
  'gender',
  'birthDate',
  'birthPlace',
  'hometown',
  'nationality',
  'ethnicity',
  'maritalStatus',
  'nationalId',
  'nationalIdDate',
  'nationalIdPlace',
  'phone',
  'personalEmail',
  'address',
  'permanentAddress',
  'emergencyName',
  'emergencyRelation',
  'emergencyPhone',
  'educationLevel',
  'major',
  'school',
] as const;

export type PersonalField = (typeof PERSONAL_FIELDS)[number];

// Chỉ giữ trường có giá trị khác hiện tại; rỗng và null coi như nhau.
export function profileChanges(current: Partial<Record<PersonalField, string | null>>, next: Partial<Record<PersonalField, string | null>>) {
  return PERSONAL_FIELDS.flatMap((field) => {
    const oldValue = current[field] ?? null;
    const newValue = next[field] ?? null;
    return oldValue === newValue ? [] : [{ field, oldValue, newValue }];
  });
}

// Trường cần có để hồ sơ được coi là hoàn thiện (giả định trong README).
const PROFILE_REQUIRED = {
  nationalId: 'Số CCCD',
  nationalIdDate: 'Ngày cấp CCCD',
  nationalIdPlace: 'Nơi cấp CCCD',
  address: 'Địa chỉ hiện tại',
  permanentAddress: 'Địa chỉ thường trú',
  emergencyName: 'Người liên hệ khẩn cấp',
  emergencyPhone: 'SĐT liên hệ khẩn cấp',
  educationLevel: 'Trình độ',
  avatarFileId: 'Ảnh đại diện',
} as const;

export const profileGaps = (employee: Partial<Record<keyof typeof PROFILE_REQUIRED, unknown>>) =>
  Object.entries(PROFILE_REQUIRED).flatMap(([field, label]) => (employee[field as keyof typeof PROFILE_REQUIRED] ? [] : [label]));

interface Person {
  id: number;
  fullName: string;
  departmentName: string;
  avatarFileId: number | null;
  birthDate: string;
  joinDate: string;
}

// HOME-04: sinh nhật, kỷ niệm năm làm việc trong tháng và người mới 30 ngày qua. Chỉ trả ngày-tháng sinh, không trả năm.
export function celebrations(people: Person[], today: string) {
  const month = today.slice(5, 7);
  const year = Number(today.slice(0, 4));
  const card = (p: Person) => ({ id: p.id, fullName: p.fullName, departmentName: p.departmentName, avatarFileId: p.avatarFileId });
  return {
    birthdays: people
      .filter((p) => p.birthDate.slice(5, 7) === month)
      .map((p) => ({ ...card(p), day: p.birthDate.slice(5), isToday: p.birthDate.slice(5) === today.slice(5) }))
      .sort((a, b) => a.day.localeCompare(b.day)),
    anniversaries: people
      .filter((p) => p.joinDate.slice(5, 7) === month && Number(p.joinDate.slice(0, 4)) < year)
      .map((p) => ({ ...card(p), day: p.joinDate.slice(5), years: year - Number(p.joinDate.slice(0, 4)) }))
      .sort((a, b) => a.day.localeCompare(b.day)),
    newcomers: people
      .filter((p) => p.joinDate <= today && p.joinDate >= addDays(today, -30))
      .map((p) => ({ ...card(p), joinDate: p.joinDate }))
      .sort((a, b) => b.joinDate.localeCompare(a.joinDate)),
  };
}

// --- Tài liệu công ty -----------------------------------------------------------------

export type VersionState = 'CURRENT' | 'UPCOMING' | 'EXPIRED';

// Bản hiện hành là bản mới nhất đã tới ngày hiệu lực; bản chưa tới ngày là sắp hiệu lực; còn lại là hết hiệu lực.
export function versionStates<T extends { version: number; effectiveDate: string }>(versions: T[], today: string): (T & { state: VersionState })[] {
  const current = versions.filter((v) => v.effectiveDate <= today).toSorted((a, b) => b.version - a.version)[0];
  return versions.map((v) => ({ ...v, state: v === current ? 'CURRENT' : v.effectiveDate > today ? 'UPCOMING' : 'EXPIRED' }));
}
