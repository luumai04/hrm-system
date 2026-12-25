import { and, asc, between, eq, gte, inArray, isNull, lte } from 'drizzle-orm';
import { nowStr } from '../../../shared/clock.ts';
import { db, first } from '../../../shared/db.ts';
import { attShifts } from '../../att/models/schema.ts';
import { departments, type ActiveStatus } from '../../core/models/schema.ts';
import { leaveRequestDays, leaveRequests, leaveTypes, onsiteMembers, onsiteRequests, staffingRules } from './schema.ts';

const ACTIVE_REQUEST = ['PENDING', 'APPROVED'] as const;

// --- Ngưỡng nhân sự (LVO-05) ---------------------------------------------------

export const listRules = () =>
  db()
    .select({ rule: staffingRules, departmentName: departments.name, departmentCode: departments.code, shiftCode: attShifts.code, shiftName: attShifts.name })
    .from(staffingRules)
    .innerJoin(departments, eq(departments.id, staffingRules.departmentId))
    .leftJoin(attShifts, eq(attShifts.id, staffingRules.shiftId))
    .orderBy(asc(departments.name), asc(attShifts.startTime));

export const findRule = (id: number) => first(db().select().from(staffingRules).where(eq(staffingRules.id, id)));
export const activeRulesOf = (departmentIds: number[]) =>
  db().select().from(staffingRules).where(and(inArray(staffingRules.departmentId, departmentIds), eq(staffingRules.status, 'ACTIVE')));
export const findSameRule = (departmentId: number, shiftId: number | null) =>
  first(db().select({ id: staffingRules.id }).from(staffingRules).where(and(eq(staffingRules.departmentId, departmentId), shiftId ? eq(staffingRules.shiftId, shiftId) : isNull(staffingRules.shiftId))));

export interface RuleInput {
  departmentId: number;
  shiftId: number | null;
  minStaff: number;
  status: ActiveStatus;
}
export async function insertRule(data: RuleInput, updatedBy: string) {
  const [row] = await db().insert(staffingRules).values({ ...data, updatedBy, updatedAt: nowStr() }).returning();
  return row;
}
export const updateRule = (id: number, data: RuleInput, updatedBy: string) => db().update(staffingRules).set({ ...data, updatedBy, updatedAt: nowStr() }).where(eq(staffingRules.id, id));
export const deleteRule = (id: number) => db().delete(staffingRules).where(eq(staffingRules.id, id));

// --- Vắng mặt trong khoảng ngày (LVO-05, LVO-06) ------------------------------

// Ngày nghỉ của đơn đang chờ hoặc đã duyệt; loại "Tính là đi làm" vẫn vắng ở nơi làm việc.
export const leaveDaysInRange = (employeeIds: number[], from: string, to: string) =>
  db()
    .select({
      requestId: leaveRequests.id,
      employeeId: leaveRequests.employeeId,
      date: leaveRequestDays.date,
      session: leaveRequestDays.session,
      status: leaveRequests.status,
      typeName: leaveTypes.name,
      countsAsWork: leaveTypes.countsAsWork,
    })
    .from(leaveRequestDays)
    .innerJoin(leaveRequests, eq(leaveRequests.id, leaveRequestDays.requestId))
    .innerJoin(leaveTypes, eq(leaveTypes.id, leaveRequests.typeId))
    .where(and(inArray(leaveRequests.employeeId, employeeIds), between(leaveRequestDays.date, from, to), inArray(leaveRequests.status, [...ACTIVE_REQUEST])));

export const onsiteInRange = (employeeIds: number[], from: string, to: string) =>
  db()
    .select({ requestId: onsiteRequests.id, employeeId: onsiteMembers.employeeId, fromDate: onsiteRequests.fromDate, toDate: onsiteRequests.toDate, status: onsiteRequests.status })
    .from(onsiteMembers)
    .innerJoin(onsiteRequests, eq(onsiteRequests.id, onsiteMembers.requestId))
    .where(and(inArray(onsiteMembers.employeeId, employeeIds), inArray(onsiteRequests.status, [...ACTIVE_REQUEST]), lte(onsiteRequests.fromDate, to), gte(onsiteRequests.toDate, from)));
