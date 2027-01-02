import { and, asc, count, desc, eq, gt, gte, ilike, inArray, isNotNull, lt, lte, ne, or, sql, type SQL } from 'drizzle-orm';
import { nowStr } from '../../../shared/clock.ts';
import { db, first } from '../../../shared/db.ts';
import { employees, type ActiveStatus, type Decision, type RequestStatus } from '../../core/models/schema.ts';
import { gpsEvidence, onsiteMembers, onsiteRequests, workLocations } from './schema.ts';
import type { OnsiteKind } from './policy.ts';

export interface LocationInput {
  name: string;
  address: string;
  lat: number;
  lng: number;
  radius: number;
  forAttendance?: boolean;
}

export const listLocations = (q?: string, status?: ActiveStatus) =>
  db()
    .select()
    .from(workLocations)
    .where(and(status ? eq(workLocations.status, status) : undefined, q ? or(ilike(workLocations.name, `%${q}%`), ilike(workLocations.address, `%${q}%`)) : undefined))
    .orderBy(asc(workLocations.name));
export const findLocation = (id: number) => first(db().select().from(workLocations).where(eq(workLocations.id, id)));
export const attendanceLocations = () => db().select().from(workLocations).where(and(eq(workLocations.forAttendance, true), eq(workLocations.status, 'ACTIVE')));
export const locationNameTaken = async (name: string, exceptId?: number) =>
  Boolean(await first(db().select({ id: workLocations.id }).from(workLocations).where(and(eq(workLocations.name, name), exceptId ? ne(workLocations.id, exceptId) : undefined))));
export async function insertLocation(data: LocationInput, createdBy: number | null) {
  const [row] = await db().insert(workLocations).values({ ...data, createdBy }).returning();
  return row;
}
export const updateLocation = (id: number, data: Partial<LocationInput> & { status?: ActiveStatus }) => db().update(workLocations).set(data).where(eq(workLocations.id, id));
export const deleteLocation = (id: number) => db().delete(workLocations).where(eq(workLocations.id, id));
export const openOnsiteAtLocation = async (locationId: number, date: string) =>
  (await db().select({ n: count() }).from(onsiteRequests).where(and(eq(onsiteRequests.locationId, locationId), inArray(onsiteRequests.status, ['PENDING', 'APPROVED']), gte(onsiteRequests.toDate, date))))[0].n;

// Đợt Onsite có người đã nghỉ việc tham gia mà cần xử lý: đang chờ duyệt, hoặc đã duyệt nhưng bắt đầu sau ngày nghỉ.
export const toLeaveAfterResignation = async (employeeId: number, resignDate: string) =>
  (
    await db()
      .select({ request: onsiteRequests })
      .from(onsiteRequests)
      .innerJoin(onsiteMembers, eq(onsiteMembers.requestId, onsiteRequests.id))
      .where(and(eq(onsiteMembers.employeeId, employeeId), or(eq(onsiteRequests.status, 'PENDING'), and(eq(onsiteRequests.status, 'APPROVED'), gt(onsiteRequests.fromDate, resignDate)))))
  ).map((r) => r.request);
// Yêu cầu Onsite đã dùng loại đơn này, để CORE không xóa loại đang có lịch sử.
export const typeUsed = async (requestTypeId: number) => Boolean(await first(db().select({ id: onsiteRequests.id }).from(onsiteRequests).where(eq(onsiteRequests.requestTypeId, requestTypeId)).limit(1)));

