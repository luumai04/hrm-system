import { inArray, or, type SQL } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import { t } from '../../../shared/i18n/index.ts';
import { SYSTEM, type Actor } from '../../../shared/actor.ts';
import { audit } from '../../../shared/audit.ts';
import { nowStr } from '../../../shared/clock.ts';
import { tx } from '../../../shared/db.ts';
import { AppError, fail, forbidden, notFound } from '../../../shared/errors.ts';
import type { Notice, Notifier } from '../../../shared/notifier.ts';
import { REQUEST_BASES } from '../../../shared/request-bases.ts';
import { requestCode } from '../../../shared/sequence.ts';
import { createStateMachine } from '../../../shared/state-machine.ts';
import { actsAsHr, inScope, scopeIds } from './access.ts';
import * as repo from '../models/approval.repo.ts';
import * as employees from '../models/employee.repo.ts';
import * as org from '../models/org.repo.ts';
import * as fieldValues from '../models/request-value.repo.ts';
import type { FieldValue } from '../models/request-fields.ts';
import type { Submission } from './form-submit.ts';
import { approvalProgress, approvedSlots, isLevelDone, pendingSlots, resolveLevels, type ApprovalLevel, type ApproverSlot } from '../models/policy.ts';
import type { ApprovalAction, ApprovalType, ApproverKind, Decision, LevelMode, RequestStatus, RequestValues } from '../models/schema.ts';

export type { Decision, RequestStatus };

export const REQUEST_LABELS: Record<RequestStatus, string> = {
  PENDING: 'Chờ duyệt',
  APPROVED: 'Đã duyệt',
  REJECTED: 'Từ chối',
  CANCELLED: 'Đã hủy',
  EXPIRED: 'Hết hạn',
  COMPLETED: 'Hoàn thành',
};

const RESIGNED_REASON = 'Nhân viên đã nghỉ việc';

export const APPROVER_KINDS: Record<ApproverKind, string> = { MANAGER: 'Quản lý trực tiếp', UPPER_MANAGER: 'Quản lý cấp trên', HEAD: 'Trưởng phòng', ROLE: 'Vai trò', EMPLOYEE: 'Người cụ thể' };
export const LEVEL_MODES: Record<LevelMode, string> = { SEQUENCE: 'Tất cả (lần lượt)', ANY: 'Hoặc (một người là đủ)', ALL: 'Song song (tất cả cùng duyệt)' };

// Bảng chuyển trạng thái chung của yêu cầu (ATT mục 6.7, LVO mục 6.6).
export const requestMachine = createStateMachine<RequestStatus, 'APPROVE' | 'REJECT' | 'CANCEL' | 'EXPIRE' | 'COMPLETE'>(
  'Yêu cầu',
  {
    APPROVE: { from: ['PENDING'], to: 'APPROVED' },
    REJECT: { from: ['PENDING'], to: 'REJECTED' },
    CANCEL: { from: ['PENDING', 'APPROVED'], to: 'CANCELLED' },
    EXPIRE: { from: ['PENDING'], to: 'EXPIRED' },
    COMPLETE: { from: ['APPROVED'], to: 'COMPLETED' },
  },
  REQUEST_LABELS,
);

export interface ApprovalRequest {
  id: number;
  employeeId: number;
  status: RequestStatus;
  requestTypeId?: number | null;
  // Người lập đơn khi khác người trong đơn (quản lý tạo OT cho nhân viên).
  createdById?: number | null;
}

// Nhớ kết quả đọc trong một lượt tính: nhiều đơn dùng chung vai trò, quy trình, nhân viên thì chỉ đọc một lần.
export type Once = <T>(key: string, load: () => Promise<T>) => Promise<T>;
function createOnce(): Once {
  const cache = new Map<string, Promise<unknown>>();
  return <T>(key: string, load: () => Promise<T>) => {
    if (!cache.has(key)) cache.set(key, load());
    return cache.get(key) as Promise<T>;
  };
}

// Một dòng của hộp duyệt, do loại gốc tự dựng vì mỗi loại hiển thị thời gian khác nhau.
export interface PendingRow {
  id: number;
  employeeId: number;
  code: string;
  employeeName: string;
  title: string;
  detail: string;
  reason: string | null;
  createdAt: string;
  // Mở trang cần xem thêm trước khi duyệt, vd. hồ sơ có đề nghị cập nhật.
  link?: string;
  requestTypeId?: number | null;
  // Số liệu nằm ở tiêu đề mặc định; khi tên loại HR tạo thay tiêu đề thì đưa xuống dòng chi tiết.
  summary?: string;
}

