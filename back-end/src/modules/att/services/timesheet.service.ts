import { t } from '../../../shared/i18n/index.ts';
import type { Actor } from '../../../shared/actor.ts';
import { buildWorkbook } from '../../../shared/adapters/spreadsheet.ts';
import { audit } from '../../../shared/audit.ts';
import { eachDay, round2, today } from '../../../shared/clock.ts';
import { fail, forbidden } from '../../../shared/errors.ts';
import { setting } from '../../../shared/settings.ts';
import { assertInScope, departmentTree, scopeIds, type CoreApi } from '../../core/index.ts';
import type { CalendarService } from './calendar.service.ts';
import * as periodRepo from '../models/period.repo.ts';
import type { OnlineService } from './online.service.ts';
import type { PeriodService } from './period.service.ts';
import type { WorkType } from '../../core/models/schema.ts';
import { dayToneOf, dedupePunches, liveLateMinutes, NEEDS_ATTENTION, otTypeOf, PRESENT, requiredPunches, shiftCount, webPunchOn, paidShift, type OtType } from '../models/policy.ts';
import type { AbsencePort } from '../ports.ts';
import * as punches from '../models/punch.repo.ts';
import * as lateEarly from '../models/late-early.repo.ts';
import * as requests from '../models/request.repo.ts';
import * as schedule from '../models/schedule.repo.ts';

interface Deps {
  core: CoreApi;
  absence: AbsencePort;
  calendar: CalendarService;
  periods: PeriodService;
  online: OnlineService;
}

export interface TimesheetFilter {
  from: string;
  to: string;
  departmentId?: number;
  q?: string;
  workType?: WorkType;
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
  // Bán thời gian tính theo ca: ca chuẩn theo lịch, ca thực tế gồm ca đi làm, ca ngày lễ và ca nghỉ có lương (chốt 30/12/2026).
  standardShifts: 0,
  workedShifts: 0,
  leaveByCode: {} as Record<string, number>,
  ot: { WORKDAY: 0, WEEKEND: 0, HOLIDAY: 0 } as Record<OtType, number>,
  needsReview: false,
});

type DayResult = Awaited<ReturnType<typeof punches.resultsInRange>>[number];

// F17.2: công và màu của một ô ngày, dùng chung cho lịch một người và bảng chấm công. Bán thời gian thì ô là số ca.
const dayOutcome = (date: string, day: DayResult[], edit: { value: number } | undefined, partTime: boolean, scheduled: boolean) => ({
  workValue: edit ? edit.value : partTime ? shiftCount(day.map((r) => r.result)) : round2(day.reduce((sum, r) => sum + r.result.workValue, 0)),
  unit: partTime ? ('SHIFT' as const) : ('WORK' as const),
  edited: Boolean(edit),
  tone: date > today() ? 'none' : dayToneOf(day.filter((d) => d.result.final || d.result.status === 'HOLIDAY').map((d) => d.result.status), scheduled),
});

export type TimesheetService = ReturnType<typeof createTimesheetService>;

