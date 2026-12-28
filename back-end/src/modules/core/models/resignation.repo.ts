import { and, asc, desc, eq, inArray, type SQL } from 'drizzle-orm';
import { nowStr } from '../../../shared/clock.ts';
import { db, first } from '../../../shared/db.ts';
import { employees, resignationRequests, type Decision, type RequestStatus } from './schema.ts';

const view = () =>
  db()
    .select({ request: resignationRequests, employeeName: employees.fullName, employeeCode: employees.code })
    .from(resignationRequests)
    .innerJoin(employees, eq(employees.id, resignationRequests.employeeId));

export const find = (id: number) => first(db().select().from(resignationRequests).where(eq(resignationRequests.id, id)));

export const list = (scope: SQL | undefined, filter: { employeeId?: number; status?: RequestStatus }) =>
  view()
    .where(and(scope, filter.employeeId ? eq(resignationRequests.employeeId, filter.employeeId) : undefined, filter.status ? eq(resignationRequests.status, filter.status) : undefined))
    .orderBy(desc(resignationRequests.id))
    .limit(200);

export const pendingFor = (employeeIds: number[] | null) =>
  view()
    .where(and(eq(resignationRequests.status, 'PENDING'), employeeIds ? inArray(resignationRequests.employeeId, employeeIds) : undefined))
    .orderBy(asc(resignationRequests.id));

// Đơn chưa xử lý xong: đang chờ duyệt, hoặc đã duyệt nhưng HR chưa cho nghỉ việc.
export const openOf = (employeeId: number) =>
  db().select().from(resignationRequests).where(and(eq(resignationRequests.employeeId, employeeId), inArray(resignationRequests.status, ['PENDING', 'APPROVED'])));

export const approvedWaiting = () => db().select({ n: resignationRequests.id }).from(resignationRequests).where(eq(resignationRequests.status, 'APPROVED'));

export async function insert(values: Omit<typeof resignationRequests.$inferInsert, 'id' | 'createdAt'>) {
  const [row] = await db().insert(resignationRequests).values({ ...values, createdAt: nowStr() }).returning();
  return row;
}

export const setStatus = (id: number, status: RequestStatus, d: Decision) =>
  db().update(resignationRequests).set({ status, deciderId: d.deciderId, decidedAt: d.decidedAt, decisionReason: d.reason }).where(eq(resignationRequests.id, id));

// HR cho nghỉ việc ở hồ sơ: đơn đã duyệt hoàn thành, đơn còn chờ không còn cần duyệt nữa.
export async function settleOnResign(employeeId: number) {
  for (const r of await openOf(employeeId)) {
    if (r.status === 'APPROVED') await setStatus(r.id, 'COMPLETED', {});
    else await setStatus(r.id, 'CANCELLED', { reason: 'HR đã xác nhận nghỉ việc' });
  }
}
