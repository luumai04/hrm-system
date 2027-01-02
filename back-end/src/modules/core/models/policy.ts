import { t } from '../../../shared/i18n/index.ts';
import { addDays, addMonths, diffDays, eachDay, lastDayOfMonth } from '../../../shared/clock.ts';
import type { ApprovalAction, ApprovalStep, ApprovalType, ApproverKind, ApproverRef, ContractType, LevelMode, RequestValues, WorkflowLevel } from './schema.ts';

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

// Một phần người duyệt của cấp đã tra ra người thật: ai trong employeeIds duyệt là xong phần này.
// key: E:<id> là một người, R:<id> là một vai trò.
export interface ApproverSlot {
  key: string;
  kind: ApproverKind;
  roleId: number | null;
  employeeId: number | null;
  employeeIds: number[];
}

export interface ApprovalLevel {
  mode: LevelMode;
  slots: ApproverSlot[];
}

// Dữ kiện để tra người duyệt cho một người gửi đơn.
export interface ChainFacts {
  employeeId: number;
  managerId: number | null;
  upperManagerId: number | null;
  headId: number | null;
  // Người đang tạm nghỉ hoặc đã nghỉ việc: HR duyệt thay, HR vắng hết thì Ban giám đốc (chủ dự án chốt 02/01/2027).
  inactiveIds?: number[];
  // Phần đã duyệt ở từng cấp: người duyệt xong rồi mới tạm nghỉ thì lượt duyệt vẫn tính, không chuyển cho HR.
  approvedAt?(level: number): Set<string>;
  // Vai trò -> nhân viên đang giữ vai trò.
  roles: Map<number, number[]>;
  hrRoleId: number;
  // Ban giám đốc nhận đơn khi HR cũng không còn ai duyệt được, ví dụ người HR duy nhất tự gửi (chốt 18/12/2026).
  boardRoleId?: number;
  values?: RequestValues;
}

// Mặc định trước khi HR thiết lập: Quản lý trực tiếp duyệt; đơn xin nghỉ việc thêm cấp HR (chủ dự án chốt 19/11/2026).
const PROPOSAL_BOARD_FROM = 20_000_000;

export function defaultLevels(type: ApprovalType, hrRoleId: number, boardRoleId: number): WorkflowLevel[] {
  const manager: WorkflowLevel = { mode: 'ANY', approvers: [{ kind: 'MANAGER' }] };
  const hr: WorkflowLevel = { mode: 'ANY', approvers: [{ kind: 'ROLE', roleId: hrRoleId }] };
  // Cập nhật hồ sơ: chỉ HR duyệt như CORE-05 (chủ dự án chốt 13/12/2026).
  // Đề xuất từ 20 triệu thêm Ban giám đốc (chủ dự án chốt 18/12/2026).
  if (type === 'proposal') return [manager, { mode: 'ANY', approvers: [{ kind: 'ROLE', roleId: boardRoleId }], when: { field: 'amount', min: PROPOSAL_BOARD_FROM } }];
  if (type === 'offer') return [{ mode: 'ANY', approvers: [{ kind: 'HEAD' }] }];
  // Nhu cầu tuyển dụng: HR hoặc Ban giám đốc, ai duyệt trước cũng được như trước đây (chủ dự án chốt 22/12/2026).
  if (type === 'hiring-request') return [{ mode: 'ANY', approvers: [{ kind: 'ROLE', roleId: hrRoleId }, { kind: 'ROLE', roleId: boardRoleId }] }];
  // Dịch vụ nhân sự do HR xử lý nên HR duyệt (chủ dự án chốt 22/12/2026).
  return type === 'resignation' ? [manager, hr] : type === 'profile' || type === 'hr-service' ? [hr] : [manager];
}

// Chuỗi duyệt cũ mỗi cấp một người hoặc một nhóm; HR, Ban giám đốc thành cấp vai trò.
export const levelsFromSteps = (steps: ApprovalStep[], roleIdOf: (code: 'HR' | 'BOARD') => number): WorkflowLevel[] =>
  steps.map((s) => ({
    mode: 'ANY',
    approvers: [s.kind === 'HR' || s.kind === 'BOARD' ? { kind: 'ROLE', roleId: roleIdOf(s.kind) } : s.kind === 'EMPLOYEE' ? { kind: 'EMPLOYEE', employeeId: s.employeeId ?? null } : { kind: s.kind }],
  }));

const sameSlots = (a: ApprovalLevel, b: ApprovalLevel) => a.slots.length === 1 && b.slots.length === 1 && a.slots[0].key === b.slots[0].key;

