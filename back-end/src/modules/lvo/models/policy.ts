import { t } from '../../../shared/i18n/index.ts';
import { addDays, lastDayOfMonth, roundHalf, weekday } from '../../../shared/clock.ts';

export type DaySession = 'ALL' | 'AM' | 'PM';

export const weekStart = (date: string) => addDays(date, 1 - weekday(date));

// Quỹ làm từ xa (chốt 25/12/2026): Tại văn phòng tính theo tháng dương lịch, Hybrid theo tuần Thứ 2 đến Chủ nhật.
export type QuotaPeriod = 'WEEK' | 'MONTH';
export const periodStart = (period: QuotaPeriod, date: string) => (period === 'WEEK' ? weekStart(date) : `${date.slice(0, 7)}-01`);
export function periodEnd(period: QuotaPeriod, date: string) {
  if (period === 'WEEK') return addDays(weekStart(date), 6);
  const [year, month] = [Number(date.slice(0, 4)), Number(date.slice(5, 7))];
  const next = month === 12 ? `${year + 1}-01-01` : `${year}-${String(month + 1).padStart(2, '0')}-01`;
  return addDays(next, -1);
}

const daysIn = (days: { date: string; value: number }[], period: QuotaPeriod, start: string) =>
  days.filter((d) => periodStart(period, d.date) === start).reduce((total, d) => total + d.value, 0);

// Số ngày đã đăng ký của từng kỳ mà đơn mới chạm tới, để form xem trước hiện đủ các tuần / tháng.
export const usedByPeriod = (existing: { date: string; value: number }[], next: { date: string }[], period: QuotaPeriod) =>
  [...new Set(next.map((d) => periodStart(period, d.date)))].map((start) => ({ start, used: daysIn(existing, period, start) }));

// Kỳ đầu tiên mà số ngày đã đăng ký cộng đơn mới vượt mức tối đa.
export function overQuota(existing: { date: string; value: number }[], next: { date: string; value: number }[], max: number, period: QuotaPeriod) {
  for (const start of new Set(next.map((d) => periodStart(period, d.date)))) {
    const used = daysIn(existing, period, start);
    if (used + daysIn(next, period, start) > max) return { start, used };
  }
  return null;
}
export type OnsiteKind = 'CUSTOMER' | 'CONFERENCE' | 'TRAINING';
export type GrantMethod = 'MONTHLY' | 'YEARLY';
export type LedgerKind = 'GRANT' | 'CARRY' | 'EXPIRE' | 'APPROVE' | 'CANCEL' | 'ADJUST';

// BR-LVO-02: phép cả năm = cơ bản + thâm niên tính tại 01/01.
export function fullYearGrant(joinDate: string, year: number, base: number, seniorityDays: number, seniorityYears: number) {
  const joinYear = Number(joinDate.slice(0, 4));
  const servedYears = year - joinYear - (joinDate.slice(5) > '01-01' ? 1 : 0);
  return base + Math.floor(Math.max(0, servedYears) / seniorityYears) * seniorityDays;
}

// Vào làm trước ngày 15 tính đủ tháng; năm trước đó tính từ tháng 1.
export function firstGrantMonth(joinDate: string, year: number) {
  if (Number(joinDate.slice(0, 4)) < year) return 1;
  if (Number(joinDate.slice(0, 4)) > year) return 13;
  const month = Number(joinDate.slice(5, 7));
  return Number(joinDate.slice(8, 10)) < 15 ? month : month + 1;
}

export const proratedTotal = (fullYear: number, firstMonth: number) => (firstMonth > 12 ? 0 : roundHalf((fullYear * (13 - firstMonth)) / 12));

// Strategy theo cấu hình "Cách cấp phép": trả về tổng phép đã cấp tính đến hết tháng month.
export const GRANT_STRATEGIES: Record<GrantMethod, (total: number, firstMonth: number, month: number) => number> = {
  MONTHLY(total, firstMonth, month) {
    if (month < firstMonth) return 0;
    if (month === 12) return total;
    const each = roundHalf(total / (13 - firstMonth));
    return Math.min(total, each * (month - firstMonth + 1));
  },
  YEARLY: (total, firstMonth, month) => (month >= firstMonth ? total : 0),
};

// BR-LVO-14: khoảng cách đường chim bay.
export function haversine(lat1: number, lng1: number, lat2: number, lng2: number) {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(lat2 - lat1);
  const dLng = rad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(a));
}

// Địa điểm chấm công gần nhất mà vị trí nằm trong bán kính; ngoài mọi bán kính thì trả địa điểm gần nhất để báo khoảng cách.
export function nearestSite<S extends { lat: number; lng: number; radius: number }>(sites: S[], lat: number, lng: number) {
  const measured = sites.map((site) => ({ site, distance: haversine(lat, lng, site.lat, site.lng) })).sort((a, b) => a.distance - b.distance);
  return measured.find((m) => m.distance <= m.site.radius) ?? measured[0];
}

