import { and, asc, between, desc, eq, gte, inArray, isNotNull, isNull, lt, lte, ne, notExists, or, sql } from 'drizzle-orm';
import { nowStr } from '../../../shared/clock.ts';
import { db, first } from '../../../shared/db.ts';
import { attOtActuals, attOverrides, attPeriods, attPunches, attResults, attSchedule, attShifts } from './schema.ts';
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

// Mỗi người mỗi ngày một dòng. alreadyNotified: ca khác trong ngày chốt sớm hơn đã báo rồi.
const needsAttention = and(eq(attResults.final, true), inArray(attResults.status, ['MISSING_IN', 'MISSING_OUT', 'ABSENT']));
export const unnotifiedAttentionDays = () =>
  db()
    .select({ employeeId: attResults.employeeId, date: attResults.date, alreadyNotified: sql<boolean>`bool_or(${attResults.notified})` })
    .from(attResults)
    .where(needsAttention)
    .groupBy(attResults.employeeId, attResults.date)
    .having(sql`not bool_and(${attResults.notified})`);
export const markDayNotified = (employeeId: number, date: string) =>
  db().update(attResults).set({ notified: true }).where(and(eq(attResults.employeeId, employeeId), eq(attResults.date, date), needsAttention));

// BR-ATT-19: ngày thuộc kỳ đã chốt thì không tính lại.
const inOpenPeriod = (date: typeof attResults.date | typeof attSchedule.date | typeof attOverrides.date) =>
  notExists(db().select({ id: attPeriods.id }).from(attPeriods).where(and(eq(attPeriods.status, 'CLOSED'), lte(attPeriods.startDate, date), gte(attPeriods.endDate, date))));

export const notFinalUntil = (until: string) =>
  db().selectDistinct({ employeeId: attResults.employeeId, date: attResults.date }).from(attResults).where(and(eq(attResults.final, false), lte(attResults.date, until), inOpenPeriod(attResults.date)));

// Theo lịch hiệu lực (BR-ATT-07): ngày đã đổi ca thì so với ca mới, không so với lịch gốc.
export async function scheduledWithoutResult(until: string) {
  const overridden = db().select({ id: attOverrides.id }).from(attOverrides).where(and(eq(attOverrides.employeeId, attSchedule.employeeId), eq(attOverrides.date, attSchedule.date)));
  const planned = await db()
    .selectDistinct({ employeeId: attSchedule.employeeId, date: attSchedule.date })
    .from(attSchedule)
    .leftJoin(attResults, and(eq(attResults.employeeId, attSchedule.employeeId), eq(attResults.date, attSchedule.date), eq(attResults.shiftId, attSchedule.shiftId)))
    .where(and(lte(attSchedule.date, until), eq(attSchedule.status, 'PUBLISHED'), isNull(attResults.id), notExists(overridden), inOpenPeriod(attSchedule.date)));
  const changed = await db()
    .selectDistinct({ employeeId: attOverrides.employeeId, date: attOverrides.date })
    .from(attOverrides)
    .leftJoin(attResults, and(eq(attResults.employeeId, attOverrides.employeeId), eq(attResults.date, attOverrides.date), eq(attResults.shiftId, attOverrides.shiftId)))
    .where(and(lte(attOverrides.date, until), isNull(attResults.id), inOpenPeriod(attOverrides.date)));
  return [...planned, ...changed];
}

export async function replaceOtActuals(employeeId: number, date: string, rows: { requestId: number | null; minutes: number; makeupMinutes?: number; otType: OtType }[]) {
  await db().delete(attOtActuals).where(and(eq(attOtActuals.employeeId, employeeId), eq(attOtActuals.date, date)));
  if (rows.length) await db().insert(attOtActuals).values(rows.map((r) => ({ ...r, employeeId, date })));
}

export const otActualsInRange = (employeeIds: number[] | null, from: string, to: string) =>
  db().select().from(attOtActuals).where(and(employeeIds ? inArray(attOtActuals.employeeId, employeeIds) : undefined, between(attOtActuals.date, from, to)));
