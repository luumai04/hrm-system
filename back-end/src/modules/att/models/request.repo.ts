import { and, asc, between, count, desc, eq, gt, inArray, lte, ne, gte, or, sql, type SQL } from 'drizzle-orm';
import { nowStr } from '../../../shared/clock.ts';
import { db, first } from '../../../shared/db.ts';
import { employees, type Decision, type RequestStatus } from '../../core/models/schema.ts';
import { attAdjustments, attLateEarly, attOtActuals, attOtRequests, attShiftChangeDays, attShiftChanges, attShifts } from './schema.ts';
import type { AdjustmentKind } from './policy.ts';

const decisionColumns = (status: RequestStatus, d: Decision) => ({ status, deciderId: d.deciderId, decidedAt: d.decidedAt, decisionReason: d.reason });

// Đơn của ATT đã dùng loại đơn này, để CORE không xóa loại đang có lịch sử.
export async function typeUsed(requestTypeId: number) {
  for (const table of [attOtRequests, attAdjustments, attShiftChanges, attLateEarly]) {
    if (await first(db().select({ id: table.id }).from(table).where(eq(table.requestTypeId, requestTypeId)).limit(1))) return true;
  }
  return false;
}

export const findOt = (id: number) => first(db().select().from(attOtRequests).where(eq(attOtRequests.id, id)));
export const setOtStatus = (id: number, status: RequestStatus, d: Decision) => db().update(attOtRequests).set(decisionColumns(status, d)).where(eq(attOtRequests.id, id));
export async function insertOt(values: Omit<typeof attOtRequests.$inferInsert, 'id' | 'createdAt'>) {
  const [row] = await db().insert(attOtRequests).values({ ...values, createdAt: nowStr() }).returning();
  return row;
}
export const otOfDay = (employeeId: number, date: string) =>
  db().select().from(attOtRequests).where(and(eq(attOtRequests.employeeId, employeeId), eq(attOtRequests.date, date), inArray(attOtRequests.status, ['PENDING', 'APPROVED'])));
export const approvedOtOfDay = (employeeId: number, date: string) =>
  db().select().from(attOtRequests).where(and(eq(attOtRequests.employeeId, employeeId), eq(attOtRequests.date, date), eq(attOtRequests.status, 'APPROVED')));

// OT làm bù: phút đã bù vào một ngày, theo ngày làm thêm của đơn OT đã duyệt.
const makeupOf = (employeeId: number, makeupDate: string) =>
  and(eq(attOtRequests.employeeId, employeeId), eq(attOtRequests.makeupDate, makeupDate), eq(attOtRequests.status, 'APPROVED'));
export const makeupCredits = (employeeId: number, makeupDate: string) =>
  db().select({ date: attOtActuals.date, minutes: attOtActuals.makeupMinutes }).from(attOtActuals).innerJoin(attOtRequests, eq(attOtActuals.requestId, attOtRequests.id)).where(makeupOf(employeeId, makeupDate));
export const otDatesForMakeup = async (employeeId: number, makeupDate: string) =>
  (await db().selectDistinct({ date: attOtRequests.date }).from(attOtRequests).where(makeupOf(employeeId, makeupDate))).map((r) => r.date);

// Tổng phút OT đã duyệt và chờ duyệt, phục vụ BR-ATT-15.
export const otMinutesInRange = async (employeeId: number, from: string, to: string) =>
  (
    await db()
      .select({ minutes: sql<number>`coalesce(sum(extract(epoch from (${attOtRequests.endTime}::time - ${attOtRequests.startTime}::time)) / 60), 0)::int` })
      .from(attOtRequests)
      .where(and(eq(attOtRequests.employeeId, employeeId), between(attOtRequests.date, from, to), inArray(attOtRequests.status, ['PENDING', 'APPROVED'])))
  )[0].minutes;

