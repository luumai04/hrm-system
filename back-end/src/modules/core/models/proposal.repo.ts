import { and, asc, desc, eq, inArray, type SQL } from 'drizzle-orm';
import { nowStr } from '../../../shared/clock.ts';
import { db, first } from '../../../shared/db.ts';
import { employees, proposalRequests, type Decision, type RequestStatus } from './schema.ts';

const view = () =>
  db()
    .select({ request: proposalRequests, employeeName: employees.fullName, employeeCode: employees.code })
    .from(proposalRequests)
    .innerJoin(employees, eq(employees.id, proposalRequests.employeeId));

export const find = (id: number) => first(db().select().from(proposalRequests).where(eq(proposalRequests.id, id)));

export const list = (scope: SQL | undefined, filter: { status?: RequestStatus }) =>
  view()
    .where(and(scope, filter.status ? eq(proposalRequests.status, filter.status) : undefined))
    .orderBy(desc(proposalRequests.id))
    .limit(200);

export const pendingFor = (employeeIds: number[]) =>
  view()
    .where(and(eq(proposalRequests.status, 'PENDING'), inArray(proposalRequests.employeeId, employeeIds)))
    .orderBy(asc(proposalRequests.id));

export async function insert(values: Omit<typeof proposalRequests.$inferInsert, 'id' | 'createdAt'>) {
  const [row] = await db().insert(proposalRequests).values({ ...values, createdAt: nowStr() }).returning();
  return row;
}

export const setStatus = (id: number, status: RequestStatus, d: Decision) =>
  db().update(proposalRequests).set({ status, deciderId: d.deciderId, decidedAt: d.decidedAt, decisionReason: d.reason }).where(eq(proposalRequests.id, id));