export function createTimesheetService({ core, absence, calendar, periods, online: onlineRule }: Deps) {
  // Báo cáo chấm công dùng chung công thức bảng công nhưng phạm vi theo quyền att.report.
  // Người đã nghỉ việc vẫn có trong kỳ họ còn làm, để tính công tháng cuối (chủ dự án chốt 30/12/2026).
  async function targetIds(actor: Actor, from: string, departmentId?: number, perm = 'att.timesheet') {
    const scope = await scopeIds(actor, perm);
    const employed = await core.employedSince(from, departmentId ? await departmentTree(departmentId) : undefined);
    return scope ? employed.filter((id) => scope.includes(id)) : employed;
  }

  async function visibleEmployees(actor: Actor, filter: TimesheetFilter, perm?: string) {
    const employees = await core.employeesByIds(await targetIds(actor, filter.from, filter.departmentId, perm));
    return employees.filter((e) => (!filter.q || `${e.code} ${e.fullName}`.toLowerCase().includes(filter.q.toLowerCase())) && (!filter.workType || e.workType === filter.workType));
  }

  // BR-ATT-17 và bảng cột F17.1. Số công chuẩn tính theo lịch hiệu lực cả kỳ, kể cả ngày chưa tới.
  async function list(actor: Actor, filter: TimesheetFilter, perm?: string) {
    const employees = await visibleEmployees(actor, filter, perm);
    const ids = employees.map((e) => e.id);
    const rows = new Map(employees.map((e) => [e.id, { employeeId: e.id, code: e.code, fullName: e.fullName, departmentName: e.departmentName, workType: e.workType, ...blankRow() }]));

    for (const entry of await schedule.effectiveInRange(ids, filter.from, filter.to)) {
      const row = rows.get(entry.employeeId);
      if (!row) continue;
      row.standard += entry.shift.workValue;
      row.standardShifts += 1;
    }

    // Số hệ thống hiện tại của từng ngày, để ngày HR đã sửa tay lấy đúng số HR nhập dù số hệ thống đổi sau đó.
    const system = new Map<string, { work: number; shifts: number; otMinutes: number; otType?: OtType }>();
    const systemOf = (employeeId: number, date: string) => {
      const key = `${employeeId}:${date}`;
      return system.get(key) ?? system.set(key, { work: 0, shifts: 0, otMinutes: 0 }).get(key)!;
    };
    for (const { result: r } of await punches.resultsInRange(ids, filter.from, filter.to)) {
      const row = rows.get(r.employeeId);
      if (!row) continue;
      const day = systemOf(r.employeeId, r.date);
      day.work += r.workValue;
      if (paidShift(r)) day.shifts += 1;
      if (PRESENT.includes(r.status)) row.worked += r.workValue;
      if (paidShift(r)) row.workedShifts += 1;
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
      if (r.leaveCode && !NEEDS_ATTENTION.includes(r.status)) row.leaveByCode[r.leaveCode] = (row.leaveByCode[r.leaveCode] ?? 0) + r.normValue;
    }
    for (const a of await punches.otActualsInRange(ids, filter.from, filter.to)) {
      const row = rows.get(a.employeeId);
      if (!row) continue;
      row.ot[a.otType] += a.minutes;
      const day = systemOf(a.employeeId, a.date);
      day.otMinutes += a.minutes;
      day.otType = a.otType;
    }
    const typeOf = await calendar.resolver(filter.from, filter.to);
    for (const e of await periodRepo.editsInRange(ids, filter.from, filter.to)) {
      const row = rows.get(e.employeeId);
      if (!row) continue;
      const day = systemOf(e.employeeId, e.date);
      if (e.field === 'OT') row.ot[day.otType ?? otTypeOf(typeOf(e.date))] += e.value * 60 - day.otMinutes;
      else if (row.workType === 'PART_TIME') row.workedShifts += e.value - day.shifts;
      else row.worked += e.value - day.work;
      row.needsReview ||= e.needsReview;
    }
    // Công chỉ tính cho toàn thời gian, ca chỉ tính cho bán thời gian, để dòng tổng cộng riêng hai đơn vị.
    const NO_WORK = { standard: 0, worked: 0, holiday: 0, paidLeave: 0, unpaidLeave: 0, absentValue: 0, leaveByCode: {} as Record<string, number> };
    return [...rows.values()].map((row) => (row.workType === 'PART_TIME' ? { ...row, ...NO_WORK } : { ...row, standardShifts: 0, workedShifts: 0 })).map((row) => ({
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
    const partTime = new Set(employees.filter((e) => e.workType === 'PART_TIME').map((e) => e.id));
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
        ...dayOutcome(date, dayResults, edits.get(key), partTime.has(employeeId), shifts.has(key)),
      };
    };

    return {
      days: dates.map((date) => ({ date, type: typeOf(date) })),
      rows: employees.map((e) => ({ employeeId: e.id, code: e.code, fullName: e.fullName, departmentName: e.departmentName, workType: e.workType, cells: Object.fromEntries(dates.map((date) => [date, cellOf(e.id, date)])) })),
    };
  }

  // F17.2: mỗi ô ngày của một nhân viên.
  async function calendarView(actor: Actor, employeeId: number, from: string, to: string) {
    await assertInScope(actor, 'att.timesheet', employeeId);
    const partTime = (await core.employee(employeeId))?.workType === 'PART_TIME';
    const typeOf = await calendar.resolver(from, to);
    const results = await punches.resultsInRange([employeeId], from, to);
    const ot = await punches.otActualsInRange([employeeId], from, to);
    const edits = await periodRepo.editsInRange([employeeId], from, to);
    const planned = await schedule.effectiveInRange([employeeId], from, to);
    return eachDay(from, to).map((date) => {
      const day = results.filter((r) => r.result.date === date).sort((a, b) => a.shift.startTime.localeCompare(b.shift.startTime));
      const shiftsOfDay = planned.filter((p) => p.date === date).map((p) => p.shift);
      const edit = edits.find((e) => e.date === date && e.field === 'WORK');
      const otEdit = edits.find((e) => e.date === date && e.field === 'OT');
      return {
        date,
        type: typeOf(date),
        future: date > today(),
        plannedShifts: shiftsOfDay.map((s) => s.code),
        plannedTime: shiftsOfDay.length ? { start: shiftsOfDay.map((s) => s.startTime).sort()[0], end: shiftsOfDay.map((s) => s.endTime).sort().at(-1)! } : null,
        shifts: day.map(({ result: r, shift }) => ({ code: shift.code, checkIn: r.checkIn, checkOut: r.checkOut, status: r.status, final: r.final, onsite: r.onsite, adjusted: r.adjusted, leaveCode: r.leaveCode })),
        otHours: otEdit?.value ?? round2(ot.filter((o) => o.date === date).reduce((sum, o) => sum + o.minutes, 0) / 60),
        ...dayOutcome(date, day, edit, partTime, shiftsOfDay.length > 0),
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
      requests: [...(await requests.relatedOfDay(employeeId, date)), ...(await lateEarly.relatedOfDay(employeeId, date)), ...(await absence.relatedRequests(employeeId, date))],
      adjustments: await requests.adjustmentsOfDay(employeeId, date),
      edits: await periodRepo.editsOfDay(employeeId, date),
    };
  }

  // F17.4, BR-ATT-18: không ghi đè kết quả gốc.
  async function editCell(actor: Actor, input: { employeeId: number; date: string; field: 'WORK' | 'OT'; value: number; reason: string }) {
    if (actor.employeeId === input.employeeId) forbidden('Không ai được tự sửa bảng công của chính mình.');
    await periods.assertOpen(input.date);
    const results = await punches.resultsOfDay(input.employeeId, input.date);
    const ot = await punches.otActualsInRange([input.employeeId], input.date, input.date);
    const partTime = (await core.employee(input.employeeId))?.workType === 'PART_TIME';
    const work = partTime ? shiftCount(results.map((r) => r.result)) : round2(results.reduce((s, r) => s + r.result.workValue, 0));
    const systemValue = input.field === 'WORK' ? work : round2(ot.reduce((s, o) => s + o.minutes, 0) / 60);
    if (input.value < 0) fail('VALIDATION', 'Giá trị không hợp lệ.');
    await periodRepo.upsertEdit({ ...input, systemValue, actorName: actor.name });
    await audit(actor, 'Sửa ô bảng công', 'att.timesheet', input.employeeId, systemValue, input);
  }

  async function exportExcel(actor: Actor, filter: TimesheetFilter) {
    const rows = await list(actor, filter);
    const header = [t('Mã NV'), t('Họ tên'), t('Phòng ban'), t('Loại hình'), t('Ca chuẩn'), t('Ca thực tế'), t('Công chuẩn'), t('Công làm việc'), t('Công lễ'), t('Nghỉ có lương'), t('Nghỉ không lương'), t('Công thực tế'), t('Đi muộn (lần)'), t('Đi muộn (phút)'), t('Về sớm (lần)'), t('Về sớm (phút)'), t('Thiếu chấm công'), t('Vắng mặt'), t('Làm thêm ngày làm việc (giờ)'), t('Làm thêm ngày nghỉ hằng tuần (giờ)'), t('Làm thêm ngày lễ (giờ)')];
    return buildWorkbook(
      t('Bảng công'),
      header,
      rows.map((r) => [r.code, r.fullName, r.departmentName, r.workType === 'PART_TIME' ? t('Bán thời gian') : t('Toàn thời gian'), r.standardShifts, r.workedShifts, r.standard, r.worked, r.holiday, r.paidLeave, r.unpaidLeave, r.actual, r.lateCount, r.lateMinutes, r.earlyCount, r.earlyMinutes, r.missing, r.absent, r.ot.WORKDAY, r.ot.WEEKEND, r.ot.HOLIDAY]),
    );
  }

  // ATT mục 8.4: tình hình chấm công hôm nay.
  async function todaySummary(actor: Actor) {
    const scope = await scopeIds(actor, 'att.result');
    const results = (await punches.resultsInRange(scope, today(), today())).map(({ result, shift }) => ({ ...result, lateMinutes: liveLateMinutes(result, shift) }));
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
    const online = await onlineRule.onlineToday(employeeId);
    return {
      date: today(),
      online,
      shifts,
      punches: dedupePunches(await punches.punchesOfDay(employeeId, today()), setting('att.dedupe_minutes')),
      required: requiredPunches(shifts, holiday, await absence.absencesOn(employeeId, today())),
      onsite: await absence.hasOnsite(employeeId, today()),
      // Chấm được ở chế độ thường (không phải Onsite): công ty chấm trên hệ thống, hoặc người này chấm Online.
      webPunch: online || webPunchOn(setting('core.attendance_mode')),
      camera: setting<boolean>('att.punch_camera'),
    };
  }

  return { list, matrix, calendarView, dayDetail, editCell, exportExcel, todaySummary, myToday };
}
