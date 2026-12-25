import { and, asc, eq, gte, inArray, ne, sql } from 'drizzle-orm';
import { db, first } from '../../../shared/db.ts';
import type { ActiveStatus } from '../../core/models/schema.ts';
import { attDayTemplates, attDayTemplateShifts, attEmployeeModes, attOverrides, attResults, attSchedule, attScheduleTemplateDays, attScheduleTemplates, attShifts, type Shift } from './schema.ts';
import type { WorkMode } from './policy.ts';

export type ShiftInput = Omit<typeof attShifts.$inferInsert, 'id' | 'status'>;

export const listShifts = (status?: ActiveStatus) => db().select().from(attShifts).where(status ? eq(attShifts.status, status) : undefined).orderBy(asc(attShifts.code));
export const findShift = (id: number) => first(db().select().from(attShifts).where(eq(attShifts.id, id)));
export const deleteShift = (id: number) => db().delete(attShifts).where(eq(attShifts.id, id));
export const shiftsByIds = (ids: number[]) => db().select().from(attShifts).where(inArray(attShifts.id, ids));
export const shiftCodeTaken = async (code: string, exceptId?: number) =>
  Boolean(await first(db().select({ id: attShifts.id }).from(attShifts).where(and(eq(attShifts.code, code), exceptId ? ne(attShifts.id, exceptId) : undefined))));
export const activeShiftNameTaken = async (name: string, exceptId?: number) =>
  Boolean(await first(db().select({ id: attShifts.id }).from(attShifts).where(and(eq(attShifts.name, name), eq(attShifts.status, 'ACTIVE'), exceptId ? ne(attShifts.id, exceptId) : undefined))));
export async function insertShift(data: ShiftInput) {
  const [row] = await db().insert(attShifts).values(data).returning();
  return row;
}
export const updateShift = (id: number, data: Partial<ShiftInput> & { status?: ActiveStatus }) => db().update(attShifts).set(data).where(eq(attShifts.id, id));
export const shiftUsedFrom = async (shiftId: number, date: string) =>
  Boolean(await first(db().select({ id: attSchedule.id }).from(attSchedule).where(and(eq(attSchedule.shiftId, shiftId), gte(attSchedule.date, date)))));
export const shiftEverUsed = async (shiftId: number) =>
  Boolean(await first(db().select({ id: attResults.id }).from(attResults).where(eq(attResults.shiftId, shiftId))));
export const overridesUseShift = async (shiftId: number, date: string) =>
  Boolean(await first(db().select({ id: attOverrides.id }).from(attOverrides).where(and(eq(attOverrides.shiftId, shiftId), gte(attOverrides.date, date)))));

export async function listDayTemplates() {
  const rows = await db().select().from(attDayTemplates).orderBy(asc(attDayTemplates.name));
  const links = await db().select({ templateId: attDayTemplateShifts.templateId, shift: attShifts }).from(attDayTemplateShifts).innerJoin(attShifts, eq(attShifts.id, attDayTemplateShifts.shiftId));
  return rows.map((row) => ({
    ...row,
    shifts: links.filter((l) => l.templateId === row.id).map((l) => l.shift).sort((a, b) => a.startTime.localeCompare(b.startTime)),
  }));
}
export const findDayTemplate = async (id: number) => (await listDayTemplates()).find((t) => t.id === id);
export const dayTemplateShifts = async (id: number): Promise<Shift[]> => (await findDayTemplate(id))?.shifts ?? [];
export const dayTemplateNameTaken = async (name: string, exceptId?: number) =>
  Boolean(await first(db().select({ id: attDayTemplates.id }).from(attDayTemplates).where(and(eq(attDayTemplates.name, name), exceptId ? ne(attDayTemplates.id, exceptId) : undefined))));
export async function saveDayTemplate(id: number | null, name: string, shiftIds: number[]) {
  const templateId = id ?? (await db().insert(attDayTemplates).values({ name }).returning())[0].id;
  if (id) await db().update(attDayTemplates).set({ name }).where(eq(attDayTemplates.id, id));
  await db().delete(attDayTemplateShifts).where(eq(attDayTemplateShifts.templateId, templateId));
  await db().insert(attDayTemplateShifts).values(shiftIds.map((shiftId) => ({ templateId, shiftId })));
  return templateId;
}
export const setDayTemplateStatus = (id: number, status: ActiveStatus) => db().update(attDayTemplates).set({ status }).where(eq(attDayTemplates.id, id));
export const deleteDayTemplate = (id: number) => db().delete(attDayTemplates).where(eq(attDayTemplates.id, id));

export async function listScheduleTemplates() {
  const rows = await db().select().from(attScheduleTemplates).orderBy(asc(attScheduleTemplates.name));
  const days = await db().select().from(attScheduleTemplateDays).orderBy(asc(attScheduleTemplateDays.dayIndex));
  return rows.map((row) => ({ ...row, days: days.filter((d) => d.scheduleId === row.id).map(({ dayIndex, dayTemplateId }) => ({ dayIndex, dayTemplateId })) }));
}
export const findScheduleTemplate = async (id: number) => (await listScheduleTemplates()).find((t) => t.id === id);
export const deleteScheduleTemplate = (id: number) => db().delete(attScheduleTemplates).where(eq(attScheduleTemplates.id, id));
export const scheduleTemplateNameTaken = async (name: string, exceptId?: number) =>
  Boolean(await first(db().select({ id: attScheduleTemplates.id }).from(attScheduleTemplates).where(and(eq(attScheduleTemplates.name, name), exceptId ? ne(attScheduleTemplates.id, exceptId) : undefined))));

export interface ScheduleTemplateInput {
  name: string;
  kind: 'WEEK' | 'CYCLE';
  cycleDays: number;
  anchorDate: string;
  days: { dayIndex: number; dayTemplateId: number | null }[];
}
export async function saveScheduleTemplate(id: number | null, { days, ...values }: ScheduleTemplateInput) {
  const scheduleId = id ?? (await db().insert(attScheduleTemplates).values(values).returning())[0].id;
  if (id) await db().update(attScheduleTemplates).set(values).where(eq(attScheduleTemplates.id, id));
  await db().delete(attScheduleTemplateDays).where(eq(attScheduleTemplateDays.scheduleId, scheduleId));
  await db().insert(attScheduleTemplateDays).values(days.map((d) => ({ ...d, scheduleId })));
  return scheduleId;
}

export const employeeModes = async () => new Map((await db().select().from(attEmployeeModes)).map((m) => [m.employeeId, m.mode]));
export const setEmployeeMode = (employeeId: number, mode: WorkMode) =>
  db().insert(attEmployeeModes).values({ employeeId, mode }).onConflictDoUpdate({ target: attEmployeeModes.employeeId, set: { mode } });

export const countShifts = async () => (await db().select({ n: sql<number>`count(*)::int` }).from(attShifts))[0].n;
