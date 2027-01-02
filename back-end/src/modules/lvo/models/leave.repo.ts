import { and, asc, between, desc, eq, gt, gte, inArray, lte, ne, or, sql, sum, type SQL } from 'drizzle-orm';
import { nowStr } from '../../../shared/clock.ts';
import { db, first } from '../../../shared/db.ts';
import { departments, employees, type ActiveStatus, type Decision, type RequestStatus } from '../../core/models/schema.ts';
import { leaveBalances, leaveHistory, leaveLedger, leaveRequestDays, leaveRequests, leaveTypes, type LeaveBalance } from './schema.ts';
import type { DaySession, LedgerKind } from './policy.ts';

export type LeaveTypeInput = Omit<typeof leaveTypes.$inferInsert, 'id' | 'status' | 'isSystem'>;

export const listTypes = (status?: ActiveStatus) => db().select().from(leaveTypes).where(status ? eq(leaveTypes.status, status) : undefined).orderBy(asc(leaveTypes.code));
// Loại gốc của đơn nghỉ là Nghỉ phép năm (chủ dự án chốt 22/12/2026): chạy mỗi lần khởi động để bản cài cũ cũng đúng.
export const markSystemType = (code: string) => db().update(leaveTypes).set({ isSystem: sql`${leaveTypes.code} = ${code}` });
export const typeUsed = async (typeId: number) => Boolean(await first(db().select({ id: leaveRequests.id }).from(leaveRequests).where(eq(leaveRequests.typeId, typeId)).limit(1)));
export const deleteType = (id: number) => db().delete(leaveTypes).where(eq(leaveTypes.id, id));
export const findType = (id: number) => first(db().select().from(leaveTypes).where(eq(leaveTypes.id, id)));
export const findTypeByCode = (code: string) => first(db().select().from(leaveTypes).where(eq(leaveTypes.code, code)));
export const typeTaken = async (code: string, name: string, exceptId?: number) =>
  Boolean(await first(db().select({ id: leaveTypes.id }).from(leaveTypes).where(and(sql`(${leaveTypes.code} = ${code} OR ${leaveTypes.name} = ${name})`, exceptId ? ne(leaveTypes.id, exceptId) : undefined))));
export async function insertType(data: LeaveTypeInput & { isSystem?: boolean }) {
  const [row] = await db().insert(leaveTypes).values(data).returning();
  return row;
}
export const updateType = (id: number, data: Partial<LeaveTypeInput> & { status?: ActiveStatus }) => db().update(leaveTypes).set(data).where(eq(leaveTypes.id, id));

export const findBalance = (employeeId: number, year: number) =>
  first(db().select().from(leaveBalances).where(and(eq(leaveBalances.employeeId, employeeId), eq(leaveBalances.year, year))));
export async function insertBalance(values: typeof leaveBalances.$inferInsert) {
  const [row] = await db().insert(leaveBalances).values(values).returning();
  return row;
}
export const updateBalance = (id: number, data: Partial<LeaveBalance>) => db().update(leaveBalances).set(data).where(eq(leaveBalances.id, id));
export const balancesWithCarry = (year: number) => db().select().from(leaveBalances).where(and(eq(leaveBalances.year, year), sql`${leaveBalances.carry} > ${leaveBalances.carryUsed} + ${leaveBalances.carryExpired}`));
export const listBalances = (scope: SQL | undefined, year: number) =>
  db()
    .select({ balance: leaveBalances, code: employees.code, fullName: employees.fullName, joinDate: employees.joinDate, departmentName: departments.name })
    .from(leaveBalances)
    .innerJoin(employees, eq(employees.id, leaveBalances.employeeId))
    .innerJoin(departments, eq(departments.id, employees.departmentId))
    .where(and(scope, eq(leaveBalances.year, year)))
    .orderBy(asc(employees.code));

