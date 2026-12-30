import { and, asc, between, desc, eq, gte, inArray, isNotNull, isNull, lt, lte, ne, or, sql } from 'drizzle-orm';
import { nowStr } from '../../../shared/clock.ts';
import { db, first } from '../../../shared/db.ts';
import { attOtActuals, attPunches, attResults, attSchedule, attShifts } from './schema.ts';
import type { OtType, PunchKind, PunchSource } from './policy.ts';

export interface PunchInput {
  employeeId: number;
  at: string;
  source: PunchSource;
  kind?: PunchKind | null;
  ip?: string | null;
  lat?: number | null;
  lng?: number | null;
  place?: string | null;
  distance?: number | null;
  device?: string | null;
  photoFileId?: number | null;
  refType?: string | null;
  refId?: number | null;
}

export const insertPunch = (values: PunchInput) => db().insert(attPunches).values({ ...values, createdAt: nowStr() });
// Lượt chấm do một đơn tạo ra (vd. đơn điều chỉnh bị hủy sau khi duyệt).
export const deletePunchesOf = (refType: string, refId: number) => db().delete(attPunches).where(and(eq(attPunches.refType, refType), eq(attPunches.refId, refId)));

export const punchesOfDay = (employeeId: number, date: string) =>
  db()
    .select()
    .from(attPunches)
    .where(and(eq(attPunches.employeeId, employeeId), between(attPunches.at, `${date} 00:00:00`, `${date} 23:59:59`)))
    .orderBy(asc(attPunches.at));

// Xóa tọa độ, ảnh và địa chỉ tra từ tọa độ (lượt chấm Online không có địa điểm công ty nên distance trống); trả về id ảnh để xóa file.
export async function clearLocations(before: string, employeeId?: number) {
  const due = and(lt(attPunches.at, before), employeeId ? eq(attPunches.employeeId, employeeId) : undefined, or(isNotNull(attPunches.lat), isNotNull(attPunches.photoFileId)));
  const photos = await db().select({ id: attPunches.photoFileId }).from(attPunches).where(and(due, isNotNull(attPunches.photoFileId)));
  await db().update(attPunches).set({ lat: null, lng: null, photoFileId: null, place: sql`case when ${attPunches.distance} is null then null else ${attPunches.place} end` }).where(due);
  return photos.map((p) => p.id!);
}

export const punchExists = async (employeeId: number, at: string) =>
  Boolean(await first(db().select({ id: attPunches.id }).from(attPunches).where(and(eq(attPunches.employeeId, employeeId), sql`date_trunc('minute', ${attPunches.at}) = date_trunc('minute', ${at}::timestamp)`))));

export const hasPunches = async (employeeId: number) => Boolean(await first(db().select({ id: attPunches.id }).from(attPunches).where(eq(attPunches.employeeId, employeeId))));

// Chỉ lấy cột đủ để bỏ lượt trùng; trang nào xem mới đọc đủ bằng punchesByIds.
export const punchKeys = (employeeIds: number[] | null, from: string, to: string) =>
  db()
    .select({ id: attPunches.id, employeeId: attPunches.employeeId, at: attPunches.at, source: attPunches.source, kind: attPunches.kind })
    .from(attPunches)
    .where(and(employeeIds ? inArray(attPunches.employeeId, employeeIds) : undefined, between(attPunches.at, `${from} 00:00:00`, `${to} 23:59:59`)));

export const punchesByIds = (ids: number[]) =>
  db().select().from(attPunches).where(inArray(attPunches.id, ids)).orderBy(desc(attPunches.at), desc(attPunches.id));

// Log thô từ máy, web, GPS để đối chiếu; lượt Điều chỉnh là giờ do người sửa nên không tính.
export const rawPunchesInRange = (employeeIds: number[], from: string, to: string) =>
  db()
    .select({ employeeId: attPunches.employeeId, at: attPunches.at, source: attPunches.source, kind: attPunches.kind })
    .from(attPunches)
    .where(and(inArray(attPunches.employeeId, employeeIds), ne(attPunches.source, 'ADJUST'), between(attPunches.at, `${from} 00:00:00`, `${to} 23:59:59`)))
    .orderBy(asc(attPunches.at));