// Báo cáo chấm công: giờ OT đã duyệt của từng người trong khoảng.
export const approvedOtMinutes = (employeeIds: number[], from: string, to: string) =>
  db()
    .select({ employeeId: attOtRequests.employeeId, minutes: sql<number>`coalesce(sum(extract(epoch from (${attOtRequests.endTime}::time - ${attOtRequests.startTime}::time)) / 60), 0)::int` })
    .from(attOtRequests)
    .where(and(inArray(attOtRequests.employeeId, employeeIds), between(attOtRequests.date, from, to), eq(attOtRequests.status, 'APPROVED')))
    .groupBy(attOtRequests.employeeId);

const employeeColumns = { employeeCode: employees.code, employeeName: employees.fullName };

// Bỏ trống to thì lấy cả đơn đặt trước cho các ngày sau này.
export const listOt = (scope: SQL | undefined, from: string, to?: string, status?: RequestStatus) =>
  db()
    .select({
      request: attOtRequests,
      ...employeeColumns,
      actualMinutes: sql<number | null>`(SELECT sum(a.minutes)::int FROM ${attOtActuals} a WHERE a.request_id = ${attOtRequests.id})`,
    })
    .from(attOtRequests)
    .innerJoin(employees, eq(employees.id, attOtRequests.employeeId))
    .where(and(scope, gte(attOtRequests.date, from), to ? lte(attOtRequests.date, to) : undefined, status ? eq(attOtRequests.status, status) : undefined))
    .orderBy(desc(attOtRequests.date), desc(attOtRequests.id));

export const pendingOtFor = (employeeIds: number[] | null) =>
  db()
    .select({ request: attOtRequests, ...employeeColumns })
    .from(attOtRequests)
    .innerJoin(employees, eq(employees.id, attOtRequests.employeeId))
    .where(and(eq(attOtRequests.status, 'PENDING'), employeeIds ? inArray(attOtRequests.employeeId, employeeIds) : undefined))
    .orderBy(asc(attOtRequests.date));

// Yêu cầu của người đã nghỉ việc cần hủy: đang chờ duyệt, hoặc đã duyệt nhưng ở sau ngày nghỉ (ca đổi thì xét ở service vì có nhiều ngày).
export const otToCancel = (employeeId: number, resignDate: string) =>
  db().select().from(attOtRequests).where(and(eq(attOtRequests.employeeId, employeeId), or(eq(attOtRequests.status, 'PENDING'), and(eq(attOtRequests.status, 'APPROVED'), gt(attOtRequests.date, resignDate)))));
export const pendingAdjustmentsOf = (employeeId: number) => db().select().from(attAdjustments).where(and(eq(attAdjustments.employeeId, employeeId), eq(attAdjustments.status, 'PENDING')));
export const openShiftChangesOf = (employeeId: number) => db().select().from(attShiftChanges).where(and(eq(attShiftChanges.employeeId, employeeId), inArray(attShiftChanges.status, ['PENDING', 'APPROVED'])));
export const findAdjustment = (id: number) => first(db().select().from(attAdjustments).where(eq(attAdjustments.id, id)));
export const setAdjustmentStatus = (id: number, status: RequestStatus, d: Decision) => db().update(attAdjustments).set(decisionColumns(status, d)).where(eq(attAdjustments.id, id));

export interface AdjustmentInsert {
  code: string;
  employeeId: number;
  date: string;
  shiftId: number;
  kind: AdjustmentKind;
  checkIn: string | null;
  checkOut: string | null;
  reason: string;
  requestTypeId?: number | null;
  createdBy: string;
  status?: RequestStatus;
  direct?: boolean;
  deciderId?: number | null;
  decidedAt?: string;
}
export async function insertAdjustment(values: AdjustmentInsert) {
  const [row] = await db().insert(attAdjustments).values({ ...values, createdAt: nowStr() }).returning();
  return row;
}
export const pendingAdjustmentOfShift = (employeeId: number, date: string, shiftId: number) =>
  first(db().select().from(attAdjustments).where(and(eq(attAdjustments.employeeId, employeeId), eq(attAdjustments.date, date), eq(attAdjustments.shiftId, shiftId), eq(attAdjustments.status, 'PENDING'))));
