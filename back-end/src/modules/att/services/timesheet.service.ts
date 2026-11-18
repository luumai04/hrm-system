import type { Actor } from '../../../shared/actor.ts';
import { buildWorkbook } from '../../../shared/adapters/spreadsheet.ts';
import { audit } from '../../../shared/audit.ts';
import { eachDay, round2, today } from '../../../shared/clock.ts';
import { fail } from '../../../shared/errors.ts';
import { setting } from '../../../shared/settings.ts';
import { assertInScope, departmentTree, scopeIds, type CoreApi } from '../../core/index.ts';
import type { CalendarService } from './calendar.service.ts';
import * as periodRepo from '../models/period.repo.ts';
import type { PeriodService } from './period.service.ts';
import { dayToneOf, dedupePunches, NEEDS_ATTENTION, PRESENT, requiredPunches, webPunchOn, type OtType } from '../models/policy.ts';
import type { AbsencePort } from '../ports.ts';
import * as punches from '../models/punch.repo.ts';
import * as requests from '../models/request.repo.ts';
import * as schedule from '../models/schedule.repo.ts';

interface Deps {
  core: CoreApi;
  absence: AbsencePort;
  calendar: CalendarService;
  periods: PeriodService;
}

export interface TimesheetFilter {
  from: string;
  to: string;
  departmentId?: number;
  q?: string;
}

const blankRow = () => ({
  standard: 0,
  worked: 0,
  holiday: 0,
  paidLeave: 0,
  unpaidLeave: 0,
  actual: 0,
  lateCount: 0,
  lateMinutes: 0,
  earlyCount: 0,
  earlyMinutes: 0,
  missing: 0,
  absent: 0,
  absentValue: 0,
  leaveByCode: {} as Record<string, number>,
  ot: { WORKDAY: 0, WEEKEND: 0, HOLIDAY: 0 } as Record<OtType, number>,
  needsReview: false,
});

type DayResult = Awaited<ReturnType<typeof punches.resultsInRange>>[number];

// F17.2: công và màu của một ô ngày, dùng chung cho lịch một người và bảng chấm công.
const dayOutcome = (date: string, day: DayResult[], edit?: { value: number }) => ({
  workValue: edit ? edit.value : round2(day.reduce((sum, r) => sum + r.result.workValue, 0)),
  edited: Boolean(edit),
  tone: date > today() ? 'none' : dayToneOf(day.filter((d) => d.result.final || d.result.status === 'HOLIDAY').map((d) => d.result.status)),
});

export type TimesheetService = ReturnType<typeof createTimesheetService>;