export const findOnsite = (id: number) => first(db().select().from(onsiteRequests).where(eq(onsiteRequests.id, id)));
export interface OnsiteInsert {
  code: string;
  employeeId: number;
  kind: OnsiteKind;
  title: string;
  locationId: number;
  fromDate: string;
  toDate: string;
  purpose: string;
  status: RequestStatus;
  deciderId?: number | null;
  decidedAt?: string | null;
}
export async function insertOnsite(values: OnsiteInsert, memberIds: number[]) {
  const [row] = await db().insert(onsiteRequests).values({ ...values, createdAt: nowStr() }).returning();
  await db().insert(onsiteMembers).values(memberIds.map((employeeId) => ({ requestId: row.id, employeeId })));
  return row;
}
export const updateOnsite = (id: number, data: Partial<typeof onsiteRequests.$inferInsert>) => db().update(onsiteRequests).set(data).where(eq(onsiteRequests.id, id));
export const setOnsiteStatus = (id: number, status: RequestStatus, d: Decision) =>
  db().update(onsiteRequests).set({ status, deciderId: d.deciderId, decidedAt: d.decidedAt, decisionReason: d.reason }).where(eq(onsiteRequests.id, id));
export const memberIds = async (requestId: number) => (await db().select({ id: onsiteMembers.employeeId }).from(onsiteMembers).where(eq(onsiteMembers.requestId, requestId))).map((m) => m.id);
export const addMember = (requestId: number, employeeId: number) => db().insert(onsiteMembers).values({ requestId, employeeId }).onConflictDoNothing();
export const removeMember = (requestId: number, employeeId: number) => db().delete(onsiteMembers).where(and(eq(onsiteMembers.requestId, requestId), eq(onsiteMembers.employeeId, employeeId)));

const ACTIVE: RequestStatus[] = ['PENDING', 'APPROVED'];

export const activeForMember = (employeeId: number, from: string, to: string, exceptId?: number) =>
  first(
    db()
      .select({ id: onsiteRequests.id, code: onsiteRequests.code, fromDate: onsiteRequests.fromDate })
      .from(onsiteRequests)
      .innerJoin(onsiteMembers, eq(onsiteMembers.requestId, onsiteRequests.id))
      .where(and(eq(onsiteMembers.employeeId, employeeId), inArray(onsiteRequests.status, ACTIVE), lte(onsiteRequests.fromDate, to), gte(onsiteRequests.toDate, from), exceptId ? ne(onsiteRequests.id, exceptId) : undefined)),
  );

export const approvedOnDate = (employeeId: number, date: string) =>
  db()
    .select({ onsite: onsiteRequests, location: workLocations })
    .from(onsiteRequests)
    .innerJoin(onsiteMembers, eq(onsiteMembers.requestId, onsiteRequests.id))
    .innerJoin(workLocations, eq(workLocations.id, onsiteRequests.locationId))
    .where(and(eq(onsiteMembers.employeeId, employeeId), eq(onsiteRequests.status, 'APPROVED'), lte(onsiteRequests.fromDate, date), gte(onsiteRequests.toDate, date)));

export const relatedOnDate = (employeeId: number, date: string) =>
  db()
    .select({ code: onsiteRequests.code, status: onsiteRequests.status })
    .from(onsiteRequests)
    .innerJoin(onsiteMembers, eq(onsiteMembers.requestId, onsiteRequests.id))
    .where(and(eq(onsiteMembers.employeeId, employeeId), ne(onsiteRequests.status, 'CANCELLED'), lte(onsiteRequests.fromDate, date), gte(onsiteRequests.toDate, date)));

const MEMBERS = sql<string[]>`(SELECT coalesce(array_agg(e.full_name ORDER BY e.full_name), '{}') FROM ${onsiteMembers} m JOIN ${employees} e ON e.id = m.employee_id WHERE m.request_id = ${onsiteRequests.id})`;
const listView = () =>
  db()
    .select({ onsite: onsiteRequests, locationName: workLocations.name, employeeName: employees.fullName, members: MEMBERS })
    .from(onsiteRequests)
    .innerJoin(workLocations, eq(workLocations.id, onsiteRequests.locationId))
    .innerJoin(employees, eq(employees.id, onsiteRequests.employeeId));

