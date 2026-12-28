import { and, asc, between, count, desc, eq, gte, inArray, lte, type SQL } from 'drizzle-orm';
import { nowStr } from '../../../shared/clock.ts';
import { db, first } from '../../../shared/db.ts';
import { employees, type Decision, type RequestStatus } from '../../core/models/schema.ts';
import type { LateEarlyKind } from './policy.ts';
import { attLateEarly, attShifts } from './schema.ts';

const OPEN: RequestStatus[] = ['PENDING', 'APPROVED'];
const view = () =>
  db()
    .select({ request: attLateEarly, employeeCode: employees.code, employeeName: employees.fullName, shiftCode: attShifts.code })
    .from(attLateEarly)
    .innerJoin(employees, eq(employees.id, attLateEarly.employeeId))
    .innerJoin(attShifts, eq(attShifts.id, attLateEarly.shiftId));

export const find = (id: number) => first(db().select().from(attLateEarly).where(eq(attLateEarly.id, id)));
export const setStatus = (id: number, status: RequestStatus, d: Decision) =>
  db().update(attLateEarly).set({ status, deciderId: d.deciderId, decidedAt: d.decidedAt, decisionReason: d.reason }).where(eq(attLateEarly.id, id));
export async function insert(values: Omit<typeof attLateEarly.$inferInsert, 'id' | 'createdAt'>) {
  const [row] = await db().insert(attLateEarly).values({ ...values, createdAt: nowStr() }).returning();
  return row;
}

// Bỏ trống to thì lấy cả đơn đặt trước cho các ngày sau này.
export const list = (scope: SQL | undefined, from: string, to?: string, status?: RequestStatus) =>
  view()
    .where(and(scope, gte(attLateEarly.date, from), to ? lte(attLateEarly.date, to) : undefined, status ? eq(attLateEarly.status, status) : undefined))
    .orderBy(desc(attLateEarly.date), desc(attLateEarly.id));
export const pendingFor = (employeeIds: number[] | null) =>
  view()
    .where(and(eq(attLateEarly.status, 'PENDING'), employeeIds ? inArray(attLateEarly.employeeId, employeeIds) : undefined))
    .orderBy(asc(attLateEarly.date));
export const pendingInRange = (from: string, to: string) =>
  db().select().from(attLateEarly).where(and(eq(attLateEarly.status, 'PENDING'), between(attLateEarly.date, from, to)));

// Mỗi ca chỉ một đơn đi muộn và một đơn về sớm đang chờ hoặc đã duyệt.
export const openOfShift = (employeeId: number, date: string, shiftId: number, kind: LateEarlyKind) =>
  first(
    db()
      .select()
      .from(attLateEarly)
      .where(and(eq(attLateEarly.employeeId, employeeId), eq(attLateEarly.date, date), eq(attLateEarly.shiftId, shiftId), eq(attLateEarly.kind, kind), inArray(attLateEarly.status, OPEN))),
  );
export const countInRange = async (employeeId: number, from: string, to: string) =>
  (await db().select({ n: count() }).from(attLateEarly).where(and(eq(attLateEarly.employeeId, employeeId), between(attLateEarly.date, from, to), inArray(attLateEarly.status, OPEN))))[0].n;

// Phút được phủ của từng ca trong ngày, đọc khi tính công.
export const approvedOfDay = (employeeId: number, date: string) =>
  db()
    .select({ shiftId: attLateEarly.shiftId, kind: attLateEarly.kind, minutes: attLateEarly.minutes })
    .from(attLateEarly)
    .where(and(eq(attLateEarly.employeeId, employeeId), eq(attLateEarly.date, date), eq(attLateEarly.status, 'APPROVED')));

// Nghỉ việc: đơn còn chờ, và đơn đã duyệt cho ngày sau ngày nghỉ.
export const openOf = (employeeId: number) => db().select().from(attLateEarly).where(and(eq(attLateEarly.employeeId, employeeId), inArray(attLateEarly.status, OPEN)));

// Chi tiết ngày công: các đơn đi muộn, về sớm của ngày.
export const relatedOfDay = async (employeeId: number, date: string) =>
  (
    await db()
      .select({ code: attLateEarly.code, status: attLateEarly.status })
      .from(attLateEarly)
      .where(and(eq(attLateEarly.employeeId, employeeId), eq(attLateEarly.date, date), inArray(attLateEarly.status, OPEN)))
  ).map((r) => ({ type: 'Đi muộn, về sớm', ...r }));