export const countAdjustmentsInRange = async (employeeId: number, from: string, to: string) =>
  (
    await db()
      .select({ n: count() })
      .from(attAdjustments)
      .where(and(eq(attAdjustments.employeeId, employeeId), eq(attAdjustments.direct, false), between(attAdjustments.date, from, to), inArray(attAdjustments.status, ['PENDING', 'APPROVED'])))
  )[0].n;
export const adjustmentsOfDay = (employeeId: number, date: string) =>
  db()
    .select({ request: attAdjustments, shiftCode: attShifts.code })
    .from(attAdjustments)
    .innerJoin(attShifts, eq(attShifts.id, attAdjustments.shiftId))
    .where(and(eq(attAdjustments.employeeId, employeeId), eq(attAdjustments.date, date)))
    .orderBy(desc(attAdjustments.id));
export const listAdjustments = (scope: SQL | undefined, from: string, to?: string, status?: RequestStatus) =>
  db()
    .select({ request: attAdjustments, ...employeeColumns, shiftCode: attShifts.code })
    .from(attAdjustments)
    .innerJoin(employees, eq(employees.id, attAdjustments.employeeId))
    .innerJoin(attShifts, eq(attShifts.id, attAdjustments.shiftId))
    .where(and(scope, gte(attAdjustments.date, from), to ? lte(attAdjustments.date, to) : undefined, status ? eq(attAdjustments.status, status) : undefined))
    .orderBy(desc(attAdjustments.date), desc(attAdjustments.id));
export const pendingAdjustmentsFor = (employeeIds: number[] | null) =>
  db()
    .select({ request: attAdjustments, ...employeeColumns, shiftCode: attShifts.code })
    .from(attAdjustments)
    .innerJoin(employees, eq(employees.id, attAdjustments.employeeId))
    .innerJoin(attShifts, eq(attShifts.id, attAdjustments.shiftId))
    .where(and(eq(attAdjustments.status, 'PENDING'), employeeIds ? inArray(attAdjustments.employeeId, employeeIds) : undefined))
    .orderBy(asc(attAdjustments.date));

export const findShiftChange = (id: number) => first(db().select().from(attShiftChanges).where(eq(attShiftChanges.id, id)));
// LVO-05: đổi ca đang chờ thì coi như người đó rời ca hiện tại; đổi ca đã duyệt đã nằm trong lịch ghi đè.
export const pendingShiftChangeDaysInRange = (employeeIds: number[], from: string, to: string) =>
  db()
    .select({ requestId: attShiftChanges.id, employeeId: attShiftChanges.employeeId, date: attShiftChangeDays.date, status: attShiftChanges.status })
    .from(attShiftChangeDays)
    .innerJoin(attShiftChanges, eq(attShiftChanges.id, attShiftChangeDays.requestId))
    .where(and(inArray(attShiftChanges.employeeId, employeeIds), eq(attShiftChanges.status, 'PENDING'), gte(attShiftChangeDays.date, from), lte(attShiftChangeDays.date, to)));
export const shiftChangeDays = (requestId: number) => db().select().from(attShiftChangeDays).where(eq(attShiftChangeDays.requestId, requestId)).orderBy(asc(attShiftChangeDays.date));
export const setShiftChangeStatus = (id: number, status: RequestStatus, d: Decision) => db().update(attShiftChanges).set(decisionColumns(status, d)).where(eq(attShiftChanges.id, id));
export async function insertShiftChange(values: { code: string; employeeId: number; reason: string; requestTypeId: number | null }, days: { date: string; dayTemplateId: number | null; shiftId: number | null }[]) {
  const [row] = await db().insert(attShiftChanges).values({ ...values, createdAt: nowStr() }).returning();
  await db().insert(attShiftChangeDays).values(days.map((d) => ({ ...d, requestId: row.id })));
  return row;
}
// BR-ATT-06: ngày đã có yêu cầu đổi ca đang chờ hoặc đã duyệt.
export const shiftChangeOnDate = (employeeId: number, date: string) =>
  first(
    db()
      .select({ id: attShiftChanges.id })
      .from(attShiftChangeDays)
      .innerJoin(attShiftChanges, eq(attShiftChanges.id, attShiftChangeDays.requestId))
      .where(and(eq(attShiftChanges.employeeId, employeeId), eq(attShiftChangeDays.date, date), inArray(attShiftChanges.status, ['PENDING', 'APPROVED']))),
  );