// Khoảng cách trong thông báo: dưới 1.000 m ghi bằng mét, từ 1.000 m ghi km một chữ số thập phân ("1,1 km").
export function formatDistance(meters: number) {
  const rounded = Math.round(meters);
  return rounded < 1000 ? `${rounded} m` : `${(rounded / 1000).toFixed(1).replace('.', ',')} km`;
}

export const sessionsClash = (a: DaySession, b: DaySession) => a === 'ALL' || b === 'ALL' || a === b;

export interface BalanceFigures {
  granted: number;
  carry: number;
  carryUsed: number;
  carryExpired: number;
  carryExpiry: string | null;
  adjusted: number;
  used: number;
}

export const validCarry = (b: BalanceFigures, today: string) => (b.carryExpiry && today <= b.carryExpiry ? b.carry - b.carryUsed - b.carryExpired : 0);

// BR-LVO-04.
export const availableBalance = (b: BalanceFigures, held: number, today: string) => b.granted + validCarry(b, today) + b.adjusted - b.used - held;

// --- LVO-05, LVO-06: vắng mặt và số người còn làm theo ca ---------------------

// Nghỉ (LEAVE) và loại "Tính là đi làm" (AWAY) theo buổi; Onsite và đổi ca đang chờ thì vắng cả ngày.
export type AbsenceKind = 'LEAVE' | 'AWAY' | 'ONSITE' | 'SHIFT_CHANGE';

export interface Absence {
  employeeId: number;
  date: string;
  kind: AbsenceKind;
  session: DaySession;
  status: string;
  // Đơn tạo ra lần vắng, dạng 'leave:12', để gom các ngày của cùng một đơn.
  ref: string;
  label: string;
}

const SESSION_SUFFIX: Record<DaySession, string> = { ALL: '', AM: ' sáng', PM: ' chiều' };

// Đồng nghiệp chỉ thấy loại vắng mặt, không thấy loại nghỉ cụ thể (vd. nghỉ ốm) hay lý do.
export function absenceLabel(kind: AbsenceKind, session: DaySession, typeName?: string) {
  if (kind === 'LEAVE') return t(`Nghỉ${SESSION_SUFFIX[session]}`);
  if (kind === 'AWAY') return `${t(typeName ?? 'Làm việc ngoài văn phòng')}${t(SESSION_SUFFIX[session])}`;
  return kind === 'ONSITE' ? t('Công tác') : t('Đổi ca');
}

interface ShiftEntry {
  employeeId: number;
  date: string;
  shift: { id: number; code: string; name: string; startTime: string; endTime: string };
}

export const missesShift = (a: Absence, startTime: string) => a.kind === 'ONSITE' || a.kind === 'SHIFT_CHANGE' || a.session === 'ALL' || a.session === (startTime < '12:00' ? 'AM' : 'PM');

// LVO-05: mỗi ngày, mỗi ca: số người có lịch, số người còn làm sau khi trừ người vắng (đơn đã duyệt hoặc đang chờ),
// so với ngưỡng của phòng; ngưỡng theo ca ưu tiên hơn ngưỡng chung. Chỉ cảnh báo, không chặn duyệt.
export function coverage(dates: string[], shifts: ShiftEntry[], absences: Absence[], rules: { shiftId: number | null; minStaff: number }[]) {
  return dates.map((date) => {
    const groups = Map.groupBy(shifts.filter((s) => s.date === date), (s) => s.shift.id);
    const rows = [...groups.values()].map((entries) => {
      const { shift } = entries[0];
      const absentIds = entries.filter((e) => absences.some((a) => a.employeeId === e.employeeId && a.date === date && missesShift(a, shift.startTime))).map((e) => e.employeeId);
      const rule = rules.find((r) => r.shiftId === shift.id) ?? rules.find((r) => r.shiftId === null);
      const remaining = entries.length - absentIds.length;
      return { shiftId: shift.id, code: shift.code, name: shift.name, startTime: shift.startTime, endTime: shift.endTime, scheduled: entries.length, remaining, absentIds, min: rule?.minStaff ?? null, warn: rule ? remaining < rule.minStaff : false };
    });
    return { date, shifts: rows.sort((a, b) => a.startTime.localeCompare(b.startTime)) };
  });
}

// REC-04: giờ có mặt trong một ca, bỏ giờ nghỉ giữa ca.
export function shiftWindows(shift: { startTime: string; endTime: string; breakStart: string | null; breakEnd: string | null }) {
  if (!shift.breakStart || !shift.breakEnd) return [{ start: shift.startTime, end: shift.endTime }];
  return [
    { start: shift.startTime, end: shift.breakStart },
    { start: shift.breakEnd, end: shift.endTime },
  ];
}

// Hạn dùng phép năm trước, dạng dd/mm và phải có ở mọi năm nên 29/02 không nhận.
export function isDayMonth(text: string) {
  const [, day, month] = /^(\d{2})\/(\d{2})$/.exec(text) ?? [];
  return Number(month) >= 1 && Number(month) <= 12 && Number(day) >= 1 && Number(day) <= lastDayOfMonth(2027, Number(month));
}