// Quản lý, Trưởng phòng, người cụ thể không có thì HR duyệt (ATT, LVO mục 2.3). Không ai tự duyệt đơn của mình nên
// phần rơi vào người gửi bị bỏ; vai trò chỉ có người gửi giữ cũng bỏ, vai trò chưa ai giữ thì HR duyệt.
// Cấp không còn ai thì bỏ; hai cấp liền nhau chỉ có cùng một người duyệt thì gộp làm một.
export function resolveLevels(levels: WorkflowLevel[], f: ChainFacts): ApprovalLevel[] {
  const isAway = (id: number) => Boolean(f.inactiveIds?.includes(id));
  const didApprove = (done: Set<string> | undefined, key: string) => Boolean(done?.has('*') || done?.has(key));
  const othersIn = (roleId: number) => (f.roles.get(roleId) ?? []).filter((id) => id !== f.employeeId);
  const roleSlot = (roleId: number, fallback: boolean, done?: Set<string>): ApproverSlot | null => {
    const slot = (id: number, employeeIds: number[]): ApproverSlot => ({ key: `R:${id}`, kind: 'ROLE', roleId: id, employeeId: null, employeeIds });
    const others = othersIn(roleId);
    if (!others.length) return f.roles.get(roleId)?.length || !fallback ? null : roleSlot(f.hrRoleId, false);
    const present = others.filter((id) => !isAway(id));
    if (present.length) return slot(roleId, present);
    if (didApprove(done, `R:${roleId}`)) return slot(roleId, others);
    const standIn = [f.hrRoleId, f.boardRoleId].find((id) => id && othersIn(id).some((member) => !isAway(member)));
    return standIn ? slot(standIn, othersIn(standIn).filter((id) => !isAway(id))) : slot(roleId, others);
  };
  const slotOf = (a: ApproverRef, done?: Set<string>): ApproverSlot | null => {
    if (a.kind === 'ROLE') return roleSlot(a.roleId ?? f.hrRoleId, a.roleId !== f.hrRoleId, done);
    const id = a.kind === 'MANAGER' ? f.managerId : a.kind === 'UPPER_MANAGER' ? f.upperManagerId : a.kind === 'HEAD' ? f.headId : (a.employeeId ?? null);
    if (id === f.employeeId) return null;
    if (id === null || (isAway(id) && !didApprove(done, `E:${id}`))) return roleSlot(f.hrRoleId, false);
    return { key: `E:${id}`, kind: a.kind, roleId: null, employeeId: id, employeeIds: [id] };
  };
  // Đơn không có số liệu mà điều kiện cần thì vẫn qua cấp đó: thà duyệt thêm còn hơn bỏ sót.
  const applies = ({ when }: WorkflowLevel) => !when || (f.values?.[when.field] ?? Infinity) >= when.min;
  const resolved: ApprovalLevel[] = [];
  for (const level of levels.filter(applies)) {
    const done = f.approvedAt?.(resolved.length);
    const slots = level.approvers.map((a) => slotOf(a, done)).filter((s): s is ApproverSlot => s !== null);
    const next = { mode: level.mode, slots: slots.filter((s, i) => slots.findIndex((o) => o.key === s.key) === i) };
    const previous = resolved.at(-1);
    if (next.slots.length && !(previous && sameSlots(next, previous))) resolved.push(next);
  }
  if (resolved.length) return resolved;
  const last = roleSlot(f.hrRoleId, false) ?? (f.boardRoleId ? roleSlot(f.boardRoleId, false) : null);
  return [{ mode: 'ANY', slots: [last ?? { key: `R:${f.hrRoleId}`, kind: 'ROLE', roleId: f.hrRoleId, employeeId: null, employeeIds: [] }] }];
}

export interface ActionLike {
  action: ApprovalAction;
  level: number;
  slots: string[] | null;
}

// Phần người duyệt đã xong ở một cấp; lượt duyệt cũ không ghi phần nào thì coi như xong cả cấp.
export const approvedSlots = (actions: ActionLike[], level: number) =>
  new Set(actions.filter((a) => a.action === 'APPROVE' && a.level === level).flatMap((a) => a.slots ?? ['*']));

export const isLevelDone = (level: ApprovalLevel, done: Set<string>) =>
  done.has('*') || (level.mode === 'ANY' ? done.size > 0 : level.slots.every((s) => done.has(s.key)));

// Cấp "một người là đủ": mọi phần đều còn chờ; cấp "tất cả": chỉ phần chưa ai duyệt.
export function pendingSlots(level: ApprovalLevel, done: Set<string>) {
  if (level.mode === 'ANY') return level.slots;
  const left = level.slots.filter((s) => !done.has(s.key));
  // Cấp lần lượt: chỉ người đầu tiên chưa duyệt tới lượt.
  return level.mode === 'SEQUENCE' ? left.slice(0, 1) : left;
}

