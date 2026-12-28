import { t } from '../../../shared/i18n/index.ts';
import type { Actor } from '../../../shared/actor.ts';
import { buildWorkbook } from '../../../shared/adapters/spreadsheet.ts';
import { addDays, round2, today } from '../../../shared/clock.ts';
import { fail } from '../../../shared/errors.ts';
import { setting } from '../../../shared/settings.ts';
import { otLevel, type OtLevel } from '../models/policy.ts';
import type { AbsencePort } from '../ports.ts';
import { otLimitsFor } from './ot-limits.ts';
import * as punches from '../models/punch.repo.ts';
import * as requests from '../models/request.repo.ts';
import type { PeriodService } from './period.service.ts';
import type { TimesheetFilter, TimesheetService } from './timesheet.service.ts';

export type PeriodReportService = ReturnType<typeof createPeriodReportService>;

const hours = (minutes: number | undefined) => round2((minutes ?? 0) / 60);
const MAX_PERIODS = 12;

const sumMinutes = (list: { employeeId: number; minutes: number }[]) => {
  const total = new Map<number, number>();
  for (const a of list) total.set(a.employeeId, (total.get(a.employeeId) ?? 0) + a.minutes);
  return total;
};

// Báo cáo Chấm công và OT theo kỳ: mỗi người một dòng, dùng để đối chiếu trước khi chốt kỳ. Phạm vi theo quyền att.report.
export function createPeriodReportService({ timesheet, absence, periods }: { timesheet: TimesheetService; absence: AbsencePort; periods: PeriodService }) {
  // Các kỳ công nằm trong khoảng đã chọn; kỳ đang chạy cắt đến hết hôm qua, kỳ chưa bắt đầu thì bỏ.
  function periodsIn(from: string, to: string) {
    const list: { start: string; from: string; to: string }[] = [];
    for (let date = from; date <= to; ) {
      const range = periods.rangeOf(date);
      const stop = [range.end, to, addDays(today(), -1)].reduce((a, b) => (a < b ? a : b));
      if (stop >= date) list.push({ start: range.start, from: date, to: stop });
      date = addDays(range.end, 1);
    }
    if (list.length > MAX_PERIODS) fail('VALIDATION', t('Chọn tối đa {MAX_PERIODS} kỳ công.', { MAX_PERIODS }));
    return list;
  }

  // Dữ liệu chi tiết cho pivot và biểu đồ: một người trong một kỳ công, cùng công thức với bảng công.
  async function facts(actor: Actor, filter: TimesheetFilter) {
    const rows = [];
    for (const period of periodsIn(filter.from, filter.to)) {
      const sheet = await timesheet.list(actor, { ...filter, from: period.from, to: period.to }, 'att.report');
      const approved = sumMinutes(await requests.approvedOtMinutes(sheet.map((r) => r.employeeId), period.from, period.to));
      rows.push(
        ...sheet.map((r) => ({
          period: period.start,
          department: r.departmentName,
          employee: `${r.fullName} (${r.code})`,
          workType: r.workType,
          standard: r.standard,
          actual: r.actual,
          standardShifts: r.standardShifts,
          workedShifts: r.workedShifts,
          lateCount: r.lateCount,
          earlyCount: r.earlyCount,
          missing: r.missing,
          absentValue: r.absentValue,
          leaveByCode: r.leaveByCode,
          otApproved: hours(approved.get(r.employeeId)),
          otActual: round2(r.ot.WORKDAY + r.ot.WEEKEND + r.ot.HOLIDAY),
        })),
      );
    }
    return rows;
  }

  async function report(actor: Actor, requested: TimesheetFilter) {
    // Kỳ đang chạy thì công định mức và công thực tế chỉ tính đến hết hôm qua (hôm nay chưa chốt), để hai số so được với nhau.
    const through = requested.to >= today() ? addDays(today(), -1) : requested.to;
    const filter = { ...requested, to: through < requested.from ? requested.from : through };
    const rows = await timesheet.list(actor, filter, 'att.report');
    const ids = rows.map((r) => r.employeeId);
    // OT lũy kế tính tới cuối kỳ (hoặc hôm nay nếu kỳ chưa kết thúc): tháng của ngày cuối kỳ và cả năm.
    const end = filter.to < today() ? filter.to : today();
    const monthStart = `${end.slice(0, 8)}01`;
    const yearStart = `${end.slice(0, 4)}-01-01`;
    const sum = sumMinutes;
    const approved = sum(await requests.approvedOtMinutes(ids, filter.from, filter.to));
    const monthOt = sum(await punches.otActualsInRange(ids, monthStart, end));
    const yearOt = sum(await punches.otActualsInRange(ids, yearStart, end));
    // Ngưỡng cảnh báo dùng chung với cảnh báo quá tải ở trang Tổng quan (SHR-04).
    // Bán thời gian có giới hạn OT tháng, năm riêng.
    const percent = setting<number>('alerts.ot_percent');
    const limits = { ...otLimitsFor('FULL_TIME'), percent };
    const partLimits = { ...otLimitsFor('PART_TIME'), percent };

    const people = rows.map((r) => {
      const monthHours = hours(monthOt.get(r.employeeId));
      const yearHours = hours(yearOt.get(r.employeeId));
      return {
        employeeId: r.employeeId,
        code: r.code,
        fullName: r.fullName,
        departmentName: r.departmentName,
        workType: r.workType,
        standard: r.standard,
        actual: r.actual,
        standardShifts: r.standardShifts,
        workedShifts: r.workedShifts,
        lateCount: r.lateCount,
        earlyCount: r.earlyCount,
        missing: r.missing,
        absentValue: r.absentValue,
        leaveByCode: r.leaveByCode,
        otApproved: hours(approved.get(r.employeeId)),
        otActual: round2(r.ot.WORKDAY + r.ot.WEEKEND + r.ot.HOLIDAY),
        monthHours,
        yearHours,
        limitMonth: (r.workType === 'PART_TIME' ? partLimits : limits).month,
        limitYear: (r.workType === 'PART_TIME' ? partLimits : limits).year,
        level: otLevel({ monthHours, yearHours }, r.workType === 'PART_TIME' ? partLimits : limits),
      };
    });

    const codes = new Set(people.flatMap((p) => Object.keys(p.leaveByCode)));
    const leaveTypes = (await absence.typeNames()).filter((item) => codes.has(item.code));
    type Person = (typeof people)[number];
    const add = (list: Person[], pick: (p: Person) => number) => round2(list.reduce((total, p) => total + pick(p), 0));
    const sumRow = (list: Person[]) => ({
      people: list.length,
      standard: add(list, (p) => p.standard),
      actual: add(list, (p) => p.actual),
      standardShifts: add(list, (p) => p.standardShifts),
      workedShifts: add(list, (p) => p.workedShifts),
      lateCount: add(list, (p) => p.lateCount),
      earlyCount: add(list, (p) => p.earlyCount),
      missing: add(list, (p) => p.missing),
      absentValue: add(list, (p) => p.absentValue),
      leaveByCode: Object.fromEntries([...codes].map((code) => [code, add(list, (p) => p.leaveByCode[code] ?? 0)])),
      otApproved: add(list, (p) => p.otApproved),
      otActual: add(list, (p) => p.otActual),
      nearLimit: list.filter((p) => p.level !== 'OK').length,
    });
    const byDepartment = Map.groupBy(people, (p) => p.departmentName);
    return {
      from: filter.from,
      to: requested.to,
      through: filter.to,
      end,
      month: end.slice(0, 7),
      limits,
      partLimits,
      leaveTypes,
      people,
      departments: [...byDepartment.keys()].sort((a, b) => a.localeCompare(b, 'vi')).map((name) => ({ name, ...sumRow(byDepartment.get(name)!) })),
      total: sumRow(people),
      facts: await facts(actor, requested),
    };
  }

  const LEVEL_TEXT: Record<OtLevel, string> = { OK: '', NEAR: 'Gần chạm giới hạn', OVER: 'Vượt giới hạn' };

  async function exportExcel(actor: Actor, filter: TimesheetFilter) {
    const data = await report(actor, filter);
    const header = [t('Mã NV'), t('Họ tên'), t('Phòng ban'), t('Loại hình'), t('Ca chuẩn'), t('Ca thực tế'), t('Công chuẩn'), t('Công thực tế'), t('Đi muộn (lần)'), t('Về sớm (lần)'), t('Thiếu chấm công'), t('Vắng (công)'), ...data.leaveTypes.map((item) => t('{name} (công)', { name: t(item.name) })), t('Làm thêm đã duyệt (giờ)'), t('Làm thêm thực tế (giờ)'), t('Làm thêm tháng {month} (giờ)', { month: data.month }), t('Làm thêm năm (giờ)'), t('Cảnh báo làm thêm giờ')];
    return buildWorkbook(
      t('Chấm công và làm thêm giờ'),
      header,
      data.people.map((p) => [p.code, p.fullName, p.departmentName, p.workType === 'PART_TIME' ? t('Bán thời gian') : t('Toàn thời gian'), p.standardShifts, p.workedShifts, p.standard, p.actual, p.lateCount, p.earlyCount, p.missing, p.absentValue, ...data.leaveTypes.map((item) => p.leaveByCode[item.code] ?? 0), p.otApproved, p.otActual, p.monthHours, p.yearHours, t(LEVEL_TEXT[p.level])]),
    );
  }

  return { report, exportExcel };
}
