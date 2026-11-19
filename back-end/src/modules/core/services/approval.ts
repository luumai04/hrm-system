import { SYSTEM, type Actor } from '../../../shared/actor.ts';
import { audit } from '../../../shared/audit.ts';
import { nowStr } from '../../../shared/clock.ts';
import { tx } from '../../../shared/db.ts';
import { fail, forbidden, notFound } from '../../../shared/errors.ts';
import type { Notice, Notifier } from '../../../shared/notifier.ts';
import { createStateMachine } from '../../../shared/state-machine.ts';
import { hasRole, inScope } from './access.ts';
import * as repo from '../models/approval.repo.ts';
import * as employees from '../models/employee.repo.ts';
import * as org from '../models/org.repo.ts';
import { approvalProgress, defaultChain, resolveChain, type Approver } from '../models/policy.ts';
import type { ApprovalStep, ApprovalType, ApproverKind, Decision, RequestStatus } from '../models/schema.ts';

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

export const APPROVAL_TYPES: Record<ApprovalType, string> = { leave: 'Đơn nghỉ', ot: 'Yêu cầu OT', adjustment: 'Điều chỉnh chấm công', 'shift-change': 'Đổi ca', onsite: 'Onsite', resignation: 'Xin nghỉ việc' };
export const APPROVER_KINDS: Record<ApproverKind, string> = { MANAGER: 'Quản lý trực tiếp', HEAD: 'Trưởng phòng', HR: 'HR', BOARD: 'Ban giám đốc', EMPLOYEE: 'Người cụ thể' };

// Cấp không gắn người cụ thể thuộc về cả nhóm: HR hoặc Ban giám đốc.
const groupOf = (approver: Approver) => (approver.kind === 'BOARD' ? 'BOARD' : 'HR');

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
}

// Phần khác nhau giữa các loại yêu cầu; khung xử lý nằm ở createApprovalFlow.
export interface ApprovalSpec<R extends ApprovalRequest> {
  type: ApprovalType;
  fn: string;
  title: string;
  find(id: number): Promise<R | undefined>;
  setStatus(id: number, status: RequestStatus, decision: Decision): Promise<unknown>;
  assertOpen(request: R): Promise<void>;
  canCancel(actor: Actor, request: R): boolean | Promise<boolean>;
  afterApprove?(request: R, actor: Actor): Promise<void>;
  afterReject?(request: R, actor: Actor, reason: string): Promise<void>;
  afterCancel?(request: R, actor: Actor, reason: string | null): Promise<void>;
  afterExpire?(request: R): Promise<void>;
}

// --- Chuỗi người duyệt -------------------------------------------------------

export async function listPolicies() {
  const saved = new Map((await repo.listPolicies()).map((p) => [p.requestType, p.steps]));
  return (Object.keys(APPROVAL_TYPES) as ApprovalType[]).map((type) => ({ type, label: APPROVAL_TYPES[type], steps: saved.get(type) ?? defaultChain(type) }));
}

export async function savePolicy(actor: Actor, type: ApprovalType, steps: ApprovalStep[]) {
  if (!steps.length || steps.length > 5) fail('VALIDATION', 'Quy trình duyệt có từ 1 đến 5 cấp.');
  for (const step of steps) {
    if (step.kind !== 'EMPLOYEE') continue;
    const person = step.employeeId ? await employees.findLite(step.employeeId) : undefined;
    if (person?.status !== 'ACTIVE') fail('VALIDATION', 'Người duyệt cụ thể phải là nhân viên đang làm việc.');
  }
  const clean = steps.map((s) => (s.kind === 'EMPLOYEE' ? { kind: s.kind, employeeId: s.employeeId } : { kind: s.kind }));
  const before = await repo.findPolicy(type);
  await repo.savePolicy(type, clean);
  await audit(actor, 'Sửa quy trình duyệt', 'core.approval', null, before?.steps ?? defaultChain(type), { type, steps: clean });
  return listPolicies();
}

