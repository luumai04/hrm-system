import { and, asc, desc, eq, inArray, type SQL } from 'drizzle-orm';
import { nowStr } from '../../../shared/clock.ts';
import { db, first } from '../../../shared/db.ts';
import { employees, hrServiceRequests, type Decision, type RequestStatus } from './schema.ts';

const view = () =>
  db()
    .select({ request: hrServiceRequests, employeeName: employees.fullName, employeeCode: employees.code })
    .from(hrServiceRequests)
    .innerJoin(employees, eq(employees.id, hrServiceRequests.employeeId));

export const find = (id: number) => first(db().select().from(hrServiceRequests).where(eq(hrServiceRequests.id, id)));

export const list = (scope: SQL | undefined, filter: { status?: RequestStatus }) =>
  view()
    .where(and(scope, filter.status ? eq(hrServiceRequests.status, filter.status) : undefined))
    .orderBy(desc(hrServiceRequests.id))
    .limit(200);

export const pendingFor = (employeeIds: number[]) =>
  view()
    .where(and(eq(hrServiceRequests.status, 'PENDING'), inArray(hrServiceRequests.employeeId, employeeIds)))
    .orderBy(asc(hrServiceRequests.id));

export async function insert(values: Omit<typeof hrServiceRequests.$inferInsert, 'id' | 'createdAt'>) {
  const [row] = await db().insert(hrServiceRequests).values({ ...values, createdAt: nowStr() }).returning();
  return row;
}

export const setStatus = (id: number, status: RequestStatus, d: Decision) =>
  db().update(hrServiceRequests).set({ status, deciderId: d.deciderId, decidedAt: d.decidedAt, decisionReason: d.reason }).where(eq(hrServiceRequests.id, id));