export function createTimesheetService({ core, absence, calendar, periods }: Deps) {
  // Báo cáo chấm công dùng chung công thức bảng công nhưng phạm vi theo quyền att.report.
  async function targetIds(actor: Actor, departmentId?: number, perm = 'att.timesheet') {
    const scope = await scopeIds(actor, perm);
    const ids = scope ?? (await core.activeEmployees()).map((e) => e.id);
    if (!departmentId) return ids;
    const inDepartment = await core.activeIdsInDepartments(await departmentTree(departmentId));
    return ids.filter((id) => inDepartment.includes(id));
  }

  async function visibleEmployees(actor: Actor, filter: TimesheetFilter, perm?: string) {
    const employees = await core.employeesByIds(await targetIds(actor, filter.departmentId, perm));
    return employees.filter((e) => !filter.q || `${e.code} ${e.fullName}`.toLowerCase().includes(filter.q.toLowerCase()));
  }

  // BR-ATT-17 và bảng cột F17.1. Số công chuẩn tính theo lịch hiệu lực cả kỳ, kể cả ngày chưa tới.
  async function list(actor: Actor, filter: TimesheetFilter, perm?: string) {
    const employees = await visibleEmployees(actor, filter, perm);
    const ids = employees.map((e) => e.id);
    const rows = new Map(employees.map((e) => [e.id, { employeeId: e.id, code: e.code, fullName: e.fullName, departmentName: e.departmentName, ...blankRow() }]));

    for (const entry of await schedule.effectiveInRange(ids, filter.from, filter.to)) {
      const row = rows.get(entry.employeeId);
      if (row) row.standard += entry.shift.workValue;
    }

    for (const { result: r } of await punches.resultsInRange(ids, filter.from, filter.to)) {
      const row = rows.get(r.employeeId);
      if (!row) continue;
      if (PRESENT.includes(r.status)) row.worked += r.workValue;
      if (r.status === 'HOLIDAY') row.holiday += r.normValue;
      if (r.status === 'LEAVE') row.paidLeave += r.normValue;
      if (r.status === 'UNPAID') row.unpaidLeave += r.normValue;
      if (r.lateMinutes) {
        row.lateCount += 1;
        row.lateMinutes += r.lateMinutes;
      }
      if (r.earlyMinutes) {
        row.earlyCount += 1;
        row.earlyMinutes += r.earlyMinutes;
      }
      if (r.final && (r.status === 'MISSING_IN' || r.status === 'MISSING_OUT')) row.missing += 1;
      if (r.final && r.status === 'ABSENT') {
        row.absent += 1;
        row.absentValue += r.normValue;
      }
      if (r.leaveCode) row.leaveByCode[r.leaveCode] = (row.leaveByCode[r.leaveCode] ?? 0) + r.normValue;
    }
    for (const a of await punches.otActualsInRange(ids, filter.from, filter.to)) {
      const row = rows.get(a.employeeId);
      if (row) row.ot[a.otType] += a.minutes;
    }
    const edits = await periodRepo.editsInRange(ids, filter.from, filter.to);
    for (const e of edits) {
      const row = rows.get(e.employeeId);
      if (!row) continue;
      if (e.field === 'WORK') row.worked += e.value - e.systemValue;
      else row.ot.WORKDAY += (e.value - e.systemValue) * 60;
      row.needsReview ||= e.needsReview;
    }
    return [...rows.values()].map((row) => ({
      ...row,
      standard: round2(row.standard),
      worked: round2(row.worked),
      holiday: round2(row.holiday),
      paidLeave: round2(row.paidLeave),
      unpaidLeave: round2(row.unpaidLeave),
      absentValue: round2(row.absentValue),
      leaveByCode: Object.fromEntries(Object.entries(row.leaveByCode).map(([code, value]) => [code, round2(value)])),
      actual: round2(row.worked + row.holiday + row.paidLeave),
      ot: { WORKDAY: round2(row.ot.WORKDAY / 60), WEEKEND: round2(row.ot.WEEKEND / 60), HOLIDAY: round2(row.ot.HOLIDAY / 60) },
    }));
  }

  // Bảng chấm công: dòng là nhân viên, cột là ngày (ý tưởng từ Tài liệu nghiệp vụ, ma trận chấm công). Phạm vi theo att.timesheet.
  async function matrix(actor: Actor, filter: TimesheetFilter) {
    const { from, to } = filter;
    const employees = await visibleEmployees(actor, filter);
    const ids = employees.map((e) => e.id);
    const dates = eachDay(from, to);
    const typeOf = await calendar.resolver(from, to);
    const keyOf = (employeeId: number, date: string) => `${employeeId}:${date}`;

    const results = Map.groupBy(await punches.resultsInRange(ids, from, to), (r) => keyOf(r.result.employeeId, r.result.date));
    const shifts = Map.groupBy(await schedule.effectiveInRange(ids, from, to), (e) => keyOf(e.employeeId, e.date));
    const edits = new Map((await periodRepo.editsInRange(ids, from, to)).filter((e) => e.field === 'WORK').map((e) => [keyOf(e.employeeId, e.date), e]));
    const raw = Map.groupBy(await punches.rawPunchesInRange(ids, from, to), (p) => p.employeeId);
    const kept = [...raw.values()].flatMap((rows) => dedupePunches(rows, setting('att.dedupe_minutes')));
    const logs = Map.groupBy(kept, (p) => keyOf(p.employeeId, p.at.slice(0, 10)));

    const cellOf = (employeeId: number, date: string) => {
      const key = keyOf(employeeId, date);
      const day = logs.get(key) ?? [];
      const dayResults = results.get(key) ?? [];
      return {
        first: day[0]?.at.slice(11, 16) ?? null,
        last: day.length > 1 ? day.at(-1)!.at.slice(11, 16) : null,
        shifts: (shifts.get(key) ?? []).map((e) => ({ code: e.shift.code, name: e.shift.name, startTime: e.shift.startTime, endTime: e.shift.endTime })).sort((a, b) => a.startTime.localeCompare(b.startTime)),
        leaveCode: dayResults.find((r) => r.result.leaveCode)?.result.leaveCode ?? null,
        ...dayOutcome(date, dayResults, edits.get(key)),
      };
    };

    return {
      days: dates.map((date) => ({ date, type: typeOf(date) })),
      rows: employees.map((e) => ({ employeeId: e.id, code: e.code, fullName: e.fullName, departmentName: e.departmentName, cells: Object.fromEntries(dates.map((date) => [date, cellOf(e.id, date)])) })),
    };
  }

  // F17.2: mỗi ô ngày của một nhân viên.
  async function calendarView(actor: Actor, employeeId: number, from: string, to: string) {
    await assertInScope(actor, 'att.timesheet', employeeId);
    const typeOf = await calendar.resolver(from, to);
    const results = await punches.resultsInRange([employeeId], from, to);
    const ot = await punches.otActualsInRange([employeeId], from, to);
    const edits = await periodRepo.editsInRange([employeeId], from, to);
    const planned = await schedule.entriesInRange([employeeId], from, to);
    return eachDay(from, to).map((date) => {
      const day = results.filter((r) => r.result.date === date).sort((a, b) => a.shift.startTime.localeCompare(b.shift.startTime));
      const edit = edits.find((e) => e.date === date && e.field === 'WORK');
      return {
        date,
        type: typeOf(date),
        future: date > today(),
        plannedShifts: planned.filter((p) => p.date === date && p.status === 'PUBLISHED').map((p) => p.shift.code),
        shifts: day.map(({ result: r, shift }) => ({ code: shift.code, checkIn: r.checkIn, checkOut: r.checkOut, status: r.status, final: r.final, onsite: r.onsite, adjusted: r.adjusted, leaveCode: r.leaveCode })),
        otHours: round2(ot.filter((o) => o.date === date).reduce((sum, o) => sum + o.minutes, 0) / 60),
        ...dayOutcome(date, day, edit),
      };
    });
  }

  // F12.2, F17.3: giải thích một ngày công.
  async function dayDetail(actor: Actor, employeeId: number, date: string) {
    await assertInScope(actor, 'att.result', employeeId);
    const results = await punches.resultsOfDay(employeeId, date);
    const raw = await punches.punchesOfDay(employeeId, date);
    return {
      date,
      type: await calendar.dayType(date),
      shifts: results.map(({ result, shift }) => ({ ...result, shiftCode: shift.code, shiftName: shift.name, startTime: shift.startTime, endTime: shift.endTime, checkInCount: shift.checkInCount, checkOutCount: shift.checkOutCount })),
      scheduled: await schedule.effectiveShifts(employeeId, date),
      punches: dedupePunches(raw, setting('att.dedupe_minutes')),
      requests: [...(await requests.relatedOfDay(employeeId, date)), ...(await absence.relatedRequests(employeeId, date))],
      adjustments: await requests.adjustmentsOfDay(employeeId, date),
      edits: await periodRepo.editsOfDay(employeeId, date),
    };
  }

  // F17.4, BR-ATT-18: không ghi đè kết quả gốc.
  async function editCell(actor: Actor, input: { employeeId: number; date: string; field: 'WORK' | 'OT'; value: number; reason: string }) {
    await periods.assertOpen(input.date);
    const results = await punches.resultsOfDay(input.employeeId, input.date);
    const ot = await punches.otActualsInRange([input.employeeId], input.date, input.date);
    const systemValue = input.field === 'WORK' ? round2(results.reduce((s, r) => s + r.result.workValue, 0)) : round2(ot.reduce((s, o) => s + o.minutes, 0) / 60);
    if (input.value < 0) fail('VALIDATION', 'Giá trị không hợp lệ.');
    await periodRepo.upsertEdit({ ...input, systemValue, actorName: actor.name });
    await audit(actor, 'Sửa ô bảng công', 'att.timesheet', input.employeeId, systemValue, input);
  }

  async function exportExcel(actor: Actor, filter: TimesheetFilter) {
    const rows = await list(actor, filter);
    const header = ['Mã NV', 'Họ tên', 'Phòng ban', 'Công chuẩn', 'Công làm việc', 'Công lễ', 'Nghỉ có lương', 'Nghỉ không lương', 'Công thực tế', 'Đi muộn (lần)', 'Đi muộn (phút)', 'Về sớm (lần)', 'Về sớm (phút)', 'Thiếu chấm công', 'Vắng mặt', 'OT ngày làm việc (giờ)', 'OT nghỉ tuần (giờ)', 'OT lễ (giờ)'];
    return buildWorkbook(
      'Bảng công',
      header,
      rows.map((r) => [r.code, r.fullName, r.departmentName, r.standard, r.worked, r.holiday, r.paidLeave, r.unpaidLeave, r.actual, r.lateCount, r.lateMinutes, r.earlyCount, r.earlyMinutes, r.missing, r.absent, r.ot.WORKDAY, r.ot.WEEKEND, r.ot.HOLIDAY]),
    );
  }

  // ATT mục 8.4: tình hình chấm công hôm nay.
  async function todaySummary(actor: Actor) {
    const scope = await scopeIds(actor, 'att.result');
    const results = (await punches.resultsInRange(scope, today(), today())).map((r) => r.result);
    const people = new Map<number, typeof results>();
    for (const r of results) people.set(r.employeeId, [...(people.get(r.employeeId) ?? []), r]);
    const groups = [...people.values()];
    return {
      scheduled: groups.length,
      present: groups.filter((g) => g.some((r) => r.checkIn)).length,
      late: groups.filter((g) => g.some((r) => r.lateMinutes)).length,
      notIn: groups.filter((g) => g.every((r) => !r.checkIn && NEEDS_ATTENTION.includes(r.status))).length,
      leave: groups.filter((g) => g.some((r) => r.status === 'LEAVE' || r.status === 'UNPAID')).length,
      onsite: groups.filter((g) => g.some((r) => r.onsite)).length,
    };
  }

  async function myToday(actor: Actor) {
    const employeeId = actor.employeeId!;
    const shifts = await schedule.effectiveShifts(employeeId, today());
    const holiday = (await calendar.dayType(today())) === 'HOLIDAY';
    return {
      date: today(),
      shifts,
      punches: dedupePunches(await punches.punchesOfDay(employeeId, today()), setting('att.dedupe_minutes')),
      required: requiredPunches(shifts, holiday, await absence.absencesOn(employeeId, today())),
      onsite: await absence.hasOnsite(employeeId, today()),
      webPunch: webPunchOn(setting('core.attendance_mode')),
      camera: setting<boolean>('att.punch_camera'),
    };
  }

  return { list, matrix, calendarView, dayDetail, editCell, exportExcel, todaySummary, myToday };
}
