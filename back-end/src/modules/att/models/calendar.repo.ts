import { and, asc, eq, gte, lte, ne } from 'drizzle-orm';
import { db, first } from '../../../shared/db.ts';
import { attCalendarPeriods } from './schema.ts';
import type { CalendarPeriodType } from './policy.ts';

export interface CalendarPeriodInput {
  name: string;
  type: CalendarPeriodType;
  fromDate: string;
  toDate: string;
  note: string | null;
}

export const periodsOverlapping = (from: string, to: string) =>
  db().select().from(attCalendarPeriods).where(and(lte(attCalendarPeriods.fromDate, to), gte(attCalendarPeriods.toDate, from))).orderBy(asc(attCalendarPeriods.fromDate));

export const findPeriod = (id: number) => first(db().select().from(attCalendarPeriods).where(eq(attCalendarPeriods.id, id)));

export const firstOverlap = (from: string, to: string, exceptId?: number) =>
  first(
    db()
      .select()
      .from(attCalendarPeriods)
      .where(and(lte(attCalendarPeriods.fromDate, to), gte(attCalendarPeriods.toDate, from), exceptId ? ne(attCalendarPeriods.id, exceptId) : undefined)),
  );

export async function insertPeriod(data: CalendarPeriodInput) {
  const [row] = await db().insert(attCalendarPeriods).values(data).returning();
  return row;
}
export const updatePeriod = (id: number, data: CalendarPeriodInput) => db().update(attCalendarPeriods).set(data).where(eq(attCalendarPeriods.id, id));
export const deletePeriod = (id: number) => db().delete(attCalendarPeriods).where(eq(attCalendarPeriods.id, id));