// Phần khác nhau giữa các loại gốc (Strategy theo loại gốc); khung xử lý nằm ở createApprovalFlow.
export interface ApprovalSpec<R extends ApprovalRequest> {
  type: ApprovalType;
  fn: string;
  title: string;
  find(id: number): Promise<R | undefined>;
  // Quy trình duyệt của đơn; bỏ trống là theo loại đơn trong danh mục (requestTypeId).
  workflowOf?(request: R, once: Once): Promise<number>;
  // Offer tính "Trưởng phòng" theo phòng đang tuyển, không theo phòng của người soạn (chốt 17/12/2026).
  departmentOf?(request: R): Promise<number>;
  // Số liệu để rẽ nhánh cấp duyệt; loại đơn không có số ngày, số tiền thì bỏ trống.
  values?(request: R): RequestValues;
  // Loại đơn giấu nội dung riêng với một số người xem được đơn (lý do nghỉ); bỏ trống là ai xem được đơn thì xem được trường.
  canSeeFields?(actor: Actor, request: R): boolean | Promise<boolean>;
  // Trang người duyệt cấp kế mở ra; bỏ trống là màn Đơn từ.
  link?: string;
  setStatus(id: number, status: RequestStatus, decision: Decision): Promise<unknown>;
  assertOpen(request: R): Promise<void>;
  canCancel(actor: Actor, request: R): boolean | Promise<boolean>;
  // HR hủy được đơn đã duyệt của người khác khi thực tế đã đổi, bắt buộc lý do (chủ dự án chốt 02/01/2027).
  hrCancelsApproved?: boolean;
  // Đơn đang chờ mà HR hủy được, vd. đơn nghỉ HR tạo hộ nhầm; cũng bắt buộc lý do (chủ dự án chốt 02/01/2027).
  hrCancelsPending?(request: R): Promise<boolean>;
  // Đơn chờ duyệt của các nhân viên, cho hộp duyệt và nhắc đơn quá hạn.
  pending(employeeIds: number[]): Promise<PendingRow[]>;
  // Đơn còn chờ có ngày trong kỳ công: chốt kỳ thì hết hạn. Loại không gắn với kỳ công (xin nghỉ việc) bỏ trống.
  pendingInRange?(from: string, to: string): Promise<R[]>;
  afterApprove?(request: R, actor: Actor): Promise<void>;
  afterReject?(request: R, actor: Actor, reason: string): Promise<void>;
  afterCancel?(request: R, actor: Actor, reason: string | null): Promise<void>;
  afterExpire?(request: R): Promise<void>;
}

// Mỗi loại gốc đăng ký spec của mình khi module dựng service, để hộp duyệt chỉ cần loại gốc và mã đơn.
const specs = new Map<ApprovalType, ApprovalSpec<ApprovalRequest>>();

// Các trường chung của dòng hộp duyệt lấy thẳng từ bản ghi đơn.
export const pendingPick = (r: { id: number; employeeId: number; code: string; reason: string | null; createdAt: string; requestTypeId?: number | null }) => ({ id: r.id, employeeId: r.employeeId, code: r.code, reason: r.reason, createdAt: r.createdAt, requestTypeId: r.requestTypeId });

// Tên loại đơn hiện thay cho tên đơn gốc, theo typeName khai báo ở shared/request-bases.ts.
export async function customTypeNames() {
  const named = (item: { base: ApprovalType; isSystem: boolean }) => REQUEST_BASES[item.base].typeName === 'ALWAYS' || (REQUEST_BASES[item.base].typeName === 'CUSTOM' && !item.isSystem);
  return new Map((await repo.listRequestTypes()).filter(named).map((item) => [item.id, item.name]));
}

