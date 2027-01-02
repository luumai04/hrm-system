import { and, asc, eq, inArray, isNotNull, ne, sql } from 'drizzle-orm';
import { nowStr } from '../../../shared/clock.ts';
import { db, first } from '../../../shared/db.ts';
import {
  approvalActions,
  approvalPolicies,
  approvalWorkflows,
  hrServiceRequests,
  profileRequests,
  proposalRequests,
  requestTypes,
  resignationRequests,
  roles,
  userRoles,
  users,
  type ActiveStatus,
  type ApprovalAction,
  type ApprovalType,
  type WorkflowLevel,
} from './schema.ts';

export const listPolicies = () => db().select().from(approvalPolicies);

// --- Danh mục quy trình duyệt ---------------------------------------------------

export const listWorkflows = () => db().select().from(approvalWorkflows).orderBy(asc(approvalWorkflows.name));
export const findWorkflow = (id: number) => first(db().select().from(approvalWorkflows).where(eq(approvalWorkflows.id, id)));
export const findDefaultWorkflow = (type: ApprovalType) => first(db().select().from(approvalWorkflows).where(eq(approvalWorkflows.defaultFor, type)));
export async function insertWorkflow(values: { name: string; description: string | null; levels: WorkflowLevel[]; defaultFor?: ApprovalType }) {
  const [row] = await db().insert(approvalWorkflows).values(values).returning();
  return row;
}
export const updateWorkflow = (id: number, values: { name: string; description: string | null; levels: WorkflowLevel[] }) => db().update(approvalWorkflows).set(values).where(eq(approvalWorkflows.id, id));
export const deleteWorkflow = (id: number) => db().delete(approvalWorkflows).where(eq(approvalWorkflows.id, id));

// --- Danh mục loại đơn (ngoài loại nghỉ) -----------------------------------------

export const listRequestTypes = () => db().select().from(requestTypes).orderBy(asc(requestTypes.base), asc(requestTypes.name));
export const findRequestType = (id: number) => first(db().select().from(requestTypes).where(eq(requestTypes.id, id)));
export const findSystemType = (base: ApprovalType) => first(db().select().from(requestTypes).where(and(eq(requestTypes.base, base), eq(requestTypes.isSystem, true))));
export const typeTaken = async (field: 'code' | 'name', value: string, exceptId?: number) =>
  Boolean(await first(db().select({ id: requestTypes.id }).from(requestTypes).where(and(sql`lower(${requestTypes[field]}) = lower(${value})`, exceptId ? ne(requestTypes.id, exceptId) : undefined))));
export async function insertRequestType(values: { code: string; name: string; base: ApprovalType; workflowId: number; description: string | null; isSystem?: boolean }) {
  const [row] = await db().insert(requestTypes).values(values).returning();
  return row;
}
// Đơn của CORE đã dùng loại đơn này (đề nghị cập nhật hồ sơ, đề xuất, dịch vụ nhân sự, xin nghỉ việc).
export async function typeUsedInCore(id: number) {
  for (const table of [profileRequests, proposalRequests, hrServiceRequests, resignationRequests]) {
    if (await first(db().select({ id: table.id }).from(table).where(eq(table.requestTypeId, id)).limit(1))) return true;
  }
  return false;
}
export const deleteRequestType = (id: number) => db().delete(requestTypes).where(eq(requestTypes.id, id));

export const updateRequestType = (id: number, values: { code: string; name: string; description: string | null; status: ActiveStatus }) =>
  db().update(requestTypes).set(values).where(eq(requestTypes.id, id));
export const setRequestTypeWorkflow = (id: number, workflowId: number) => db().update(requestTypes).set({ workflowId }).where(eq(requestTypes.id, id));

// --- Vai trò dùng làm người duyệt -------------------------------------------------

// Nhân viên đang giữ từng vai trò (tài khoản còn hoạt động).
export async function roleMembers() {
  const rows = await db()
    .select({ roleId: userRoles.roleId, employeeId: users.employeeId })
    .from(userRoles)
    .innerJoin(users, eq(users.id, userRoles.userId))
    .where(and(eq(users.status, 'ACTIVE'), isNotNull(users.employeeId)));
  const map = new Map<number, number[]>();
  for (const r of rows) map.set(r.roleId, [...(map.get(r.roleId) ?? []), r.employeeId!]);
  return map;
}
export const roleList = () => db().select({ id: roles.id, code: roles.code, name: roles.name }).from(roles);

// --- Nhật ký duyệt ------------------------------------------------------------------

export const actionsOf = (type: ApprovalType, requestId: number) =>
  db().select().from(approvalActions).where(and(eq(approvalActions.requestType, type), eq(approvalActions.requestId, requestId))).orderBy(asc(approvalActions.id));

export async function actionsOfMany(type: ApprovalType, requestIds: number[]) {
  if (!requestIds.length) return new Map<number, (typeof approvalActions.$inferSelect)[]>();
  return Map.groupBy(await db().select().from(approvalActions).where(and(eq(approvalActions.requestType, type), inArray(approvalActions.requestId, requestIds))).orderBy(asc(approvalActions.id)), (a) => a.requestId);
}

// Đơn mà người này đã duyệt, từ chối hoặc hỏi thêm với tư cách người duyệt.
export const decidedRequestIds = async (type: ApprovalType, employeeId: number, requestId?: number) =>
  (
    await db()
      .selectDistinct({ id: approvalActions.requestId })
      .from(approvalActions)
      .where(
        and(
          eq(approvalActions.requestType, type),
          eq(approvalActions.actorEmployeeId, employeeId),
          inArray(approvalActions.action, ['APPROVE', 'REJECT', 'REQUEST_INFO']),
          requestId ? eq(approvalActions.requestId, requestId) : undefined,
        ),
      )
  ).map((r) => r.id);

export const addAction = (values: { requestType: ApprovalType; requestId: number; level: number; action: ApprovalAction; actorEmployeeId: number | null; actorName: string; note: string | null; slots?: string[] | null }) =>
  db().insert(approvalActions).values({ ...values, at: nowStr() });
