import { addDays, dmy, round2 } from '../../../shared/clock.ts';

export type AlertKind = 'OT_MONTH' | 'OT_YEAR' | 'STREAK' | 'CARRY';

export interface OverloadAlert {
  employeeId: number;
  kind: AlertKind;
  text: string;
  // Khóa để chỉ báo một lần cho mỗi lần chạm ngưỡng (tháng, năm, chuỗi ngày, năm phép).
  key: string;
}

interface AlertInput {
  employeeIds: number[];
  today: string;
  otMonth: Map<number, number>;
  otYear: Map<number, number>;
  limits: { month: number; year: number; percent: number };
  workedDates: Map<number, Set<string>>;
  streakDays: number;
  carry: { employeeId: number; remaining: number; expiry: string | null }[];
}

// Chuỗi ngày đi làm liền nhau kết thúc hôm nay (hoặc hôm qua nếu hôm nay chưa đi làm); trả ngày bắt đầu và độ dài.
export function workStreak(dates: Set<string>, today: string) {
  let end = dates.has(today) ? today : addDays(today, -1);
  let length = 0;
  while (dates.has(end)) {
    length += 1;
    end = addDays(end, -1);
  }
  return { length, start: addDays(end, 1) };
}

// SHR-04: cảnh báo quá tải bằng quy tắc, không dùng AI. Ngưỡng do HR đặt ở Cấu hình / Cảnh báo quá tải.
export function overloadAlerts(input: AlertInput): OverloadAlert[] {
  const { today, limits } = input;
  const alerts: OverloadAlert[] = [];
  for (const id of input.employeeIds) {
    const month = round2((input.otMonth.get(id) ?? 0) / 60);
    const year = round2((input.otYear.get(id) ?? 0) / 60);
    if (limits.month && month >= (limits.month * limits.percent) / 100) {
      alerts.push({ employeeId: id, kind: 'OT_MONTH', text: `OT tháng này ${month}/${limits.month} giờ`, key: `ot-month:${today.slice(0, 7)}:${id}` });
    }
    if (limits.year && year >= (limits.year * limits.percent) / 100) {
      alerts.push({ employeeId: id, kind: 'OT_YEAR', text: `OT năm nay ${year}/${limits.year} giờ`, key: `ot-year:${today.slice(0, 4)}:${id}` });
    }
    const streak = workStreak(input.workedDates.get(id) ?? new Set(), today);
    if (input.streakDays && streak.length >= input.streakDays) {
      alerts.push({ employeeId: id, kind: 'STREAK', text: `Đã làm ${streak.length} ngày liền không nghỉ`, key: `streak:${streak.start}:${id}` });
    }
  }
  for (const c of input.carry) {
    if (!input.employeeIds.includes(c.employeeId) || !c.expiry) continue;
    alerts.push({ employeeId: c.employeeId, kind: 'CARRY', text: `Còn ${round2(c.remaining)} ngày phép năm trước, hết hạn ${dmy(c.expiry)}`, key: `carry:${c.expiry}:${c.employeeId}` });
  }
  return alerts;
}