async function chainOf(type: ApprovalType, employeeId: number): Promise<Approver[]> {
  const steps = (await repo.findPolicy(type))?.steps ?? defaultChain(type);
  const employee = await employees.findLite(employeeId);
  const department = employee ? await org.findDepartment(employee.departmentId) : undefined;
  const boardIds = steps.some((s) => s.kind === 'BOARD') ? await employees.employeeIdsWithRole('BOARD') : [];
  return resolveChain(steps, { employeeId, managerId: employee?.managerId ?? null, headId: department?.headEmployeeId ?? null, boardIds });
}

// Chuỗi tra lại mỗi lần, nên HR đổi quy trình thì áp dụng cho cấp kế tiếp của đơn đang chờ.
async function stateOf(type: ApprovalType, request: ApprovalRequest) {
  const chain = await chainOf(type, request.employeeId);
  const actions = await repo.actionsOf(type, request.id);
  return { chain, actions, ...approvalProgress(chain.length, actions) };
}

const isApprover = (actor: Actor, approver: Approver | undefined, requesterId: number) =>
  Boolean(approver) && actor.employeeId !== requesterId && (approver!.employeeId === null ? hasRole(actor, groupOf(approver!)) : approver!.employeeId === actor.employeeId);

export async function isCurrentApprover(actor: Actor, type: ApprovalType, request: ApprovalRequest) {
  if (request.status !== 'PENDING') return false;
  const state = await stateOf(type, request);
  return isApprover(actor, state.chain[state.level], request.employeeId);
}

// Tên người duyệt từng cấp để hiện trước khi gửi đơn.
export async function approverNames(type: ApprovalType, employeeId: number) {
  const chain = await chainOf(type, employeeId);
  const names = await employees.namesByIds(chain.flatMap((a) => (a.employeeId ? [a.employeeId] : [])));
  return chain.map((a) => (a.employeeId ? (names.get(a.employeeId) ?? '') : APPROVER_KINDS[groupOf(a)]));
}

// Người duyệt cấp hiện tại; employeeId null là nhóm HR. Dùng để nhắc đơn quá hạn.
export async function currentApprover(type: ApprovalType, request: ApprovalRequest) {
  const state = await stateOf(type, request);
  return state.chain[state.level];
}

// Tiến độ cho danh sách đơn: cấp hiện tại / tổng số cấp và có đang chờ bổ sung không.
export async function approvalSummary(type: ApprovalType, request: ApprovalRequest) {
  const state = await stateOf(type, request);
  return { level: state.level + 1, levels: state.chain.length, needsInfo: request.status === 'PENDING' && state.needsInfo };
}

async function notifyApprover(notifier: Notifier, approver: Approver, notice: Notice) {
  if (approver.employeeId) await notifier.toEmployees([approver.employeeId], notice);
  else await notifier.toRole(groupOf(approver), notice);
}

// --- Khung duyệt --------------------------------------------------------------