type ResultValues = Omit<typeof attResults.$inferInsert, 'id' | 'notified'>;

export const upsertResult = (values: ResultValues) =>
  db()
    .insert(attResults)
    .values(values)
    .onConflictDoUpdate({
      target: [attResults.employeeId, attResults.date, attResults.shiftId],
      set: {
        checkIn: values.checkIn,
        checkOut: values.checkOut,
        lateMinutes: values.lateMinutes,
        earlyMinutes: values.earlyMinutes,
        workValue: values.workValue,
        normValue: values.normValue,
        status: values.status,
        leaveCode: values.leaveCode,
        onsite: values.onsite,
        adjusted: values.adjusted,
        final: values.final,
      },
    });

export const deleteResultsOfDay = (employeeId: number, date: string) => db().delete(attResults).where(and(eq(attResults.employeeId, employeeId), eq(attResults.date, date)));
export const deleteStaleResults = (employeeId: number, date: string, keepShiftIds: number[]) =>
  db()
    .delete(attResults)
    .where(and(eq(attResults.employeeId, employeeId), eq(attResults.date, date), keepShiftIds.length ? sql`${attResults.shiftId} NOT IN (${sql.join(keepShiftIds.map((id) => sql`${id}`), sql`, `)})` : undefined));

export const resultsOfDay = (employeeId: number, date: string) =>
  db()
    .select({ result: attResults, shift: attShifts })
    .from(attResults)
    .innerJoin(attShifts, eq(attShifts.id, attResults.shiftId))
    .where(and(eq(attResults.employeeId, employeeId), eq(attResults.date, date)))
    .orderBy(asc(attShifts.startTime));

export const resultsInRange = (employeeIds: number[] | null, from: string, to: string) =>
  db()
    .select({ result: attResults, shift: attShifts })
    .from(attResults)
    .innerJoin(attShifts, eq(attShifts.id, attResults.shiftId))
    .where(and(employeeIds ? inArray(attResults.employeeId, employeeIds) : undefined, between(attResults.date, from, to)));

export const unnotifiedAttention = () =>
  db()
    .select({ id: attResults.id, employeeId: attResults.employeeId, date: attResults.date, status: attResults.status })
    .from(attResults)
    .where(and(eq(attResults.final, true), eq(attResults.notified, false), inArray(attResults.status, ['MISSING_IN', 'MISSING_OUT', 'ABSENT'])));
export const markNotified = (id: number) => db().update(attResults).set({ notified: true }).where(eq(attResults.id, id));

export const notFinalBetween = (from: string, to: string) =>
  db().selectDistinct({ employeeId: attResults.employeeId, date: attResults.date }).from(attResults).where(and(eq(attResults.final, false), gte(attResults.date, from), lte(attResults.date, to)));

export const scheduledWithoutResult = (date: string) =>
  db()
    .selectDistinct({ employeeId: attSchedule.employeeId, date: attSchedule.date })
    .from(attSchedule)
    .leftJoin(attResults, and(eq(attResults.employeeId, attSchedule.employeeId), eq(attResults.date, attSchedule.date), eq(attResults.shiftId, attSchedule.shiftId)))
    .where(and(eq(attSchedule.date, date), eq(attSchedule.status, 'PUBLISHED'), isNull(attResults.id)));

export async function replaceOtActuals(employeeId: number, date: string, rows: { requestId: number | null; minutes: number; makeupMinutes?: number; otType: OtType }[]) {
  await db().delete(attOtActuals).where(and(eq(attOtActuals.employeeId, employeeId), eq(attOtActuals.date, date)));
  if (rows.length) await db().insert(attOtActuals).values(rows.map((r) => ({ ...r, employeeId, date })));
}

export const otActualsInRange = (employeeIds: number[] | null, from: string, to: string) =>
  db().select().from(attOtActuals).where(and(employeeIds ? inArray(attOtActuals.employeeId, employeeIds) : undefined, between(attOtActuals.date, from, to)));
