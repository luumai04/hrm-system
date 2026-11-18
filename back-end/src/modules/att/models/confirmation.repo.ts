import { and, asc, desc, eq, isNotNull } from 'drizzle-orm';
import { nowStr } from '../../../shared/clock.ts';
import { db, first } from '../../../shared/db.ts';
import { attConfirmations, attFeedback, attPeriods } from './schema.ts';

export const openConfirmation = (periodId: number, deadline: string, openedBy: string) =>
  db().update(attPeriods).set({ confirmDeadline: deadline, confirmOpenedAt: nowStr(), confirmOpenedBy: openedBy }).where(eq(attPeriods.id, periodId));

// Kỳ chưa chốt đã mở xác nhận, mới nhất trước; nhân viên chỉ cần quan tâm các kỳ này.
export const openedPeriods = () =>
  db().select().from(attPeriods).where(and(eq(attPeriods.status, 'OPEN'), isNotNull(attPeriods.confirmOpenedAt))).orderBy(desc(attPeriods.startDate));

export const confirmationsOf = (periodId: number) => db().select().from(attConfirmations).where(eq(attConfirmations.periodId, periodId));
export const findConfirmation = (periodId: number, employeeId: number) =>
  first(db().select().from(attConfirmations).where(and(eq(attConfirmations.periodId, periodId), eq(attConfirmations.employeeId, employeeId))));
export const insertConfirmation = (periodId: number, employeeId: number) =>
  db().insert(attConfirmations).values({ periodId, employeeId, confirmedAt: nowStr() }).onConflictDoNothing();

export const feedbackOf = (periodId: number, employeeId?: number) =>
  db()
    .select()
    .from(attFeedback)
    .where(and(eq(attFeedback.periodId, periodId), employeeId ? eq(attFeedback.employeeId, employeeId) : undefined))
    .orderBy(asc(attFeedback.id));
export const findFeedback = (id: number) => first(db().select().from(attFeedback).where(eq(attFeedback.id, id)));

export async function insertFeedback(values: { periodId: number; employeeId: number; dates: string[]; content: string }) {
  const [row] = await db().insert(attFeedback).values({ ...values, createdAt: nowStr() }).returning();
  return row;
}
export const resolveFeedback = (id: number, reply: string, resolvedBy: string) =>
  db().update(attFeedback).set({ status: 'RESOLVED', reply, resolvedBy, resolvedAt: nowStr() }).where(eq(attFeedback.id, id));