// Template Method: khung duyệt nhiều cấp, từ chối, yêu cầu bổ sung, hủy cố định; các bước riêng do spec cung cấp.
export function createApprovalFlow<R extends ApprovalRequest>(spec: ApprovalSpec<R>, notifier: Notifier) {
  const load = async (id: number) => (await spec.find(id)) ?? notFound(spec.title);
  const title = spec.title.toLowerCase();

  async function currentStep(actor: Actor, request: R) {
    if (actor.employeeId === request.employeeId) forbidden('Không ai được tự duyệt yêu cầu của chính mình.');
    const state = await stateOf(spec.type, request);
    if (!isApprover(actor, state.chain[state.level], request.employeeId)) forbidden('Bạn không phải người duyệt ở cấp hiện tại của đơn này.');
    return state;
  }

  const log = (actor: Actor, request: R, level: number, action: 'APPROVE' | 'REJECT' | 'REQUEST_INFO' | 'SUPPLEMENT', note: string | null) =>
    repo.addAction({ requestType: spec.type, requestId: request.id, level, action, actorEmployeeId: actor.employeeId, actorName: actor.name, note });

  const approve = (actor: Actor, id: number) =>
    tx(async () => {
      const request = await load(id);
      const status = requestMachine.next(request.status, 'APPROVE');
      const state = await currentStep(actor, request);
      await spec.assertOpen(request);
      await log(actor, request, state.level, 'APPROVE', null);
      if (!state.isLast) {
        const next = state.level + 1;
        await notifyApprover(notifier, state.chain[next], {
          code: 'NTF-APPROVAL-01',
          title: `${spec.title} chờ bạn duyệt (cấp ${next + 1}/${state.chain.length})`,
          body: `${actor.name} đã duyệt cấp ${next}.`,
          link: '/don-tu',
          email: true,
        });
        await audit(actor, `Duyệt cấp ${next} ${title}`, spec.fn, id, request.status, { level: next });
        return load(id);
      }
      await spec.setStatus(id, status, { deciderId: actor.employeeId, decidedAt: nowStr(), reason: null });
      await spec.afterApprove?.(request, actor);
      await audit(actor, `Duyệt ${title}`, spec.fn, id, request.status, { status });
      return load(id);
    });

  // HR tạo hộ và duyệt luôn: ghi HR duyệt thay ở mọi cấp để quy trình vẫn cho biết đúng ai đã duyệt. Người gọi kiểm tra quyền.
  async function approveOnBehalf(actor: Actor, id: number) {
    const request = await load(id);
    const status = requestMachine.next(request.status, 'APPROVE');
    if (actor.employeeId === request.employeeId) forbidden('Không ai được tự duyệt yêu cầu của chính mình.');
    await spec.assertOpen(request);
    const { chain } = await stateOf(spec.type, request);
    for (const level of chain.keys()) await log(actor, request, level, 'APPROVE', 'HR duyệt thay khi tạo hộ');
    await spec.setStatus(id, status, { deciderId: actor.employeeId, decidedAt: nowStr(), reason: null });
    await spec.afterApprove?.(request, actor);
    await audit(actor, `Duyệt thay ${title}`, spec.fn, id, request.status, { status });
    return load(id);
  }

  function reject(actor: Actor, id: number, reason: string) {
    if (!reason) fail('VALIDATION', 'Từ chối bắt buộc nhập lý do.');
    return tx(async () => {
      const request = await load(id);
      const status = requestMachine.next(request.status, 'REJECT');
      const state = await currentStep(actor, request);
      await spec.assertOpen(request);
      await log(actor, request, state.level, 'REJECT', reason);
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
      await notifier.toEmployees([request.employeeId], { code: 'NTF-APPROVAL-02', title: `${spec.title} cần bổ sung thông tin`, body: note, link: '/don-tu', email: true });
      await audit(actor, `Yêu cầu bổ sung ${title}`, spec.fn, id, null, { note });
      return load(id);
    });
  }

  // Người gửi trả lời yêu cầu bổ sung; người duyệt cấp hiện tại nhận thông báo.
  function supplement(actor: Actor, id: number, note: string) {
    if (!note) fail('VALIDATION', 'Vui lòng nhập nội dung bổ sung.');
    return tx(async () => {
      const request = await load(id);
      if (actor.employeeId !== request.employeeId) forbidden('Chỉ người gửi đơn được bổ sung thông tin.');
      const state = await stateOf(spec.type, request);
      if (request.status !== 'PENDING' || !state.needsInfo) fail('VALIDATION', 'Đơn không có yêu cầu bổ sung nào đang chờ.');
      await log(actor, request, state.level, 'SUPPLEMENT', note);
      await notifyApprover(notifier, state.chain[state.level], { code: 'NTF-APPROVAL-03', title: `${actor.name} đã bổ sung thông tin ${title}`, body: note, link: '/don-tu' });
      await audit(actor, `Bổ sung ${title}`, spec.fn, id, null, { note });
      return load(id);
    });
  }

  // Quy trình duyệt cho màn chi tiết: từng cấp, người duyệt, trạng thái, nhật ký trao đổi.
  async function trail(actor: Actor, id: number) {
    const request = await load(id);
    const state = await stateOf(spec.type, request);
    const visible = (await inScope(actor, spec.fn, request.employeeId)) || state.chain.some((a) => isApprover(actor, a, request.employeeId));
    if (!visible) forbidden();
    const names = await employees.namesByIds(state.chain.flatMap((a) => (a.employeeId ? [a.employeeId] : [])));
    const approvals = state.actions.filter((a) => a.action === 'APPROVE');
    const rejected = state.actions.find((a) => a.action === 'REJECT');
    return {
      level: state.level + 1,
      levels: state.chain.length,
      needsInfo: request.status === 'PENDING' && state.needsInfo,
      canDecide: request.status === 'PENDING' && isApprover(actor, state.chain[state.level], request.employeeId),
      canSupplement: request.status === 'PENDING' && state.needsInfo && actor.employeeId === request.employeeId,
      steps: state.chain.map((approver, index) => {
        const done = approvals[index] ?? (rejected?.level === index ? rejected : undefined);
        // Đơn duyệt trước khi có nhật ký nhiều cấp không có dòng APPROVE nào: coi mọi cấp là đã duyệt.
        const status =
          approvals[index] || (request.status === 'APPROVED' && !approvals.length) ? 'APPROVED' : rejected?.level === index ? 'REJECTED' : request.status === 'PENDING' && index === state.level ? 'CURRENT' : 'WAITING';
        return {
          level: index + 1,
          kind: approver.kind,
          kindLabel: APPROVER_KINDS[approver.kind],
          approverName: approver.employeeId ? (names.get(approver.employeeId) ?? '') : `Bất kỳ ai có vai trò ${APPROVER_KINDS[groupOf(approver)]}`,
          status,
          actorName: done?.actorName ?? null,
          at: done?.at ?? null,
          note: done?.note ?? null,
        };
      }),
      actions: state.actions,
    };
  }

  // Báo người duyệt cấp đầu khi đơn vừa gửi (thay cho báo cố định Quản lý trực tiếp / HR).
  async function notifySubmitted(request: R, notice: Notice) {
    const state = await stateOf(spec.type, request);
    await notifyApprover(notifier, state.chain[0], notice);
  }

  return {
    approve,
    approveOnBehalf,
    reject,
    requestInfo,
    supplement,
    trail,
    notifySubmitted,
    isCurrentApprover: (actor: Actor, request: R) => isCurrentApprover(actor, spec.type, request),
    cancel: (actor: Actor, id: number, reason: string | null = null) =>
      tx(async () => {
        const request = await load(id);
        const status = requestMachine.next(request.status, 'CANCEL');
        if (!(await spec.canCancel(actor, request))) forbidden('Yêu cầu không còn hủy được.');
        await spec.assertOpen(request);
        await spec.setStatus(id, status, { reason });
        await spec.afterCancel?.(request, actor, reason);
        await audit(actor, `Hủy ${title}`, spec.fn, id, request.status, { status, reason });
        return load(id);
      }),
    // Hệ thống hủy khi người gửi nghỉ việc: không xét quyền hủy, hạn hủy hay kỳ công đã chốt.
    cancelForResignation: (request: R) =>
      tx(async () => {
        const status = requestMachine.next(request.status, 'CANCEL');
        await spec.setStatus(request.id, status, { reason: RESIGNED_REASON });
        await spec.afterCancel?.(request, SYSTEM, RESIGNED_REASON);
        await audit(SYSTEM, `Hủy ${title}`, spec.fn, request.id, request.status, { status, reason: RESIGNED_REASON });
      }),
    async expire(request: R) {
      await spec.setStatus(request.id, requestMachine.next(request.status, 'EXPIRE'), {});
      await spec.afterExpire?.(request);
    },
  };
}
