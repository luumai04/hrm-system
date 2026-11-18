import { and, between, count, desc, eq, gte, inArray, lt, lte } from 'drizzle-orm';
import { nowStr } from '../../../shared/clock.ts';
import { db, first } from '../../../shared/db.ts';
import { attImports, attPeriods, attResults, attTimesheetEdits } from './schema.ts';
import type { ResultStatus } from './policy.ts';

export const listPeriods = () => db().select().from(attPeriods).orderBy(desc(attPeriods.startDate));
export const findPeriod = (id: number) => first(db().select().from(attPeriods).where(eq(attPeriods.id, id)));
export const findByStart = (startDate: string) => first(db().select().from(attPeriods).where(eq(attPeriods.startDate, startDate)));
export const closedOverlapping = (from: string, to: string) =>
  first(db().select().from(attPeriods).where(and(eq(attPeriods.status, 'CLOSED'), lte(attPeriods.startDate, to), gte(attPeriods.endDate, from))));
export const previousPeriod = (startDate: string) => first(db().select().from(attPeriods).where(lt(attPeriods.startDate, startDate)).orderBy(desc(attPeriods.startDate)));
export const latestClosed = () => first(db().select().from(attPeriods).where(eq(attPeriods.status, 'CLOSED')).orderBy(desc(attPeriods.startDate)));
export async function insertPeriod(startDate: string, endDate: string) {
  const [row] = await db().insert(attPeriods).values({ startDate, endDate }).onConflictDoNothing().returning();
  return row ?? (await findByStart(startDate))!;
}
export const closePeriod = (id: number, closedBy: string) => db().update(attPeriods).set({ status: 'CLOSED', closedAt: nowStr(), closedBy }).where(eq(attPeriods.id, id));
export const reopenPeriod = (id: number, reopenReason: string) => db().update(attPeriods).set({ status: 'OPEN', reopenReason }).where(eq(attPeriods.id, id));

export const countResultsWithStatus = async (from: string, to: string, statuses: ResultStatus[]) =>
  (await db().select({ n: count() }).from(attResults).where(and(between(attResults.date, from, to), inArray(attResults.status, statuses))))[0].n;

export const editsInRange = (employeeIds: number[] | null, from: string, to: string) =>
  db().select().from(attTimesheetEdits).where(and(employeeIds ? inArray(attTimesheetEdits.employeeId, employeeIds) : undefined, between(attTimesheetEdits.date, from, to)));
export const editsOfDay = (employeeId: number, date: string) =>
  db().select().from(attTimesheetEdits).where(and(eq(attTimesheetEdits.employeeId, employeeId), eq(attTimesheetEdits.date, date)));

export interface EditInput {
  employeeId: number;
  date: string;
  field: 'WORK' | 'OT';
  systemValue: number;
  value: number;
  reason: string;
  actorName: string;
}
export const upsertEdit = (input: EditInput) =>
  db()
    .insert(attTimesheetEdits)
    .values({ ...input, at: nowStr(), needsReview: false })
    .onConflictDoUpdate({
      target: [attTimesheetEdits.employeeId, attTimesheetEdits.date, attTimesheetEdits.field],
      set: { systemValue: input.systemValue, value: input.value, reason: input.reason, actorName: input.actorName, at: nowStr(), needsReview: false },
    });
// BR-ATT-18: dữ liệu nguồn đổi thì giữ giá trị sửa tay và gắn cờ cần xem lại.
export const flagEdits = (employeeId: number, date: string) =>
  db().update(attTimesheetEdits).set({ needsReview: true }).where(and(eq(attTimesheetEdits.employeeId, employeeId), eq(attTimesheetEdits.date, date)));

export async function insertImport(values: Omit<typeof attImports.$inferInsert, 'id' | 'createdAt'>) {
  const [row] = await db().insert(attImports).values({ ...values, createdAt: nowStr() }).returning();
  return row;
}
export const findImport = (id: number) => first(db().select().from(attImports).where(eq(attImports.id, id)));
export const completeImport = (id: number, okCount: number, errorCount: number, resultFileId: number) =>
  db().update(attImports).set({ status: 'DONE', okCount, errorCount, resultFileId }).where(eq(attImports.id, id));
export const listImports = () => db().select().from(attImports).orderBy(desc(attImports.id)).limit(50);
