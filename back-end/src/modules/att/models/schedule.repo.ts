import { and, asc, between, eq, gte, inArray, lte, max } from 'drizzle-orm';
import { db } from '../../../shared/db.ts';
import { attOnlineDays, attOverrides, attSchedule, attShifts, type Shift } from './schema.ts';

export interface ScheduleRow {
  employeeId: number;
  date: string;
  shiftId: number;
  status: 'DRAFT' | 'PUBLISHED';
  origin: 'AUTO' | 'MANUAL';
}

// BR-ATT-07: lịch hiệu lực = lịch ghi đè nếu có, nếu không = lịch gốc đã xuất bản.
export async function effectiveShifts(employeeId: number, date: string, includeDraft = false): Promise<Shift[]> {
  const overrides = await db()
    .select({ shift: attShifts })
    .from(attOverrides)
    .innerJoin(attShifts, eq(attShifts.id, attOverrides.shiftId))
    .where(and(eq(attOverrides.employeeId, employeeId), eq(attOverrides.date, date)));
  if (overrides.length) return overrides.map((r) => r.shift);
  const rows = await db()
    .select({ shift: attShifts })
    .from(attSchedule)
    .innerJoin(attShifts, eq(attShifts.id, attSchedule.shiftId))
    .where(and(eq(attSchedule.employeeId, employeeId), eq(attSchedule.date, date), includeDraft ? undefined : eq(attSchedule.status, 'PUBLISHED')))
    .orderBy(asc(attShifts.startTime));
  return rows.map((r) => r.shift);
}

// Ngày cuối cùng đã có lịch; đơn nghỉ dài quá ngày này thì phần sau được tính khi lịch sinh thêm.
export const lastScheduledDay = async (employeeId: number) =>
  (await db().select({ date: max(attSchedule.date) }).from(attSchedule).where(and(eq(attSchedule.employeeId, employeeId), eq(attSchedule.status, 'PUBLISHED'))))[0].date;

// Người không có ca đã xuất bản nào từ ngày đó trở đi.
export async function withoutSchedule(employeeIds: number[], from: string) {
  if (!employeeIds.length) return [];
  const rows = await db().selectDistinct({ id: attSchedule.employeeId }).from(attSchedule).where(and(inArray(attSchedule.employeeId, employeeIds), gte(attSchedule.date, from), eq(attSchedule.status, 'PUBLISHED')));
  const scheduled = new Set(rows.map((r) => r.id));
  return employeeIds.filter((id) => !scheduled.has(id));
}

export const entriesInRange = (employeeIds: number[], from: string, to: string) =>
  db()
    .select({ employeeId: attSchedule.employeeId, date: attSchedule.date, status: attSchedule.status, origin: attSchedule.origin, shift: attShifts })
    .from(attSchedule)
    .innerJoin(attShifts, eq(attShifts.id, attSchedule.shiftId))
    .where(and(inArray(attSchedule.employeeId, employeeIds), between(attSchedule.date, from, to)));

export const overridesInRange = (employeeIds: number[], from: string, to: string) =>
  db()
    .select({ employeeId: attOverrides.employeeId, date: attOverrides.date, shift: attShifts })
    .from(attOverrides)
    .innerJoin(attShifts, eq(attShifts.id, attOverrides.shiftId))
    .where(and(inArray(attOverrides.employeeId, employeeIds), between(attOverrides.date, from, to)));

// BR-ATT-07 cho cả khoảng ngày: ngày có lịch ghi đè thì bỏ lịch gốc.
export async function effectiveInRange(employeeIds: number[], from: string, to: string) {
  const overrides = await overridesInRange(employeeIds, from, to);
  const overridden = new Set(overrides.map((o) => `${o.employeeId}:${o.date}`));
  const entries = await entriesInRange(employeeIds, from, to);
  return [...entries.filter((e) => e.status === 'PUBLISHED' && !overridden.has(`${e.employeeId}:${e.date}`)), ...overrides];
}

export const cellEntries = (employeeId: number, date: string) =>
  db().select().from(attSchedule).where(and(eq(attSchedule.employeeId, employeeId), eq(attSchedule.date, date)));

export const insertEntries = (rows: ScheduleRow[]) => (rows.length ? db().insert(attSchedule).values(rows).onConflictDoNothing() : Promise.resolve());

export const deleteCell = (employeeId: number, date: string) => db().delete(attSchedule).where(and(eq(attSchedule.employeeId, employeeId), eq(attSchedule.date, date)));

export const deleteAutoFrom = (employeeIds: number[], from: string) =>
  db().delete(attSchedule).where(and(inArray(attSchedule.employeeId, employeeIds), eq(attSchedule.origin, 'AUTO'), gte(attSchedule.date, from)));

export const deleteAutoOnDates = (employeeIds: number[], dates: string[]) =>
  db().delete(attSchedule).where(and(inArray(attSchedule.employeeId, employeeIds), eq(attSchedule.origin, 'AUTO'), inArray(attSchedule.date, dates)));

export const publishRange = (employeeIds: number[], from: string, to: string) =>
  db()
    .update(attSchedule)
    .set({ status: 'PUBLISHED' })
    .where(and(inArray(attSchedule.employeeId, employeeIds), between(attSchedule.date, from, to), eq(attSchedule.status, 'DRAFT')))
    .returning({ employeeId: attSchedule.employeeId, date: attSchedule.date });

export const insertOverrides = (rows: { requestId: number; employeeId: number; date: string; shiftId: number }[]) => db().insert(attOverrides).values(rows);
export const deleteOverridesOfRequest = (requestId: number) => db().delete(attOverrides).where(eq(attOverrides.requestId, requestId));

export const scheduledEmployeeDays = (from: string, to: string) =>
  db().selectDistinct({ employeeId: attSchedule.employeeId, date: attSchedule.date }).from(attSchedule).where(and(eq(attSchedule.status, 'PUBLISHED'), gte(attSchedule.date, from), lte(attSchedule.date, to)));

// Ô được đánh dấu "Hình thức chấm: Online" (lịch Hybrid, chốt 25/12/2026).
export const isOnlineDay = async (employeeId: number, date: string) =>
  (await db().select({ date: attOnlineDays.date }).from(attOnlineDays).where(and(eq(attOnlineDays.employeeId, employeeId), eq(attOnlineDays.date, date)))).length > 0;

export const onlineDaysInRange = (employeeIds: number[], from: string, to: string) =>
  employeeIds.length
    ? db().select().from(attOnlineDays).where(and(inArray(attOnlineDays.employeeId, employeeIds), between(attOnlineDays.date, from, to)))
    : Promise.resolve([]);

export const insertOnlineDays = (rows: { employeeId: number; date: string }[]) => (rows.length ? db().insert(attOnlineDays).values(rows).onConflictDoNothing() : Promise.resolve());

export const deleteOnlineDays = (employeeId: number, dates: string[]) =>
  dates.length ? db().delete(attOnlineDays).where(and(eq(attOnlineDays.employeeId, employeeId), inArray(attOnlineDays.date, dates))) : Promise.resolve();