// Người thấy yêu cầu: trong phạm vi theo người tạo hoặc là người tham gia.
export const listOnsite = (scopeIds: number[] | null, status?: RequestStatus, assignedIds: number[] = []) =>
  listView()
    .where(
      and(
        status ? eq(onsiteRequests.status, status) : undefined,
        scopeIds
          ? or(
              inArray(onsiteRequests.employeeId, scopeIds),
              inArray(onsiteRequests.id, assignedIds),
              sql`EXISTS (SELECT 1 FROM ${onsiteMembers} m WHERE m.request_id = ${onsiteRequests.id} AND m.employee_id IN (${sql.join(scopeIds.length ? scopeIds.map((i) => sql`${i}`) : [sql`0`], sql`, `)}))`,
            )
          : undefined,
      ),
    )
    .orderBy(desc(onsiteRequests.fromDate))
    .limit(300);
export const pendingOnsiteFor = (employeeIds: number[] | null) =>
  listView().where(and(eq(onsiteRequests.status, 'PENDING'), employeeIds ? inArray(onsiteRequests.employeeId, employeeIds) : undefined)).orderBy(asc(onsiteRequests.fromDate));
export const pendingInRange = (from: string, to: string) =>
  db().select().from(onsiteRequests).where(and(eq(onsiteRequests.status, 'PENDING'), lte(onsiteRequests.fromDate, to), gte(onsiteRequests.toDate, from)));
export const approvedRunningOn = (date: string) =>
  db()
    .select({ onsiteId: onsiteRequests.id, code: onsiteRequests.code, employeeId: onsiteMembers.employeeId })
    .from(onsiteRequests)
    .innerJoin(onsiteMembers, eq(onsiteMembers.requestId, onsiteRequests.id))
    .where(and(eq(onsiteRequests.status, 'APPROVED'), lte(onsiteRequests.fromDate, date), gte(onsiteRequests.toDate, date)));
// Báo cáo Phép và vắng mặt: các đợt Onsite đã duyệt chạm vào một năm, mỗi dòng một người tham gia.
export const approvedMembersInYear = (year: number, employeeIds: number[] | null) =>
  db()
    .select({ employeeId: onsiteMembers.employeeId, fromDate: onsiteRequests.fromDate, toDate: onsiteRequests.toDate })
    .from(onsiteRequests)
    .innerJoin(onsiteMembers, eq(onsiteMembers.requestId, onsiteRequests.id))
    .where(and(eq(onsiteRequests.status, 'APPROVED'), lte(onsiteRequests.fromDate, `${year}-12-31`), gte(onsiteRequests.toDate, `${year}-01-01`), employeeIds ? inArray(onsiteMembers.employeeId, employeeIds) : undefined));

export const approvedEnded = (date: string) => db().select().from(onsiteRequests).where(and(eq(onsiteRequests.status, 'APPROVED'), lte(onsiteRequests.toDate, date)));

export const clearLocations = (before: string, employeeId?: number) =>
  db().update(gpsEvidence).set({ lat: null, lng: null }).where(and(lt(gpsEvidence.at, before), isNotNull(gpsEvidence.lat), employeeId ? eq(gpsEvidence.employeeId, employeeId) : undefined));
export async function insertEvidence(values: Omit<typeof gpsEvidence.$inferInsert, 'id'>) {
  const [row] = await db().insert(gpsEvidence).values(values).returning();
  return row;
}
export const evidenceList = (scope: SQL | undefined, onsiteId?: number) =>
  db()
    .select({ evidence: gpsEvidence, employeeName: employees.fullName })
    .from(gpsEvidence)
    .innerJoin(employees, eq(employees.id, gpsEvidence.employeeId))
    .where(and(scope, onsiteId ? eq(gpsEvidence.onsiteId, onsiteId) : undefined))
    .orderBy(desc(gpsEvidence.id))
    .limit(300);
export const validEvidence = (onsiteId: number) =>
  db().select().from(gpsEvidence).where(and(eq(gpsEvidence.onsiteId, onsiteId), eq(gpsEvidence.valid, true)));
export const evidenceToday = (employeeId: number, date: string) =>
  db()
    .select()
    .from(gpsEvidence)
    .where(and(eq(gpsEvidence.employeeId, employeeId), sql`${gpsEvidence.at}::date = ${date}`))
    .orderBy(desc(gpsEvidence.id));
