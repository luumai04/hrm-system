import { t } from '../../../shared/i18n/index.ts';
import type { Actor } from '../../../shared/actor.ts';
import { audit } from '../../../shared/audit.ts';
import { dm, eachDay } from '../../../shared/clock.ts';
import { fail, forbidden, notFound } from '../../../shared/errors.ts';
import type { AttApi } from '../../att/index.ts';
import { departmentTree, inScope, scopeIds, type ApprovalType, type CoreApi } from '../../core/index.ts';
import * as leaveRepo from '../models/leave.repo.ts';
import * as onsiteRepo from '../models/onsite.repo.ts';
import { absenceLabel, coverage, missesShift, shiftWindows, type Absence } from '../models/policy.ts';
import * as repo from '../models/staffing.repo.ts';

export type StaffingService = ReturnType<typeof createStaffingService>;
type ReviewType = Extract<ApprovalType, 'leave' | 'onsite' | 'shift-change'>;

const FN: Record<ReviewType, string> = { leave: 'lvo.leave', onsite: 'lvo.onsite', 'shift-change': 'att.shift_change' };
const MAX_CALENDAR_DAYS = 62;

// LVO-05 cảnh báo thiếu người khi duyệt và LVO-06 lịch vắng mặt của team: cùng dựa trên danh sách vắng mặt
// của đơn nghỉ, Onsite đang chờ hoặc đã duyệt (thêm đổi ca đang chờ khi tính người còn làm).
export function createStaffingService({ core, att }: { core: CoreApi; att: AttApi }) {
  // --- Ngưỡng nhân sự ---------------------------------------------------------

  async function assertRule(input: repo.RuleInput, exceptId?: number) {
    if (!(await core.isActiveDepartment(input.departmentId))) fail('VALIDATION', 'Phòng ban đã chọn không còn hoạt động.');
    if (input.shiftId && !(await att.findShift(input.shiftId))) notFound('Ca');
    const same = await repo.findSameRule(input.departmentId, input.shiftId);
    if (same && same.id !== exceptId) fail('VALIDATION', 'Phòng ban này đã có ngưỡng cho ca đó, hãy sửa ngưỡng đang có.');
  }

  async function createRule(actor: Actor, input: repo.RuleInput) {
    await assertRule(input);
    const row = await repo.insertRule(input, actor.name);
    await audit(actor, 'Thêm ngưỡng nhân sự', 'lvo.staffing', row.id, null, input);
    return row;
  }

  async function updateRule(actor: Actor, id: number, input: repo.RuleInput) {
    const before = (await repo.findRule(id)) ?? notFound('Ngưỡng nhân sự');
    await assertRule(input, id);
    await repo.updateRule(id, input, actor.name);
    await audit(actor, 'Sửa ngưỡng nhân sự', 'lvo.staffing', id, before, input);
    return repo.findRule(id);
  }

  // Ngưỡng chỉ dùng để cảnh báo, không có lịch sử nào trỏ tới nên xóa thẳng.
  async function removeRule(actor: Actor, id: number) {
    const before = (await repo.findRule(id)) ?? notFound('Ngưỡng nhân sự');
    await repo.deleteRule(id);
    await audit(actor, 'Xóa ngưỡng nhân sự', 'lvo.staffing', id, before, null);
  }

  // --- Vắng mặt ---------------------------------------------------------------

  async function absencesIn(employeeIds: number[], from: string, to: string, withShiftChanges: boolean): Promise<Absence[]> {
    if (!employeeIds.length) return [];
    const leave = (await repo.leaveDaysInRange(employeeIds, from, to)).map((d) => {
      const kind = d.countsAsWork ? ('AWAY' as const) : ('LEAVE' as const);
      return { employeeId: d.employeeId, date: d.date, kind, session: d.session, status: d.status, ref: `leave:${d.requestId}`, label: absenceLabel(kind, d.session, d.typeName) };
    });
    const onsite = (await repo.onsiteInRange(employeeIds, from, to)).flatMap((o) =>
      eachDay(o.fromDate < from ? from : o.fromDate, o.toDate > to ? to : o.toDate).map((date) => ({
        employeeId: o.employeeId,
        date,
        kind: 'ONSITE' as const,
        session: 'ALL' as const,
        status: o.status,
        ref: `onsite:${o.requestId}`,
        label: absenceLabel('ONSITE', 'ALL'),
      })),
    );
    const changes = withShiftChanges
      ? (await att.pendingShiftChangeDays(employeeIds, from, to)).map((d) => ({
          employeeId: d.employeeId,
          date: d.date,
          kind: 'SHIFT_CHANGE' as const,
          session: 'ALL' as const,
          status: d.status,
          ref: `shift-change:${d.requestId}`,
          label: absenceLabel('SHIFT_CHANGE', 'ALL'),
        }))
      : [];
    return [...leave, ...onsite, ...changes];
  }

  // Người bị ảnh hưởng và các ngày của một đơn.
  async function load(type: ReviewType, id: number) {
    if (type === 'leave') {
      const r = (await leaveRepo.findRequest(id)) ?? notFound('Đơn nghỉ');
      return { requesterId: r.employeeId, status: r.status, employeeIds: [r.employeeId], dates: (await leaveRepo.requestDays(id)).map((d) => d.date) };
    }
    if (type === 'onsite') {
      const r = (await onsiteRepo.findOnsite(id)) ?? notFound('Đơn công tác');
      return { requesterId: r.employeeId, status: r.status, employeeIds: await onsiteRepo.memberIds(id), dates: eachDay(r.fromDate, r.toDate) };
    }
    const r = (await att.shiftChange(id)) ?? notFound('Yêu cầu đổi ca');
    return { requesterId: r.employeeId, status: r.status, employeeIds: [r.employeeId], dates: r.dates };
  }

  // Theo từng phòng ban có người vắng vì đơn này: số người còn làm từng ca và các đơn trùng ngày của phòng.
  async function compute(type: ReviewType, id: number) {
    const request = await load(type, id);
    const ref = `${type}:${id}`;
    const affected = await core.employeesByIds(request.employeeIds);
    const dates = [...new Set(request.dates)].sort();
    const departments = [];
    for (const departmentId of [...new Set(affected.map((e) => e.departmentId))]) {
      if (!dates.length) break;
      const staff = (await core.employeesByIds(await core.activeIdsInDepartments([departmentId]))).filter((e) => e.status === 'ACTIVE');
      const ids = staff.map((e) => e.id);
      const names = new Map(staff.map((e) => [e.id, e.fullName]));
      const from = dates[0];
      const to = dates.at(-1)!;
      const absences = (await absencesIn(ids, from, to, true)).filter((a) => dates.includes(a.date));
      const rules = await repo.activeRulesOf([departmentId]);
      const days = coverage(dates, await att.effectiveInRange(ids, from, to), absences, rules).map((day) => ({
        ...day,
        shifts: day.shifts.map(({ absentIds, ...shift }) => ({ ...shift, absentNames: absentIds.map((i) => names.get(i) ?? '') })),
      }));
      const others = Map.groupBy(absences.filter((a) => a.ref !== ref), (a) => `${a.ref}:${a.employeeId}`);
      departments.push({
        departmentId,
        departmentName: affected.find((e) => e.departmentId === departmentId)!.departmentName,
        days,
        overlaps: [...others.values()].map((items) => ({ employeeName: names.get(items[0].employeeId) ?? '', label: items[0].label, status: items[0].status, dates: [...new Set(items.map((i) => i.date))].sort() })),
      });
    }
    return { request, departments, warn: departments.some((d) => d.days.some((day) => day.shifts.some((s) => s.warn))) };
  }

  // Người xem đơn hoặc người duyệt ở cấp hiện tại.
  async function impact(actor: Actor, type: ReviewType, id: number) {
    const { request, ...result } = await compute(type, id);
    const approver = await core.isCurrentApprover(actor, type, { id, employeeId: request.requesterId, status: request.status });
    if (!approver && !(await inScope(actor, FN[type], request.requesterId))) forbidden();
    return result;
  }

  // Một dòng cảnh báo cho hộp việc cần duyệt; người gọi đã lọc đúng người duyệt.
  async function warning(type: ReviewType, id: number) {
    const { departments } = await compute(type, id);
    for (const department of departments) {
      for (const day of department.days) {
        const shift = day.shifts.find((s) => s.warn);
        if (shift) return t('Thiếu người: {date} ca {code} còn {remaining}/{min} người', { date: dm(day.date), code: shift.code, remaining: shift.remaining, min: shift.min });
      }
    }
    return null;
  }

  // LVO-06: Employee thấy phòng ban mình, Manager thêm team, HR và Ban giám đốc cả công ty (lọc được theo phòng ban).
  async function calendar(actor: Actor, filter: { from: string; to: string; departmentId?: number }) {
    if (eachDay(filter.from, filter.to).length > MAX_CALENDAR_DAYS) fail('VALIDATION', t('Xem tối đa {MAX_CALENDAR_DAYS} ngày.', { MAX_CALENDAR_DAYS }));
    const scope = await scopeIds(actor, 'lvo.leave');
    const own = actor.departmentId ? await core.activeIdsInDepartments([actor.departmentId]) : [];
    let ids = scope === null ? (await core.activeEmployees()).map((e) => e.id) : [...new Set([...scope, ...own])];
    if (filter.departmentId) {
      const inDepartment = new Set(await core.activeIdsInDepartments(await departmentTree(filter.departmentId)));
      ids = ids.filter((id) => inDepartment.has(id));
    }
    const people = (await core.employeesByIds(ids)).filter((e) => e.status !== 'RESIGNED');
    const absences = await absencesIn(
      people.map((e) => e.id),
      filter.from,
      filter.to,
      false,
    );
    return {
      employees: people.map((e) => ({ id: e.id, fullName: e.fullName, departmentName: e.departmentName })),
      items: absences.map(({ employeeId, date, kind, session, status, label }) => ({ employeeId, date, kind, session, status, label })),
    };
  }

  // REC-04 (cài đặt AvailabilityPort của REC): ca đã xuất bản trừ giờ nghỉ giữa ca, bỏ ca trùng đơn nghỉ hoặc Onsite (cả đơn đang chờ).
  async function workingWindows(employeeIds: number[], from: string, to: string) {
    if (!employeeIds.length) return [];
    const absences = await absencesIn(employeeIds, from, to, false);
    return (await att.effectiveInRange(employeeIds, from, to))
      .filter((s) => !absences.some((a) => a.employeeId === s.employeeId && a.date === s.date && missesShift(a, s.shift.startTime)))
      .flatMap((s) => shiftWindows(s.shift).map((w) => ({ employeeId: s.employeeId, date: s.date, ...w })));
  }

  return { listRules: repo.listRules, createRule, updateRule, removeRule, impact, warning, calendar, workingWindows };
}