// Báo cáo Phép và vắng mặt: số ngày nghỉ đã duyệt theo tháng và loại đơn trong một năm; ids null là cả công ty.
export const approvedDaysByMonth = (year: number, employeeIds: number[] | null) =>
  db()
    .select({
      month: sql<string>`substr(${leaveRequestDays.date}::text, 6, 2)`,
      employeeId: leaveRequests.employeeId,
      code: leaveTypes.code,
      name: leaveTypes.name,
      work: leaveTypes.countsAsWork,
      days: sql<number>`sum(${leaveRequestDays.value})::float`,
    })
    .from(leaveRequestDays)
    .innerJoin(leaveRequests, eq(leaveRequests.id, leaveRequestDays.requestId))
    .innerJoin(leaveTypes, eq(leaveTypes.id, leaveRequests.typeId))
    .where(and(eq(leaveRequests.status, 'APPROVED'), between(leaveRequestDays.date, `${year}-01-01`, `${year}-12-31`), employeeIds ? inArray(leaveRequests.employeeId, employeeIds) : undefined))
    .groupBy(sql`substr(${leaveRequestDays.date}::text, 6, 2)`, leaveRequests.employeeId, leaveTypes.code, leaveTypes.name, leaveTypes.countsAsWork);

export const insertLedger = (values: { employeeId: number; year: number; kind: LedgerKind; delta: number; balanceAfter: number; reference?: string | null; note?: string | null }) =>
  db().insert(leaveLedger).values({ ...values, at: nowStr() });
export const ledgerOf = (employeeId: number, year: number) => db().select().from(leaveLedger).where(and(eq(leaveLedger.employeeId, employeeId), eq(leaveLedger.year, year))).orderBy(desc(leaveLedger.id));

export const heldDays = async (employeeId: number, year: number) =>
  Number(
    (
      await db()
        .select({ n: sum(leaveRequestDays.value) })
        .from(leaveRequestDays)
        .innerJoin(leaveRequests, eq(leaveRequests.id, leaveRequestDays.requestId))
        .innerJoin(leaveTypes, eq(leaveTypes.id, leaveRequests.typeId))
        .where(and(eq(leaveRequests.employeeId, employeeId), eq(leaveRequests.status, 'PENDING'), eq(leaveTypes.deductAnnual, true), between(leaveRequestDays.date, `${year}-01-01`, `${year}-12-31`)))
    )[0].n ?? 0,
  );

// Ngày phép năm của các đơn đang chờ hoặc đã duyệt, trong một khoảng ngày.
export const annualDaysBetween = async (employeeId: number, status: 'PENDING' | 'APPROVED', from: string, to: string) =>
  Number(
    (
      await db()
        .select({ n: sum(leaveRequestDays.value) })
        .from(leaveRequestDays)
        .innerJoin(leaveRequests, eq(leaveRequests.id, leaveRequestDays.requestId))
        .innerJoin(leaveTypes, eq(leaveTypes.id, leaveRequests.typeId))
        .where(and(eq(leaveRequests.employeeId, employeeId), eq(leaveRequests.status, status), eq(leaveTypes.deductAnnual, true), between(leaveRequestDays.date, from, to)))
    )[0].n ?? 0,
  );

// Đơn của người đã nghỉ việc cần hủy: đang chờ duyệt, hoặc đã duyệt nhưng bắt đầu sau ngày nghỉ.
export const toCancelAfterResignation = (employeeId: number, resignDate: string) =>
  db().select().from(leaveRequests).where(and(eq(leaveRequests.employeeId, employeeId), or(eq(leaveRequests.status, 'PENDING'), and(eq(leaveRequests.status, 'APPROVED'), gt(leaveRequests.fromDate, resignDate)))));