// Hộp duyệt đọc qua bảng đăng ký nên thêm loại gốc mới không phải sửa nơi đọc.
export async function pendingRequests(employeeIds: number[]) {
  const rows: (PendingRow & { type: ApprovalType; fields: FieldValue[] })[] = [];
  const names = await customTypeNames();
  for (const [type, spec] of specs) {
    const pending = await spec.pending(employeeIds);
    const fields = await fieldValues.valuesOfMany(type, pending.map((r) => r.id));
    for (const [id, list] of fields) fields.set(id, fieldValues.shown(list));
    rows.push(
      ...pending.map((r) => {
        const name = names.get(r.requestTypeId ?? 0);
        const detail = name && r.summary ? `${r.summary}, ${r.detail}` : r.detail;
        return { ...r, title: t(name ?? r.title), detail, type, fields: fields.get(r.id) ?? [] };
      }),
    );
  }
  return rows.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

// F18.1, ATT mục 6.6: chốt kỳ công thì mọi đơn còn chờ có ngày trong kỳ chuyển Hết hạn.
export async function expirePendingInRange(from: string, to: string) {
  for (const spec of specs.values()) {
    for (const request of (await spec.pendingInRange?.(from, to)) ?? []) await expireRequest(spec, request);
  }
}

async function expireRequest(spec: ApprovalSpec<ApprovalRequest>, request: ApprovalRequest) {
  const status = requestMachine.next(request.status, 'EXPIRE');
  await spec.setStatus(request.id, status, {});
  await spec.afterExpire?.(request);
  await audit(SYSTEM, `Hết hạn ${spec.title.toLowerCase()}`, spec.fn, request.id, request.status, { status });
}

// --- Quy trình của loại đơn ------------------------------------------------------

export async function defaultWorkflowId(type: ApprovalType) {
  return (await repo.findDefaultWorkflow(type))!.id;
}

// Đơn tạo trước khi có danh mục loại đơn (requestTypeId null) dùng quy trình mặc định của loại gốc.
export async function workflowOfType(type: ApprovalType, requestTypeId: number | null) {
  const row = requestTypeId ? await repo.findRequestType(requestTypeId) : undefined;
  return row?.workflowId ?? defaultWorkflowId(type);
}

// Loại đơn người gửi chọn phải đúng loại gốc và đang dùng; không chọn là loại hệ thống.
export async function requestTypeFor(type: ApprovalType, requestTypeId?: number | null) {
  if (!requestTypeId) return (await repo.findSystemType(type))?.id ?? null;
  const row = await repo.findRequestType(requestTypeId);
  if (!row || row.base !== type) fail('VALIDATION', 'Loại đơn không đúng.');
  if (row.status !== 'ACTIVE') fail('VALIDATION', t('Loại đơn {name} đã ngừng sử dụng.', { name: row.name }));
  return row.id;
}

// --- Người duyệt từng cấp ---------------------------------------------------------

async function chainOf(workflowId: number, employeeId: number, departmentId?: number, values?: RequestValues, once = createOnce(), actions: ActionRow[] = []): Promise<ApprovalLevel[]> {
  const liteOf = (id: number) => once(`employee:${id}`, async () => employees.findLite(id));
  const workflow = (await once(`workflow:${workflowId}`, async () => repo.findWorkflow(workflowId))) ?? notFound('Quy trình duyệt');
  const employee = await liteOf(employeeId);
  const manager = employee?.managerId ? await liteOf(employee.managerId) : undefined;
  const departmentOfChain = departmentId ?? employee?.departmentId;
  const department = departmentOfChain ? await once(`department:${departmentOfChain}`, async () => org.findDepartment(departmentOfChain)) : undefined;
  const roleList = await once('roles', async () => repo.roleList());
  const roleIdOf = (code: string) => roleList.find((r) => r.code === code)!.id;
  return resolveLevels(workflow.levels, {
    values,
    employeeId,
    managerId: employee?.managerId ?? null,
    upperManagerId: manager?.managerId ?? null,
    headId: department?.headEmployeeId ?? null,
    inactiveIds: await once('away', employees.awayIds),
    approvedAt: (level) => approvedSlots(actions, level),
    roles: await once('role-members', repo.roleMembers),
    hrRoleId: roleIdOf('HR'),
    boardRoleId: roleIdOf('BOARD'),
  });
}

type ActionRow = Awaited<ReturnType<typeof repo.actionsOf>>[number];

// Chuỗi tra lại mỗi lần, nên HR đổi quy trình thì áp dụng cho cấp kế tiếp của đơn đang chờ.
async function stateOf<R extends ApprovalRequest>(spec: ApprovalSpec<R>, request: R, once = createOnce(), loaded?: { fields: FieldValue[]; actions: ActionRow[] }) {
  // Trường số tiền của đơn (nếu loại đơn có) dùng để chọn cấp duyệt.
  const money = (loaded?.fields ?? (await fieldValues.valuesOf(spec.type, request.id))).find((f) => f.type === 'money');
  const values = { ...spec.values?.(request), ...(money ? { amount: money.value as number } : {}) };
  const typeId = request.requestTypeId ?? null;
  const workflowId = spec.workflowOf ? await spec.workflowOf(request, once) : await once(`workflow-of:${spec.type}:${typeId}`, () => workflowOfType(spec.type, typeId));
  const actions = loaded?.actions ?? (await repo.actionsOf(spec.type, request.id));
  const levels = await chainOf(workflowId, request.employeeId, await spec.departmentOf?.(request), values, once, actions);
  return { levels, actions, ...approvalProgress(levels, actions) };
}

async function stateByType(type: ApprovalType, request: ApprovalRequest) {
  const spec = specs.get(type)!;
  return stateOf(spec, (await spec.find(request.id)) ?? request);
}

type State = Awaited<ReturnType<typeof stateByType>>;

// Phần của cấp hiện tại mà người này còn duyệt được. Không ai tự duyệt đơn của mình.
function slotsFor(actor: Actor, state: State, requesterId: number) {
  if (!actor.employeeId || actor.employeeId === requesterId) return [];
  return pendingSlots(state.levels[state.level], state.done).filter((s) => s.employeeIds.includes(actor.employeeId!));
}

export async function isCurrentApprover(actor: Actor, type: ApprovalType, request: ApprovalRequest) {
  if (request.status !== 'PENDING') return false;
  return slotsFor(actor, await stateByType(type, request), request.employeeId).length > 0;
}

async function labeller(levels: ApprovalLevel[]) {
  const names = await employees.namesByIds(levels.flatMap((l) => l.slots.flatMap((s) => (s.employeeId ? [s.employeeId] : []))));
  const roleNames = new Map((await repo.roleList()).map((r) => [r.id, r.name]));
  return {
    short: (s: ApproverSlot) => (s.employeeId ? (names.get(s.employeeId) ?? '') : t(roleNames.get(s.roleId!) ?? '')),
    long: (s: ApproverSlot) => (s.employeeId ? (names.get(s.employeeId) ?? '') : t('Bất kỳ ai có vai trò {role}', { role: t(roleNames.get(s.roleId!) ?? '') })),
    kind: (s: ApproverSlot) => (s.kind === 'ROLE' ? t(roleNames.get(s.roleId!) ?? APPROVER_KINDS.ROLE) : t(APPROVER_KINDS[s.kind])),
  };
}
const joinOf = (mode: LevelMode) => (mode === 'ANY' ? t(' hoặc ') : mode === 'SEQUENCE' ? t(' rồi ') : t(' và '));

// Người duyệt từng cấp để hiện trước khi gửi đơn.
export async function approverNames(workflowId: number, employeeId: number, departmentId?: number, values?: RequestValues) {
  const levels = await chainOf(workflowId, employeeId, departmentId, values);
  const label = await labeller(levels);
  return levels.map((l) => l.slots.map(label.short).join(joinOf(l.mode)));
}

// Nhân viên còn phải duyệt ở cấp hiện tại của một đơn.
export async function currentApprovers(type: ApprovalType, request: ApprovalRequest) {
  const state = await stateByType(type, request);
  return [...new Set(pendingSlots(state.levels[state.level], state.done).flatMap((s) => s.employeeIds))];
}

// Tiến độ của nhiều đơn đang chờ cùng lúc (hộp duyệt, nhắc quá hạn): cấp hiện tại / tổng số cấp, có đang chờ bổ sung không,
// và những nhân viên còn phải duyệt ở cấp hiện tại (không gồm người gửi). Nhật ký, trường của đơn đọc theo lô;
// vai trò, quy trình, nhân viên dùng chung thì đọc một lần.
export async function withProgress<T extends { type: ApprovalType; id: number; employeeId: number }>(rows: T[]) {
  const once = createOnce();
  const loaded = new Map<ApprovalType, { fields: Map<number, FieldValue[]>; actions: Map<number, ActionRow[]> }>();
  for (const [type, list] of Map.groupBy(rows, (r) => r.type)) {
    const ids = list.map((r) => r.id);
    loaded.set(type, { fields: await fieldValues.valuesOfMany(type, ids), actions: await repo.actionsOfMany(type, ids) });
  }
  const result = [];
  for (const row of rows) {
    const spec = specs.get(row.type)!;
    const { fields, actions } = loaded.get(row.type)!;
    const request = (await spec.find(row.id)) ?? { id: row.id, employeeId: row.employeeId, status: 'PENDING' as const };
    const state = await stateOf(spec, request, once, { fields: fields.get(row.id) ?? [], actions: actions.get(row.id) ?? [] });
    const approverIds = [...new Set(pendingSlots(state.levels[state.level], state.done).flatMap((s) => s.employeeIds))].filter((id) => id !== row.employeeId);
    result.push({ row, level: state.level + 1, levels: state.levels.length, needsInfo: state.needsInfo, approverIds });
  }
  return result;
}

async function notifyLevel(notifier: Notifier, slots: ApproverSlot[], notice: () => Notice) {
  await notifier.toEmployees([...new Set(slots.flatMap((s) => s.employeeIds))], notice);
}

// Là một người duyệt trong quy trình của đơn, hoặc đã từng duyệt đơn này (quy trình có thể đã đổi sang người khác).
async function isApproverIn<R extends ApprovalRequest>(spec: ApprovalSpec<R>, actor: Actor, request: R) {
  const me = actor.employeeId;
  if (me === null || me === request.employeeId) return false;
  const { levels } = await stateOf(spec, request);
  if (levels.some((l) => l.slots.some((s) => s.employeeIds.includes(me)))) return true;
  return (await repo.decidedRequestIds(spec.type, me, request.id)).length > 0;
}

// Xem được đơn: trong phạm vi dữ liệu của chức năng, hoặc là người duyệt của đơn.
async function canViewRequest<R extends ApprovalRequest>(spec: ApprovalSpec<R>, actor: Actor, request: R) {
  return (await inScope(actor, spec.fn, request.employeeId)) || (await isApproverIn(spec, actor, request));
}

// Đơn giao cho người này duyệt dù người gửi nằm ngoài phạm vi dữ liệu của họ: đang chờ họ duyệt, hoặc họ đã duyệt
// (chủ dự án chốt 02/01/2027). Thiếu phần này thì hộp duyệt đếm đơn mà danh sách không có.
export async function assignedRequestIds(actor: Actor, type: ApprovalType): Promise<number[]> {
  const me = actor.employeeId;
  if (me === null) return [];
  const others = (await employees.listActive()).map((e) => e.id).filter((id) => id !== me);
  const waiting = await withProgress((await specs.get(type)!.pending(others)).map((r) => ({ type, id: r.id, employeeId: r.employeeId })));
  return [...new Set([...waiting.filter((w) => w.approverIds.includes(me)).map((w) => w.row.id), ...(await repo.decidedRequestIds(type, me))])];
}

// Điều kiện lọc danh sách đơn: như scopeWhere, cộng thêm đơn giao cho người này duyệt.
export async function requestScopeWhere(actor: Actor, type: ApprovalType, employeeColumn: AnyPgColumn, idColumn: AnyPgColumn): Promise<SQL | undefined> {
  const ids = await scopeIds(actor, specs.get(type)!.fn);
  return ids ? or(inArray(employeeColumn, ids), inArray(idColumn, await assignedRequestIds(actor, type))) : undefined;
}

const seesFields = async <R extends ApprovalRequest>(spec: ApprovalSpec<R>, actor: Actor, request: R) => !spec.canSeeFields || (await spec.canSeeFields(actor, request));

export async function canSeeRequestFields(actor: Actor, type: ApprovalType, requestId: number) {
  const spec = specs.get(type);
  const request = await spec?.find(requestId);
  return Boolean(spec && request && (await canViewRequest(spec, actor, request)) && (await seesFields(spec, actor, request)));
}

// --- Khung duyệt --------------------------------------------------------------

// Template Method: khung duyệt nhiều cấp, từ chối, yêu cầu bổ sung, hủy cố định; các bước riêng do spec cung cấp.
export function createApprovalFlow<R extends ApprovalRequest>(spec: ApprovalSpec<R>, notifier: Notifier) {
  specs.set(spec.type, spec as unknown as ApprovalSpec<ApprovalRequest>);
  const load = async (id: number) => (await spec.find(id)) ?? notFound(spec.title);
  const title = spec.title.toLowerCase();

  async function currentStep(actor: Actor, request: R) {
    if (actor.employeeId === request.employeeId) forbidden('Không ai được tự duyệt yêu cầu của chính mình.');
    const state = await stateOf(spec, request);
    const slots = slotsFor(actor, state, request.employeeId);
    if (!slots.length) forbidden('Bạn không phải người duyệt ở cấp hiện tại của đơn này.');
    return { ...state, slots };
  }

  const log = (actor: Actor, request: R, level: number, action: ApprovalAction, note: string | null, slots: string[] | null = null) =>
    repo.addAction({ requestType: spec.type, requestId: request.id, level, action, actorEmployeeId: actor.employeeId, actorName: actor.name, note, slots });

  // Cấp "tất cả cùng duyệt" chỉ xong khi mọi phần đã duyệt; xong cấp cuối thì đơn được duyệt.
  const approve = (actor: Actor, id: number) =>
    tx(async () => {
      const request = await load(id);
      const status = requestMachine.next(request.status, 'APPROVE');
      const state = await currentStep(actor, request);
      await spec.assertOpen(request);
      const keys = state.slots.map((s) => s.key);
      await log(actor, request, state.level, 'APPROVE', null, keys);
      const done = new Set([...state.done, ...keys]);
      if (!isLevelDone(state.levels[state.level], done)) {
        // Cấp lần lượt: báo người kế tiếp tới lượt.
        if (state.levels[state.level].mode === 'SEQUENCE')
          await notifyLevel(notifier, pendingSlots(state.levels[state.level], done), () => ({
            code: 'NTF-APPROVAL-01',
            title: t('{title} chờ bạn duyệt (cấp {level}/{n})', { title: t(spec.title), level: state.level + 1, n: state.levels.length }),
            body: t('{name} đã duyệt phần của mình.', { name: actor.name }),
            link: spec.link ?? '/don-tu',
            email: true,
          }));
        await audit(actor, `Duyệt cấp ${state.level + 1} ${title} (chờ người cùng cấp)`, spec.fn, id, request.status, { level: state.level + 1 });
        return load(id);
      }
      if (!state.isLast) {
        const next = state.level + 1;
        await notifyLevel(notifier, pendingSlots(state.levels[next], new Set()), () => ({
          code: 'NTF-APPROVAL-01',
          title: t('{title} chờ bạn duyệt (cấp {next}/{n})', { title: t(spec.title), next: next + 1, n: state.levels.length }),
          body: t('{name} đã duyệt cấp {next}.', { name: actor.name, next }),
          link: spec.link ?? '/don-tu',
          email: true,
        }));
        await audit(actor, `Duyệt cấp ${next} ${title}`, spec.fn, id, request.status, { level: next });
        return load(id);
      }
      await spec.setStatus(id, status, { deciderId: actor.employeeId, decidedAt: nowStr(), reason: null });
      await spec.afterApprove?.(request, actor);
      await audit(actor, `Duyệt ${title}`, spec.fn, id, request.status, { status });
      return load(id);
    });

  // Duyệt ngay khi tạo (HR tạo hộ, quản lý tạo OT cho nhân viên, HR điều chỉnh công trực tiếp): ghi duyệt thay ở mọi cấp
  // để quy trình vẫn cho biết đúng ai đã duyệt. Người gọi kiểm tra quyền.
  async function approveOnBehalf(actor: Actor, id: number, note: string) {
    const request = await load(id);
    const status = requestMachine.next(request.status, 'APPROVE');
    if (actor.employeeId === request.employeeId) forbidden('Không ai được tự duyệt yêu cầu của chính mình.');
    await spec.assertOpen(request);
    const { levels } = await stateOf(spec, request);
    for (const [level, row] of levels.entries()) await log(actor, request, level, 'APPROVE', note, row.slots.map((s) => s.key));
    await spec.setStatus(id, status, { deciderId: actor.employeeId, decidedAt: nowStr(), reason: null });
    await spec.afterApprove?.(request, actor);
    await audit(actor, `Duyệt thay ${title}`, spec.fn, id, request.status, { status });
    return load(id);
  }

  // Một người duyệt của cấp hiện tại từ chối là đơn bị từ chối ngay, kể cả cấp "tất cả cùng duyệt" (chủ dự án chốt 13/12/2026).
  function reject(actor: Actor, id: number, reason: string) {
    if (!reason.trim()) fail('VALIDATION', 'Từ chối bắt buộc nhập lý do.');
    return tx(async () => {
      const request = await load(id);
      const status = requestMachine.next(request.status, 'REJECT');
      const state = await currentStep(actor, request);
      await spec.assertOpen(request);
      await log(actor, request, state.level, 'REJECT', reason, state.slots.map((s) => s.key));
      await spec.setStatus(id, status, { deciderId: actor.employeeId, decidedAt: nowStr(), reason });
      await spec.afterReject?.(request, actor, reason);
      await audit(actor, `Từ chối ${title}`, spec.fn, id, request.status, { status, reason });
      return load(id);
    });
  }

  // Người duyệt hỏi thêm thông tin: đơn vẫn Chờ duyệt, gắn nhãn Chờ bổ sung và báo người gửi.
  function requestInfo(actor: Actor, id: number, note: string) {
    if (!note) fail('VALIDATION', 'Vui lòng nhập nội dung cần bổ sung.');
    return tx(async () => {
      const request = await load(id);
      if (request.status !== 'PENDING') fail('VALIDATION', 'Chỉ yêu cầu bổ sung cho đơn đang chờ duyệt.');
      const state = await currentStep(actor, request);
      await log(actor, request, state.level, 'REQUEST_INFO', note);
      await notifier.toEmployees([request.employeeId], () => ({ code: 'NTF-APPROVAL-02', title: t('{title} cần bổ sung thông tin', { title: t(spec.title) }), body: note, link: '/don-tu', email: true }));
      await audit(actor, `Yêu cầu bổ sung ${title}`, spec.fn, id, null, { note });
      return load(id);
    });
  }

  // Người gửi trả lời yêu cầu bổ sung; người còn phải duyệt ở cấp hiện tại nhận thông báo.
  function supplement(actor: Actor, id: number, note: string) {
    if (!note) fail('VALIDATION', 'Vui lòng nhập nội dung bổ sung.');
    return tx(async () => {
      const request = await load(id);
      if (actor.employeeId !== request.employeeId) forbidden('Chỉ người gửi đơn được bổ sung thông tin.');
      const state = await stateOf(spec, request);
      if (request.status !== 'PENDING' || !state.needsInfo) fail('VALIDATION', 'Đơn không có yêu cầu bổ sung nào đang chờ.');
      await log(actor, request, state.level, 'SUPPLEMENT', note);
      await notifyLevel(notifier, pendingSlots(state.levels[state.level], state.done), () => ({ code: 'NTF-APPROVAL-03', title: t('{name} đã bổ sung thông tin {title}', { name: actor.name, title: t(spec.title).toLowerCase() }), body: note, link: '/don-tu' }));
      await audit(actor, `Bổ sung ${title}`, spec.fn, id, null, { note });
      return load(id);
    });
  }

  const isOwner = (actor: Actor, request: R) => actor.employeeId === (request.createdById ?? request.employeeId);

  // HR hủy đơn của người khác: đơn đã duyệt, hoặc đơn đang chờ mà loại gốc cho phép.
  const hrCancels = async (request: R) => (request.status === 'APPROVED' ? Boolean(spec.hrCancelsApproved) : Boolean(await spec.hrCancelsPending?.(request)));

  // Nút Hủy hiện với người tạo đơn theo chính sách hủy của loại gốc, và với HR trên đơn HR hủy được khi kỳ công còn mở.
  async function showsCancel(actor: Actor, request: R) {
    if (!requestMachine.can(request.status, 'CANCEL') || !(await spec.canCancel(actor, request))) return false;
    if (isOwner(actor, request)) return true;
    if (!actsAsHr(actor) || !(await hrCancels(request))) return false;
    try {
      await spec.assertOpen(request);
      return true;
    } catch (error) {
      if (error instanceof AppError) return false;
      throw error;
    }
  }

  const canView = (actor: Actor, request: R) => canViewRequest(spec, actor, request);

  // Quy trình duyệt cho màn chi tiết: từng cấp, từng người duyệt trong cấp, trạng thái, nhật ký trao đổi.
  async function trail(actor: Actor, id: number) {
    const request = await load(id);
    if (!(await canView(actor, request))) forbidden();
    const state = await stateOf(spec, request);
    const label = await labeller(state.levels);
    const fields = (await seesFields(spec, actor, request)) ? fieldValues.shown(await fieldValues.valuesOf(spec.type, id)) : [];
    const legacyApproved = request.status === 'APPROVED' && !state.actions.some((a) => a.action === 'APPROVE');
    const canDecide = request.status === 'PENDING' && slotsFor(actor, state, request.employeeId).length > 0;
    return {
      fields,
      level: state.level + 1,
      levels: state.levels.length,
      needsInfo: request.status === 'PENDING' && state.needsInfo,
      canDecide,
      canSupplement: request.status === 'PENDING' && state.needsInfo && actor.employeeId === request.employeeId,
      canCancel: await showsCancel(actor, request),
      steps: state.levels.map((level, index) => {
        const approvals = state.actions.filter((a) => a.action === 'APPROVE' && a.level === index);
        const rejected = state.actions.find((a) => a.action === 'REJECT' && a.level === index);
        // Đơn đã duyệt thì mọi cấp đã xong, kể cả khi người duyệt của cấp đổi sau đó.
        const complete = request.status === 'APPROVED' || isLevelDone(level, approvedSlots(state.actions, index));
        const status = complete ? 'APPROVED' : rejected ? 'REJECTED' : request.status === 'PENDING' && index === state.level ? 'CURRENT' : 'WAITING';
        const decided = rejected ? [...approvals, rejected] : approvals;
        // Cấp lần lượt: chỉ người đang tới lượt là CURRENT.
        const waiting = new Set(pendingSlots(level, approvedSlots(state.actions, index)).map((s) => s.key));
        return {
          level: index + 1,
          mode: level.mode,
          modeLabel: t(LEVEL_MODES[level.mode]),
          status,
          approverName: level.slots.map(label.long).join(joinOf(level.mode)),
          kindLabel: [...new Set(level.slots.map(label.kind))].join(', '),
          actorName: decided.map((a) => a.actorName).join(', ') || null,
          at: decided.at(-1)?.at ?? null,
          note: rejected?.note ?? decided.at(-1)?.note ?? null,
          approvers: level.slots.map((s) => {
            const by = [...approvals, ...(rejected ? [rejected] : [])].find((a) => a.slots === null || a.slots.includes(s.key));
            return {
              name: label.long(s),
              kindLabel: label.kind(s),
              // Cấp đã xong hoặc đã bị từ chối thì người chưa quyết không cần quyết nữa.
              status: by?.action === 'REJECT' ? 'REJECTED' : by || legacyApproved ? 'APPROVED' : complete || rejected ? 'SKIPPED' : status === 'CURRENT' && waiting.has(s.key) ? 'CURRENT' : 'WAITING',
              actorName: by?.actorName ?? null,
              at: by?.at ?? null,
            };
          }),
        };
      }),
      actions: state.actions,
    };
  }

  // Báo người duyệt cấp đầu khi đơn vừa gửi.
  async function notifySubmitted(request: R, notice: () => Notice) {
    const state = await stateOf(spec, request);
    await notifyLevel(notifier, pendingSlots(state.levels[0], new Set()), notice);
  }

  // Ghi đơn mới: đánh mã, lưu đơn rồi lưu câu trả lời theo form. Lưu trường trước khi báo người duyệt vì số tiền quyết định cấp duyệt.
  const record = (sent: Submission, prefix: string, insert: (code: string) => Promise<R>) =>
    tx(async () => {
      const row = await insert(await requestCode(prefix));
      await sent.save(spec.type, row.id);
      return row;
    });

  // Khung gửi đơn chung: ghi đơn, báo người duyệt cấp đầu, ghi nhật ký nếu loại đơn cần.
  const submit = (actor: Actor, sent: Submission, step: { prefix: string; insert(code: string): Promise<R>; notice(row: R): () => Notice; log?: { action: string; detail: Record<string, unknown> } }) =>
    tx(async () => {
      const row = await record(sent, step.prefix, step.insert);
      await notifySubmitted(row, step.notice(row));
      if (step.log) await audit(actor, step.log.action, spec.fn, row.id, null, { requestTypeId: row.requestTypeId, version: sent.version, ...step.log.detail });
      return row;
    });

  return {
    approve,
    approveOnBehalf,
    record,
    submit,
    reject,
    requestInfo,
    supplement,
    trail,
    canView,
    notifySubmitted,
    isCurrentApprover: (actor: Actor, request: R) => isCurrentApprover(actor, spec.type, request),
    isApproverIn: (actor: Actor, request: R) => isApproverIn(spec, actor, request),
    cancel: (actor: Actor, id: number, reason: string | null = null) =>
      tx(async () => {
        const request = await load(id);
        const status = requestMachine.next(request.status, 'CANCEL');
        if (!(await spec.canCancel(actor, request))) forbidden('Yêu cầu không còn hủy được.');
        await spec.assertOpen(request);
        if (!isOwner(actor, request) && !reason?.trim() && (await hrCancels(request))) fail('VALIDATION', 'Hủy đơn của nhân viên bắt buộc nhập lý do.');
        await spec.setStatus(id, status, { reason });
        await spec.afterCancel?.(request, actor, reason);
        await log(actor, request, 0, 'CANCEL', reason);
        await audit(actor, `Hủy ${title}`, spec.fn, id, request.status, { status, reason });
        return load(id);
      }),
    // Hệ thống hủy khi người gửi nghỉ việc: không xét quyền hủy, hạn hủy hay kỳ công đã chốt.
    cancelForResignation: (request: R) =>
      tx(async () => {
        const status = requestMachine.next(request.status, 'CANCEL');
        await spec.setStatus(request.id, status, { reason: RESIGNED_REASON });
        await spec.afterCancel?.(request, SYSTEM, RESIGNED_REASON);
        await log(SYSTEM, request, 0, 'CANCEL', RESIGNED_REASON);
        await audit(SYSTEM, `Hủy ${title}`, spec.fn, request.id, request.status, { status, reason: RESIGNED_REASON });
      }),
    expire: (request: R) => expireRequest(spec as unknown as ApprovalSpec<ApprovalRequest>, request),
  };
}
