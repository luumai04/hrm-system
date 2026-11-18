import { and, desc, eq, type SQL } from 'drizzle-orm';
import { nowStr } from '../../../shared/clock.ts';
import { db, first } from '../../../shared/db.ts';
import { departments, employees, profileRequests, type ProfileChange, type ProfileRequestStatus } from './schema.ts';

const view = () =>
  db()
    .select({ request: profileRequests, employeeName: employees.fullName, employeeCode: employees.code, departmentName: departments.name })
    .from(profileRequests)
    .innerJoin(employees, eq(employees.id, profileRequests.employeeId))
    .innerJoin(departments, eq(departments.id, employees.departmentId));

export const findRequest = (id: number) => first(db().select().from(profileRequests).where(eq(profileRequests.id, id)));
export const findRequestView = (id: number) => first(view().where(eq(profileRequests.id, id)));

export const listRequests = (scope: SQL | undefined, filter: { employeeId?: number; status?: ProfileRequestStatus }) =>
  view()
    .where(
      and(
        scope,
        filter.employeeId ? eq(profileRequests.employeeId, filter.employeeId) : undefined,
        filter.status ? eq(profileRequests.status, filter.status) : undefined,
      ),
    )
    .orderBy(desc(profileRequests.id))
    .limit(100);

export const pendingOf = (employeeId: number) =>
  first(db().select({ id: profileRequests.id }).from(profileRequests).where(and(eq(profileRequests.employeeId, employeeId), eq(profileRequests.status, 'PENDING'))));

export const listPending = () => view().where(eq(profileRequests.status, 'PENDING')).orderBy(profileRequests.id);

export async function insertRequest(employeeId: number, changes: ProfileChange[], note: string | null) {
  const [row] = await db().insert(profileRequests).values({ employeeId, changes, note, createdAt: nowStr() }).returning({ id: profileRequests.id });
  return row.id;
}

export const decide = (id: number, status: ProfileRequestStatus, decidedBy: string | null, reason: string | null = null) =>
  db().update(profileRequests).set({ status, decidedBy, decidedAt: nowStr(), decisionReason: reason }).where(eq(profileRequests.id, id));