export const findRequest = (id: number) => first(db().select().from(leaveRequests).where(eq(leaveRequests.id, id)));
export async function insertRequest(values: Omit<typeof leaveRequests.$inferInsert, 'id' | 'createdAt'>, days: { date: string; session: DaySession; value: number }[]) {
  const [row] = await db().insert(leaveRequests).values({ ...values, createdAt: nowStr() }).returning();
  await db().insert(leaveRequestDays).values(days.map((d) => ({ ...d, requestId: row.id })));
  return row;
}
export const setRequestStatus = (id: number, status: RequestStatus, d: Decision) =>
  db().update(leaveRequests).set({ status, deciderId: d.deciderId, decidedAt: d.decidedAt, decisionReason: d.reason }).where(eq(leaveRequests.id, id));
export const requestDays = (requestId: number) => db().select().from(leaveRequestDays).where(eq(leaveRequestDays.requestId, requestId)).orderBy(asc(leaveRequestDays.date));
export async function replaceRequestDays(id: number, days: { date: string; session: DaySession; value: number }[], total: number) {
  await db().delete(leaveRequestDays).where(eq(leaveRequestDays.requestId, id));
  if (days.length) await db().insert(leaveRequestDays).values(days.map((d) => ({ ...d, requestId: id })));
  await db().update(leaveRequests).set({ days: total }).where(eq(leaveRequests.id, id));
}

export const eraseReasons = async (employeeId: number, blank: string) =>
  (await db().update(leaveRequests).set({ reason: blank, decisionReason: null }).where(eq(leaveRequests.employeeId, employeeId)).returning({ id: leaveRequests.id })).map((r) => r.id);

export const addHistory = (requestId: number, actorName: string, action: string, reason?: string | null) =>
  db().insert(leaveHistory).values({ requestId, actorName, action, reason, at: nowStr() });
export const historyOf = (requestId: number) => db().select().from(leaveHistory).where(eq(leaveHistory.requestId, requestId)).orderBy(asc(leaveHistory.id));

// Đơn HR tạo hộ: dòng đầu của lịch sử ghi "Tạo hộ" thay cho "Gửi đơn".
export const createdOnBehalf = async (requestId: number) =>
  Boolean(await first(db().select({ id: leaveHistory.id }).from(leaveHistory).where(and(eq(leaveHistory.requestId, requestId), eq(leaveHistory.action, 'Tạo hộ')))));

// Các ngày đã đăng ký của một nhân viên, phục vụ kiểm tra trùng (BR-LVO-06).
export const activeDaysInRange = (employeeId: number, from: string, to: string, exceptRequestId?: number) =>
  db()
    .select({ date: leaveRequestDays.date, session: leaveRequestDays.session, code: leaveRequests.code, status: leaveRequests.status, typeName: leaveTypes.name, remote: leaveTypes.remoteWork })
    .from(leaveRequestDays)
    .innerJoin(leaveRequests, eq(leaveRequests.id, leaveRequestDays.requestId))
    .innerJoin(leaveTypes, eq(leaveTypes.id, leaveRequests.typeId))
    .where(
      and(
        eq(leaveRequests.employeeId, employeeId),
        between(leaveRequestDays.date, from, to),
        inArray(leaveRequests.status, ['PENDING', 'APPROVED']),
        exceptRequestId ? ne(leaveRequests.id, exceptRequestId) : undefined,
      ),
    );

export const approvedDayOf = (employeeId: number, date: string) =>
  db()
    .select({ session: leaveRequestDays.session, paid: leaveTypes.paid, work: leaveTypes.countsAsWork, remote: leaveTypes.remoteWork, requirePunch: leaveRequests.requirePunch, code: leaveTypes.code })
    .from(leaveRequestDays)
    .innerJoin(leaveRequests, eq(leaveRequests.id, leaveRequestDays.requestId))
    .innerJoin(leaveTypes, eq(leaveTypes.id, leaveRequests.typeId))
    .where(and(eq(leaveRequests.employeeId, employeeId), eq(leaveRequestDays.date, date), eq(leaveRequests.status, 'APPROVED')));

const REQUEST_VIEW = { request: leaveRequests, typeCode: leaveTypes.code, typeName: leaveTypes.name, employeeCode: employees.code, employeeName: employees.fullName, departmentName: departments.name };