// Cấp hiện tại là cấp đầu tiên chưa xong; đang chờ bổ sung khi lần trao đổi gần nhất là yêu cầu bổ sung.
export function approvalProgress(levels: ApprovalLevel[], actions: ActionLike[]) {
  let level = 0;
  while (level < levels.length - 1 && isLevelDone(levels[level], approvedSlots(actions, level))) level += 1;
  const lastTalk = actions.filter((a) => a.action === 'REQUEST_INFO' || a.action === 'SUPPLEMENT').at(-1);
  return { level, isLast: level === levels.length - 1, done: approvedSlots(actions, level), needsInfo: lastTalk?.action === 'REQUEST_INFO' };
}

// Thâm niên tính từ ngày vào làm đến hôm nay, người đã nghỉ tính đến ngày nghỉ việc.
export function seniority(joinDate: string, endDate: string) {
  if (endDate < joinDate) return { years: 0, months: 0 };
  const [y1, m1, d1] = joinDate.split('-').map(Number);
  const [y2, m2, d2] = endDate.split('-').map(Number);
  const months = (y2 - y1) * 12 + (m2 - m1) - (d2 < d1 ? 1 : 0);
  return { years: Math.floor(months / 12), months: months % 12 };
}

// Số tháng nằm trọn trong thời gian tạm nghỉ, tính từ tháng fromMonth đến toMonth của năm.
export function fullySuspendedMonths(periods: { from: string; to: string }[], year: number, fromMonth: number, toMonth: number) {
  let count = 0;
  for (let month = fromMonth; month <= toMonth; month += 1) {
    const prefix = `${year}-${String(month).padStart(2, '0')}`;
    const days = eachDay(`${prefix}-01`, `${prefix}-${lastDayOfMonth(year, month)}`);
    if (days.every((d) => periods.some((p) => p.from <= d && d <= p.to))) count += 1;
  }
  return count;
}

type ContractTerm = Pick<ContractPeriod, 'startDate' | 'endDate'> & { type: ContractType };
const FIXED_TERM_MONTHS = 36;
const FIXED_TERM_TIMES = 2;

// Giới hạn hợp đồng theo Bộ luật Lao động 2019: Điều 20 (xác định thời hạn tối đa 36 tháng, tối đa 2 lần), Điều 24, 25 (thử việc).
// Chỉ cảnh báo: HR ghi lý do thì vẫn lưu được (chủ dự án chốt 30/12/2026). earlier là các hợp đồng trước của cùng lần làm việc.
export function contractWarnings(contract: ContractTerm, earlier: ContractTerm[], probationDays: number): string[] {
  const { type, startDate, endDate } = contract;
  const warnings: string[] = [];
  if (type === 'FIXED_TERM' && endDate! >= addMonths(startDate, FIXED_TERM_MONTHS)) warnings.push(t('Hợp đồng xác định thời hạn dài quá {n} tháng.', { n: FIXED_TERM_MONTHS }));
  if (type === 'FIXED_TERM' && earlier.filter((c) => c.type === 'FIXED_TERM').length >= FIXED_TERM_TIMES) {
    warnings.push(t('Đã ký {n} hợp đồng xác định thời hạn, hợp đồng tiếp theo phải là không xác định thời hạn.', { n: FIXED_TERM_TIMES }));
  }
  if (type === 'PROBATION' && diffDays(startDate, endDate!) + 1 > probationDays) warnings.push(t('Thời gian thử việc dài quá {n} ngày.', { n: probationDays }));
  return warnings;
}

// Số ngày người lao động phải báo trước khi nghỉ việc (Điều 35 khoản 1): 45 ngày với hợp đồng không xác định thời hạn,
// 30 ngày với hợp đồng từ 12 tháng, 3 ngày làm việc với hợp đồng ngắn hơn; thử việc không phải báo trước.
export function resignNoticeDays({ type, startDate, endDate }: ContractTerm) {
  if (type === 'PROBATION') return 0;
  if (type === 'INDEFINITE' || !endDate) return 45;
  return addDays(endDate, 1) >= addMonths(startDate, 12) ? 30 : 3;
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
  Object.entries(PROFILE_REQUIRED).flatMap(([field, label]) => (employee[field as keyof typeof PROFILE_REQUIRED] ? [] : [t(label)]));

interface Person {
  id: number;
  fullName: string;
  departmentName: string;
  avatarFileId: number | null;
  birthDate: string;
  joinDate: string;
}

// HOME-04: sinh nhật, kỷ niệm năm làm việc trong tháng (mặc định tháng này, trợ lý hỏi được tháng khác) và người mới 30 ngày qua.
// Chỉ trả ngày-tháng sinh, không trả năm.
export function celebrations(people: Person[], today: string, ofMonth = today.slice(0, 7)) {
  const month = ofMonth.slice(5, 7);
  const year = Number(ofMonth.slice(0, 4));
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