const SHIFT_CHANGE_DATES = sql<string[]>`(SELECT coalesce(array_agg(d.date::text ORDER BY d.date), '{}') FROM ${attShiftChangeDays} d WHERE d.request_id = ${attShiftChanges.id})`;
export const listShiftChanges = (scope: SQL | undefined, status?: RequestStatus) =>
  db()
    .select({ request: attShiftChanges, ...employeeColumns, dates: SHIFT_CHANGE_DATES })
    .from(attShiftChanges)
    .innerJoin(employees, eq(employees.id, attShiftChanges.employeeId))
    .where(and(scope, status ? eq(attShiftChanges.status, status) : undefined))
    .orderBy(desc(attShiftChanges.id))
    .limit(200);
export const pendingShiftChangesFor = (employeeIds: number[] | null) =>
  db()
    .select({ request: attShiftChanges, ...employeeColumns, dates: SHIFT_CHANGE_DATES })
    .from(attShiftChanges)
    .innerJoin(employees, eq(employees.id, attShiftChanges.employeeId))
    .where(and(eq(attShiftChanges.status, 'PENDING'), employeeIds ? inArray(attShiftChanges.employeeId, employeeIds) : undefined))
    .orderBy(asc(attShiftChanges.id));

export const pendingShiftChangesInRange = (from: string, to: string) =>
  db()
    .select()
    .from(attShiftChanges)
    .where(
      and(
        eq(attShiftChanges.status, 'PENDING'),
        inArray(attShiftChanges.id, db().select({ id: attShiftChangeDays.requestId }).from(attShiftChangeDays).where(and(gte(attShiftChangeDays.date, from), lte(attShiftChangeDays.date, to)))),
      ),
    );
export const pendingAdjustmentsInRange = (from: string, to: string) =>
  db().select().from(attAdjustments).where(and(eq(attAdjustments.status, 'PENDING'), between(attAdjustments.date, from, to)));
export const pendingOtInRange = (from: string, to: string) =>
  db().select().from(attOtRequests).where(and(eq(attOtRequests.status, 'PENDING'), between(attOtRequests.date, from, to)));

export const relatedOfDay = async (employeeId: number, date: string) => {
  const ot = await db()
    .select({ code: attOtRequests.code, status: attOtRequests.status })
    .from(attOtRequests)
    .where(and(eq(attOtRequests.employeeId, employeeId), eq(attOtRequests.date, date), ne(attOtRequests.status, 'CANCELLED')));
  const changes = await db()
    .select({ code: attShiftChanges.code, status: attShiftChanges.status })
    .from(attShiftChangeDays)
    .innerJoin(attShiftChanges, eq(attShiftChanges.id, attShiftChangeDays.requestId))
    .where(and(eq(attShiftChanges.employeeId, employeeId), eq(attShiftChangeDays.date, date), ne(attShiftChanges.status, 'CANCELLED')));
  return [...ot.map((r) => ({ type: 'Làm thêm giờ', ...r })), ...changes.map((r) => ({ type: 'Đổi ca', ...r }))];
};

// HOME-02: ca đã có đơn điều chỉnh đang chờ hoặc đã duyệt thì không còn là việc cần làm.
export const activeAdjustmentsInRange = (employeeId: number, from: string, to: string) =>
  db()
    .select({ date: attAdjustments.date, shiftId: attAdjustments.shiftId })
    .from(attAdjustments)
    .where(and(eq(attAdjustments.employeeId, employeeId), gte(attAdjustments.date, from), lte(attAdjustments.date, to), inArray(attAdjustments.status, ['PENDING', 'APPROVED'])));