const requestView = () =>
  db()
    .select(REQUEST_VIEW)
    .from(leaveRequests)
    .innerJoin(leaveTypes, eq(leaveTypes.id, leaveRequests.typeId))
    .innerJoin(employees, eq(employees.id, leaveRequests.employeeId))
    .innerJoin(departments, eq(departments.id, employees.departmentId));

export interface RequestFilter {
  year?: number;
  // Đơn có ngày nghỉ cuối từ ngày này trở đi, không chặn phía sau nên đơn nghỉ xin trước vẫn hiện.
  from?: string;
  status?: RequestStatus;
  typeId?: number;
  departmentId?: number;
}

export const listRequests = (scope: SQL | undefined, f: RequestFilter) =>
  requestView()
    .where(
      and(
        scope,
        f.year ? and(lte(leaveRequests.fromDate, `${f.year}-12-31`), gte(leaveRequests.toDate, `${f.year}-01-01`)) : undefined,
        f.from ? gte(leaveRequests.toDate, f.from) : undefined,
        f.status ? eq(leaveRequests.status, f.status) : undefined,
        f.typeId ? eq(leaveRequests.typeId, f.typeId) : undefined,
        f.departmentId ? eq(employees.departmentId, f.departmentId) : undefined,
      ),
    )
    .orderBy(desc(leaveRequests.id))
    .limit(300);
export const findRequestView = (id: number) => first(requestView().where(eq(leaveRequests.id, id)));
export const pendingFor = (employeeIds: number[] | null) =>
  requestView().where(and(eq(leaveRequests.status, 'PENDING'), employeeIds ? inArray(leaveRequests.employeeId, employeeIds) : undefined)).orderBy(asc(leaveRequests.fromDate));
export const pendingInRange = (from: string, to: string) =>
  db().select().from(leaveRequests).where(and(eq(leaveRequests.status, 'PENDING'), lte(leaveRequests.fromDate, to), gte(leaveRequests.toDate, from)));
export const activeTouching = (dates: string[], employeeId?: number) =>
  db()
    .selectDistinct({ request: leaveRequests })
    .from(leaveRequests)
    .where(and(inArray(leaveRequests.status, ['PENDING', 'APPROVED']), employeeId ? eq(leaveRequests.employeeId, employeeId) : undefined, lte(leaveRequests.fromDate, dates.at(-1)!), gte(leaveRequests.toDate, dates[0])));

// F06.2: lịch nghỉ tháng. Lý do và loại nghỉ không nằm trong kết quả (LVO mục 2.3).
export const calendarRows = (from: string, to: string, employeeIds: number[] | null) =>
  db()
    .select({ date: leaveRequestDays.date, session: leaveRequestDays.session, status: leaveRequests.status, employeeId: leaveRequests.employeeId, fullName: employees.fullName })
    .from(leaveRequestDays)
    .innerJoin(leaveRequests, eq(leaveRequests.id, leaveRequestDays.requestId))
    .innerJoin(employees, eq(employees.id, leaveRequests.employeeId))
    .where(and(between(leaveRequestDays.date, from, to), inArray(leaveRequests.status, ['PENDING', 'APPROVED']), employeeIds ? inArray(leaveRequests.employeeId, employeeIds) : undefined))
    .orderBy(asc(leaveRequestDays.date));

// SHR-04: phép năm trước còn dư và sắp hết hạn dùng.
export const expiringCarry = (year: number, from: string, to: string) =>
  db()
    .select({ employeeId: leaveBalances.employeeId, remaining: sql<number>`${leaveBalances.carry} - ${leaveBalances.carryUsed} - ${leaveBalances.carryExpired}`, expiry: leaveBalances.carryExpiry })
    .from(leaveBalances)
    .where(and(eq(leaveBalances.year, year), gte(leaveBalances.carryExpiry, from), lte(leaveBalances.carryExpiry, to), sql`${leaveBalances.carry} > ${leaveBalances.carryUsed} + ${leaveBalances.carryExpired}`));
