import { and, asc, between, count, desc, eq, getTableColumns, gte, ilike, inArray, isNotNull, lt, lte, ne, or, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { nowStr } from '../../../shared/clock.ts';
import { db, first } from '../../../shared/db.ts';
import { departments, employeeHistory, employees, employeeSuspensions, positions, roles, transfers, userRoles, users, type EducationLevel, type EmployeeStatus, type EmployeeType, type MaritalStatus, type TransferStatus, type WorkMode, type WorkType } from './schema.ts';

const manager = alias(employees, 'manager');

const employeeView = () =>
  db()
    .select({ ...getTableColumns(employees), departmentName: departments.name, positionName: positions.name, managerName: manager.fullName })
    .from(employees)
    .innerJoin(departments, eq(departments.id, employees.departmentId))
    .innerJoin(positions, eq(positions.id, employees.positionId))
    .leftJoin(manager, eq(manager.id, employees.managerId));

export type EmployeeView = Awaited<ReturnType<typeof employeeView>>[number];

export const findEmployee = (id: number) => first(db().select().from(employees).where(eq(employees.id, id)));
export const findEmployeeView = (id: number) => first(employeeView().where(eq(employees.id, id)));
export const findEmployeeByCode = (code: string) =>
  first(db().select({ id: employees.id, joinDate: employees.joinDate, resignDate: employees.resignDate }).from(employees).where(eq(employees.code, code)));

export interface EmployeeFilter {
  q?: string;
  departmentId?: number;
  positionId?: number;
  status?: EmployeeStatus;
  employeeType?: EmployeeType;
  workType?: WorkType;
  limit: number;
  offset: number;
}

export async function listEmployees(scope: SQL | undefined, { q, departmentId, positionId, status, employeeType, workType, limit, offset }: EmployeeFilter) {
  const where = and(
    scope,
    q ? or(ilike(employees.code, `%${q}%`), ilike(employees.fullName, `%${q}%`), ilike(employees.workEmail, `%${q}%`)) : undefined,
    departmentId ? eq(employees.departmentId, departmentId) : undefined,
    positionId ? eq(employees.positionId, positionId) : undefined,
    status ? eq(employees.status, status) : undefined,
    employeeType ? eq(employees.employeeType, employeeType) : undefined,
    workType ? eq(employees.workType, workType) : undefined,
  );
  const [{ total }] = await db().select({ total: count() }).from(employees).where(where);
  return { total, rows: await employeeView().where(where).orderBy(asc(employees.code)).limit(limit).offset(offset) };
}

// Người đang làm việc trong danh sách; null là tất cả.
export const activeAmong = (ids: number[] | null) => pickEmployees(ids ? inArray(employees.id, ids) : undefined, undefined, 'ACTIVE');

export const pickEmployees = (scope: SQL | undefined, q: string | undefined, status: EmployeeStatus) =>
  db()
    .select({
      id: employees.id,
      code: employees.code,
      fullName: employees.fullName,
      departmentId: employees.departmentId,
      managerId: employees.managerId,
      departmentName: departments.name,
    })
    .from(employees)
    .innerJoin(departments, eq(departments.id, employees.departmentId))
    .where(and(scope, eq(employees.status, status), q ? or(ilike(employees.fullName, `%${q}%`), ilike(employees.code, `%${q}%`)) : undefined))
    .orderBy(asc(employees.fullName))
    .limit(300);

// Sơ đồ tuyến báo cáo: chỉ trường cơ bản, không có CCCD, liên hệ cá nhân.
export const reportingLines = (scope: SQL | undefined) =>
  db()
    .select({
      id: employees.id,
      code: employees.code,
      fullName: employees.fullName,
      avatarFileId: employees.avatarFileId,
      status: employees.status,
      managerId: employees.managerId,
      departmentId: employees.departmentId,
      departmentName: departments.name,
      positionName: positions.name,
    })
    .from(employees)
    .innerJoin(departments, eq(departments.id, employees.departmentId))
    .innerJoin(positions, eq(positions.id, employees.positionId))
    .where(and(scope, ne(employees.status, 'RESIGNED')))
    .orderBy(asc(employees.fullName));

const codeWhere = (condition: SQL, exceptId?: number) =>
  first(db().select({ code: employees.code }).from(employees).where(and(condition, exceptId ? ne(employees.id, exceptId) : undefined)));
export const findByWorkEmail = (email: string, exceptId?: number) => codeWhere(eq(employees.workEmail, email.toLowerCase()), exceptId);
export const findByNationalId = (nid: string, exceptId?: number) => codeWhere(eq(employees.nationalId, nid), exceptId);

export interface ProfileInput {
  fullName: string;
  gender: string;
  birthDate: string;
  nationalId: string | null;
  phone: string;
  workEmail: string;
  personalEmail: string | null;
  address: string | null;
  joinDate: string;
  employeeType: EmployeeType;
  officialDate?: string | null;
  workType?: WorkType;
  workMode?: WorkMode;
  birthPlace?: string | null;
  hometown?: string | null;
  nationality?: string | null;
  ethnicity?: string | null;
  maritalStatus?: MaritalStatus | null;
  nationalIdDate?: string | null;
  nationalIdPlace?: string | null;
  permanentAddress?: string | null;
  emergencyName?: string | null;
  emergencyRelation?: string | null;
  emergencyPhone?: string | null;
  educationLevel?: EducationLevel | null;
  major?: string | null;
  school?: string | null;
}
export interface NewEmployeeInput extends ProfileInput {
  departmentId: number;
  positionId: number;
  managerId: number | null;
}

export async function insertEmployee(code: string, data: NewEmployeeInput) {
  const [row] = await db()
    .insert(employees)
    .values({ ...data, code, workEmail: data.workEmail.toLowerCase(), createdAt: nowStr() })
    .returning({ id: employees.id });
  return row.id;
}

// Cả người đã nghỉ, để đếm được biến động nhân sự trong một kỳ đã qua.
export const listStaffing = () =>
  db()
    .select({
      id: employees.id,
      code: employees.code,
      fullName: employees.fullName,
      departmentName: departments.name,
      employeeType: employees.employeeType,
      workType: employees.workType,
      officialDate: employees.officialDate,
      joinDate: employees.joinDate,
      resignDate: employees.resignDate,
      resignReason: employees.resignReason,
    })
    .from(employees)
    .innerJoin(departments, eq(departments.id, employees.departmentId));

// Báo cáo nhân sự: điều chuyển đã có hiệu lực trong kỳ, và các lần đổi phòng ban (chuyển đi, chuyển đến) lấy từ lịch sử.
export const appliedTransfersInRange = (from: string, to: string) =>
  db().select({ id: transfers.id }).from(transfers).where(and(eq(transfers.status, 'APPLIED'), between(transfers.effectiveDate, from, to)));
// Đổi phòng ban từ ngày `from` trở đi; lần sửa trực tiếp không có ngày hiệu lực thì lấy ngày ghi lịch sử.
export const departmentMovesSince = (from: string) =>
  db()
    .select({ employeeId: employeeHistory.employeeId, from: employeeHistory.oldValue, to: employeeHistory.newValue, date: sql<string>`coalesce(${employeeHistory.effectiveDate}::text, substr(${employeeHistory.at}::text, 1, 10))` })
    .from(employeeHistory)
    .where(and(eq(employeeHistory.field, 'Phòng ban'), sql`coalesce(${employeeHistory.effectiveDate}::text, substr(${employeeHistory.at}::text, 1, 10)) >= ${from}`));

export const employeeIdsWithRole = async (code: string) =>
  (
    await db()
      .select({ employeeId: users.employeeId })
      .from(users)
      .innerJoin(userRoles, eq(userRoles.userId, users.id))
      .innerJoin(roles, eq(roles.id, userRoles.roleId))
      .where(and(eq(roles.code, code), eq(users.status, 'ACTIVE')))
  ).flatMap((r) => (r.employeeId ? [r.employeeId] : []));

export const updateEmployee = (id: number, data: Partial<typeof employees.$inferInsert>) => db().update(employees).set(data).where(eq(employees.id, id));

export const directReports = (managerId: number) =>
  db().select({ id: employees.id }).from(employees).where(and(eq(employees.managerId, managerId), ne(employees.status, 'RESIGNED')));
export const teamIds = async (managerId: number) =>
  (await db().select({ id: employees.id }).from(employees).where(eq(employees.managerId, managerId))).map((e) => e.id);
export const idsInDepartments = async (departmentIds: number[]) =>
  (await db().select({ id: employees.id }).from(employees).where(inArray(employees.departmentId, departmentIds))).map((e) => e.id);
export const activeIdsInDepartments = async (departmentIds: number[]) =>
  (await db().select({ id: employees.id }).from(employees).where(and(inArray(employees.departmentId, departmentIds), ne(employees.status, 'RESIGNED')))).map((e) => e.id);

const LITE = {
  id: employees.id,
  code: employees.code,
  fullName: employees.fullName,
  departmentId: employees.departmentId,
  managerId: employees.managerId,
  status: employees.status,
  joinDate: employees.joinDate,
  resignDate: employees.resignDate,
  employeeType: employees.employeeType,
  workType: employees.workType,
  workMode: employees.workMode,
};

// Người đang tạm nghỉ hoặc đã nghỉ việc, không duyệt đơn được.
export const awayIds = async () => (await db().select({ id: employees.id }).from(employees).where(ne(employees.status, 'ACTIVE'))).map((e) => e.id);
export const findLite = (id: number) => first(db().select(LITE).from(employees).where(eq(employees.id, id)));
// Người chưa nghỉ việc kèm dữ kiện để kiểm tra hồ sơ đã đủ để vận hành chưa; mới vào làm xếp trước.
export const listForSetup = () =>
  db()
    .select({ id: employees.id, code: employees.code, fullName: employees.fullName, joinDate: employees.joinDate, managerId: employees.managerId, departmentName: departments.name, hasAccount: sql<boolean>`${users.id} is not null` })
    .from(employees)
    .innerJoin(departments, eq(departments.id, employees.departmentId))
    .leftJoin(users, eq(users.employeeId, employees.id))
    .where(ne(employees.status, 'RESIGNED'))
    .orderBy(desc(employees.joinDate), asc(employees.fullName));
export const listActive = () => db().select(LITE).from(employees).where(ne(employees.status, 'RESIGNED'));
export const listByIds = (ids: number[]) =>
  db()
    .select({ ...LITE, departmentName: departments.name })
    .from(employees)
    .innerJoin(departments, eq(departments.id, employees.departmentId))
    .where(inArray(employees.id, ids))
    .orderBy(asc(employees.fullName));
export const namesByIds = async (ids: number[]) =>
  new Map((await db().select({ id: employees.id, name: employees.fullName }).from(employees).where(inArray(employees.id, ids))).map((e) => [e.id, e.name]));

export interface HistoryEntry {
  employeeId: number;
  actorName: string;
  field: string;
  oldValue?: string | null;
  newValue?: string | null;
  effectiveDate?: string | null;
  note?: string | null;
}
export const insertHistory = (entry: HistoryEntry) => db().insert(employeeHistory).values({ ...entry, at: nowStr() });
export const listHistory = (employeeId: number) => db().select().from(employeeHistory).where(eq(employeeHistory.employeeId, employeeId)).orderBy(desc(employeeHistory.id));

export interface TransferInput {
  departmentId: number | null;
  positionId: number | null;
  managerId: number | null;
  changeManager: boolean;
  effectiveDate: string;
  reason: string;
}
export async function insertTransfer(employeeId: number, data: TransferInput, createdBy: string) {
  const [row] = await db().insert(transfers).values({ ...data, employeeId, createdBy, createdAt: nowStr() }).returning({ id: transfers.id });
  return row.id;
}
export const findTransfer = (id: number) => first(db().select().from(transfers).where(eq(transfers.id, id)));
export const setTransferStatus = (id: number, status: TransferStatus, error: string | null = null) => db().update(transfers).set({ status, error }).where(eq(transfers.id, id));
export const dueTransfers = (date: string) => db().select().from(transfers).where(and(eq(transfers.status, 'PENDING'), lte(transfers.effectiveDate, date)));
export const listTransfers = (employeeId: number) =>
  db()
    .select({ ...getTableColumns(transfers), departmentName: departments.name, positionName: positions.name, managerName: manager.fullName })
    .from(transfers)
    .leftJoin(departments, eq(departments.id, transfers.departmentId))
    .leftJoin(positions, eq(positions.id, transfers.positionId))
    .leftJoin(manager, eq(manager.id, transfers.managerId))
    .where(eq(transfers.employeeId, employeeId))
    .orderBy(desc(transfers.id));

export const dueResignations = (date: string) =>
  db().select().from(employees).where(and(ne(employees.status, 'RESIGNED'), isNotNull(employees.resignDate), lt(employees.resignDate, date)));
// Tạm nghỉ đã hẹn, tới ngày bắt đầu.
export const dueSuspensions = (date: string) => db().select().from(employees).where(and(eq(employees.status, 'ACTIVE'), lte(employees.leaveFrom, date)));
export const insertSuspension = (employeeId: number, fromDate: string, toDate: string) => db().insert(employeeSuspensions).values({ employeeId, fromDate, toDate });
// Mọi đợt tạm nghỉ của một người, gồm đợt đang nghỉ hoặc đã hẹn.
export async function suspensionsOf(employeeId: number) {
  const ended = await db().select({ from: employeeSuspensions.fromDate, to: employeeSuspensions.toDate }).from(employeeSuspensions).where(eq(employeeSuspensions.employeeId, employeeId));
  const current = await first(db().select({ from: employees.leaveFrom, to: employees.leaveTo }).from(employees).where(eq(employees.id, employeeId)));
  return current?.from && current.to ? [...ended, { from: current.from, to: current.to }] : ended;
}
// Người có thời gian làm việc từ ngày đó trở đi, kể cả người đã nghỉ việc sau ngày đó; dùng cho bảng công và báo cáo của kỳ đã qua.
export const employedSince = async (from: string, departmentIds?: number[]) =>
  (
    await db()
      .select({ id: employees.id })
      .from(employees)
      .where(and(or(ne(employees.status, 'RESIGNED'), gte(employees.resignDate, from)), departmentIds ? inArray(employees.departmentId, departmentIds) : undefined))
  ).map((e) => e.id);
export const endedSuspensions = (date: string) => db().select().from(employees).where(and(eq(employees.status, 'ON_LEAVE'), lt(employees.leaveTo, date)));

export async function headcount(scope: SQL | undefined) {
  return {
    byStatus: await db().select({ status: employees.status, n: count() }).from(employees).where(scope).groupBy(employees.status),
    byDepartment: await db()
      .select({ name: departments.name, n: count() })
      .from(employees)
      .innerJoin(departments, eq(departments.id, employees.departmentId))
      .where(and(scope, ne(employees.status, 'RESIGNED')))
      .groupBy(departments.id, departments.name)
      .orderBy(desc(sql`count(*)`)),
  };
}

// Người có thể phân công phỏng vấn (BR-REC-07): mọi nhân viên đang làm việc có tài khoản hoạt động (chủ dự án chốt 02/01/2027).
export const interviewerCandidates = () =>
  db()
    .select({ employeeId: employees.id, fullName: employees.fullName, departmentName: departments.name })
    .from(users)
    .innerJoin(employees, eq(employees.id, users.employeeId))
    .innerJoin(departments, eq(departments.id, employees.departmentId))
    .where(and(eq(users.status, 'ACTIVE'), eq(employees.status, 'ACTIVE')))
    .orderBy(asc(employees.fullName));

// HOME-04: người đang làm việc, đủ để tính sinh nhật và kỷ niệm; service chỉ trả ngày-tháng sinh.
export const celebrationRows = () =>
  db()
    .select({ id: employees.id, fullName: employees.fullName, departmentName: departments.name, avatarFileId: employees.avatarFileId, birthDate: employees.birthDate, joinDate: employees.joinDate })
    .from(employees)
    .innerJoin(departments, eq(departments.id, employees.departmentId))
    .where(eq(employees.status, 'ACTIVE'));
