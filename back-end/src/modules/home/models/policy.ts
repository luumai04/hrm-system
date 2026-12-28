import { addDays, diffDays, dmy, round2 } from '../../../shared/clock.ts';
import { t } from '../../../shared/i18n/index.ts';

export type AlertKind = 'OT_MONTH' | 'OT_YEAR' | 'STREAK' | 'CARRY';

export interface OverloadAlert {
  employeeId: number;
  kind: AlertKind;
  text: () => string;
  // Khóa để chỉ báo một lần cho mỗi lần chạm ngưỡng (tháng, năm, chuỗi ngày, năm phép).
  key: string;
}

interface AlertInput {
  employeeIds: number[];
  today: string;
  otMonth: Map<number, number>;
  otYear: Map<number, number>;
  limits: { month: number; year: number; percent: number };
  // Bán thời gian có giới hạn OT tháng, năm riêng.
  partTime?: Set<number>;
  partLimits?: { month: number; year: number; percent: number };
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
  const { today } = input;
  const alerts: OverloadAlert[] = [];
  for (const id of input.employeeIds) {
    const limits = input.partTime?.has(id) && input.partLimits ? input.partLimits : input.limits;
    const month = round2((input.otMonth.get(id) ?? 0) / 60);
    const year = round2((input.otYear.get(id) ?? 0) / 60);
    if (limits.month && month >= (limits.month * limits.percent) / 100) {
      alerts.push({ employeeId: id, kind: 'OT_MONTH', text: () => t('Làm thêm tháng này {used}/{max} giờ', { used: month, max: limits.month }), key: `ot-month:${today.slice(0, 7)}:${id}` });
    }
    if (limits.year && year >= (limits.year * limits.percent) / 100) {
      alerts.push({ employeeId: id, kind: 'OT_YEAR', text: () => t('Làm thêm năm nay {used}/{max} giờ', { used: year, max: limits.year }), key: `ot-year:${today.slice(0, 4)}:${id}` });
    }
    const streak = workStreak(input.workedDates.get(id) ?? new Set(), today);
    if (input.streakDays && streak.length >= input.streakDays) {
      alerts.push({ employeeId: id, kind: 'STREAK', text: () => t('Đã làm {n} ngày liền không nghỉ', { n: streak.length }), key: `streak:${streak.start}:${id}` });
    }
  }
  for (const c of input.carry) {
    if (!input.employeeIds.includes(c.employeeId) || !c.expiry) continue;
    alerts.push({ employeeId: c.employeeId, kind: 'CARRY', text: () => t('Còn {n} ngày phép năm trước, hết hạn {date}', { n: round2(c.remaining), date: dmy(c.expiry!) }), key: `carry:${c.expiry}:${c.employeeId}` });
  }
  return alerts;
}

// --- Tổng quan điều hành -------------------------------------------------------

export const percent = (part: number, whole: number) => (whole ? round2((part / whole) * 100) : null);

// Kỳ trước cắt cùng số ngày đã trôi của kỳ này, để so cùng thời điểm khi kỳ đang chạy.
export function alignedPrevious(previous: { start: string; end: string }, from: string, upTo: string) {
  const days = diffDays(from, upTo) + 1;
  const to = addDays(previous.start, days - 1);
  return { from: previous.start, to: to < previous.end ? to : previous.end };
}

interface SheetFigures {
  standard: number;
  actual: number;
  paidLeave: number;
  unpaidLeave: number;
  absentValue: number;
  ot: { WORKDAY: number; WEEKEND: number; HOLIDAY: number };
}

// Công trên định mức, tỷ lệ vắng và OT bình quân (quyết định của chủ dự án 18/11/2026).
// Vắng = vắng không phép + nghỉ không lương + nghỉ phép có lương; loại đơn "Tính là đi làm" không phải vắng (đã nằm trong công thực tế).
export function workFigures(rows: SheetFigures[]) {
  const sum = (pick: (r: SheetFigures) => number) => round2(rows.reduce((total, r) => total + pick(r), 0));
  const standard = sum((r) => r.standard);
  const absent = sum((r) => r.absentValue + r.paidLeave + r.unpaidLeave);
  const ot = sum((r) => r.ot.WORKDAY + r.ot.WEEKEND + r.ot.HOLIDAY);
  return {
    workRate: percent(sum((r) => r.actual), standard),
    absenceRate: percent(absent, standard),
    otPerPerson: rows.length ? round2(ot / rows.length) : null,
  };
}
