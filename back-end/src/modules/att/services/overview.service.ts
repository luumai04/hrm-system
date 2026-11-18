import type { Actor } from '../../../shared/actor.ts';
import { addDays, diffDays, toMin, today } from '../../../shared/clock.ts';
import { setting } from '../../../shared/settings.ts';
import { scopeIds, type CoreApi } from '../../core/index.ts';
import type { PeriodService } from './period.service.ts';
import { NEEDS_ATTENTION, PRESENT } from '../models/policy.ts';
import * as punches from '../models/punch.repo.ts';
import * as requests from '../models/request.repo.ts';

export type OverviewService = ReturnType<typeof createOverviewService>;
type Result = Awaited<ReturnType<typeof punches.resultsInRange>>[number]['result'];

// Dữ liệu chấm công cho trang Tổng quan (HOME-02, HOME-03, SHR-04); trang Tổng quan chỉ đọc qua api.
export function createOverviewService({ core, periods }: { core: CoreApi; periods: PeriodService }) {
  // HOME-03: ai nghỉ, Onsite, làm ngoài văn phòng, chưa chấm công, đi muộn hôm nay, trong phạm vi Kết quả chấm công của người xem.
  async function todayPeople(actor: Actor) {
    const scope = await scopeIds(actor, 'att.result');
    // Kết quả trong ngày chưa chốt nên phút muộn tính thẳng từ giờ vào so với giờ bắt đầu ca (vượt thời gian cho phép).
    const rows = (await punches.resultsInRange(scope, today(), today())).map(({ result, shift }) => {
      const late = result.checkIn ? toMin(result.checkIn) - toMin(shift.startTime) : 0;
      return { ...result, lateMinutes: Math.max(result.lateMinutes, late > shift.flexMinutes ? late : 0) };
    });
    const groups = Map.groupBy(rows, (r) => r.employeeId);
    const people = new Map((await core.employeesByIds([...groups.keys()])).map((e) => [e.id, e]));
    const pick = (test: (rows: Result[]) => boolean) =>
      [...groups.entries()]
        .filter(([, list]) => test(list))
        .map(([id, list]) => ({ employeeId: id, fullName: people.get(id)?.fullName ?? '', departmentName: people.get(id)?.departmentName ?? '', lateMinutes: Math.max(...list.map((r) => r.lateMinutes)) }))
        .sort((a, b) => a.fullName.localeCompare(b.fullName, 'vi'));
    return {
      leave: pick((rows) => rows.some((r) => r.status === 'LEAVE' || r.status === 'UNPAID')),
      onsite: pick((rows) => rows.some((r) => r.onsite)),
      away: pick((rows) => rows.some((r) => r.leaveCode && r.status !== 'LEAVE' && r.status !== 'UNPAID' && !r.onsite)),
      notIn: pick((rows) => rows.every((r) => !r.checkIn && NEEDS_ATTENTION.includes(r.status))),
      late: pick((rows) => rows.some((r) => r.lateMinutes > 0)),
    };
  }

  // HOME-02: ca đã chốt thiếu chấm công mà nhân viên còn điều chỉnh được (trong hạn BR-ATT-14 hoặc đang mở xác nhận bảng công).
  async function missingShifts(employeeId: number) {
    const from = addDays(today(), -40);
    const to = addDays(today(), -1);
    const handled = new Set((await requests.activeAdjustmentsInRange(employeeId, from, to)).map((a) => `${a.date}:${a.shiftId}`));
    const rows = (await punches.resultsInRange([employeeId], from, to)).filter(
      ({ result: r }) => r.final && (r.status === 'MISSING_IN' || r.status === 'MISSING_OUT') && !handled.has(`${r.date}:${r.shiftId}`),
    );
    const open = [];
    for (const { result, shift } of rows) {
      if (diffDays(result.date, today()) <= setting<number>('att.adjust_deadline') || (await periods.inConfirmation(result.date))) open.push({ date: result.date, shiftCode: shift.code });
    }
    return open.sort((a, b) => a.date.localeCompare(b.date));
  }

  // SHR-04: phút OT thực tế và ngày có đi làm trong khoảng, theo từng người.
  async function otMinutes(from: string, to: string) {
    const total = new Map<number, number>();
    for (const a of await punches.otActualsInRange(null, from, to)) total.set(a.employeeId, (total.get(a.employeeId) ?? 0) + a.minutes);
    return total;
  }

  async function workedDates(from: string, to: string) {
    const dates = new Map<number, Set<string>>();
    for (const { result } of await punches.resultsInRange(null, from, to)) {
      if (!PRESENT.includes(result.status) && !(result.leaveCode && result.workValue > 0)) continue;
      if (!dates.has(result.employeeId)) dates.set(result.employeeId, new Set());
      dates.get(result.employeeId)!.add(result.date);
    }
    return dates;
  }

  return { todayPeople, missingShifts, otMinutes, workedDates };
}
