import { addDays, fromMin, lastDayOfMonth, round2, toMin } from '../../../shared/clock.ts';

// Công thức và quy tắc thuần của ATT: không đụng database, kiểm thử trực tiếp được.
export type WorkMode = 'FIXED' | 'SHIFT';
export type CalendarPeriodType = 'HOLIDAY' | 'SPECIAL_OFF' | 'MAKEUP';
export type DayType = 'WORK' | 'WEEKLY_OFF' | CalendarPeriodType;
export type PunchSource = 'WEB' | 'GPS' | 'FILE' | 'DEVICE' | 'ADJUST';

// Cách thu thập chấm công do Admin chọn (core.attendance_mode).
export const webPunchOn = (mode: string) => mode === 'SYSTEM';
export const deviceSourcesOn = (mode: string) => mode === 'DEVICE';
export type PunchKind = 'IN' | 'OUT';
export type AdjustmentKind = 'IN' | 'OUT' | 'BOTH';
export type LateEarlyKind = 'LATE' | 'EARLY';
export type OtType = 'WORKDAY' | 'WEEKEND' | 'HOLIDAY';
export type ResultStatus = 'FULL' | 'LATE' | 'EARLY' | 'LATE_EARLY' | 'MISSING_IN' | 'MISSING_OUT' | 'ABSENT' | 'LEAVE' | 'UNPAID' | 'HOLIDAY';

export interface ShiftTimes {
  code: string;
  startTime: string;
  endTime: string;
  breakStart: string | null;
  breakEnd: string | null;
  workValue: number;
  flexMinutes: number;
  earlyWindow: number;
  lateWindow: number;
  checkInCount: number;
  checkOutCount: number;
}

export interface PunchLike {
  at: string;
  source: PunchSource;
  kind: PunchKind | null;
}

export interface Absence {
  session: 'ALL' | 'AM' | 'PM';
  paid: boolean;
  // Loại đơn "Tính là đi làm" (WFH, đào tạo, hội nghị): đủ công như ngày đi làm, không cần chấm, trừ khi requirePunch.
  work: boolean;
  remote?: boolean;
  requirePunch?: boolean;
  code: string;
}

const minuteOf = (at: string) => toMin(at.slice(11, 16));

export const standardMinutes = (s: ShiftTimes) => {
  const breakMinutes = s.breakStart && s.breakEnd ? toMin(s.breakEnd) - toMin(s.breakStart) : 0;
  return toMin(s.endTime) - toMin(s.startTime) - breakMinutes;
};

export const windowOf = (s: ShiftTimes) => ({ from: toMin(s.startTime) - s.earlyWindow, to: toMin(s.endTime) + s.lateWindow });

// Buổi sáng: ca có giờ vào trước 12:00 (LVO mục 1.4).
export const sessionOf = (s: ShiftTimes) => (s.startTime < '12:00' ? 'AM' : 'PM');
export const covers = (absence: Absence, s: ShiftTimes) => absence.session === 'ALL' || absence.session === sessionOf(s);

// Đơn làm từ xa phải chấm công: chấm Online được khi lượt chấm rơi vào ca của buổi làm từ xa (lượt thuộc ca theo cửa sổ, BR-ATT-11).
export function remoteAt(absences: Absence[], shifts: ShiftTimes[], minute: number) {
  const remote = absences.filter((a) => a.remote && a.requirePunch);
  if (remote.some((a) => a.session === 'ALL')) return true;
  return shifts.some((s) => remote.some((a) => covers(a, s)) && minute >= windowOf(s).from && minute <= windowOf(s).to);
}

// BR-ATT-03: ca trong ngày không chồng giờ, tính cả cửa sổ chấm công. Trả về cặp ca vi phạm.
export function findOverlap(shifts: ShiftTimes[]): [ShiftTimes, ShiftTimes] | null {
  const sorted = [...shifts].sort((a, b) => windowOf(a).from - windowOf(b).from);
  for (let i = 1; i < sorted.length; i += 1) {
    if (windowOf(sorted[i - 1]).to > windowOf(sorted[i]).from) return [sorted[i - 1], sorted[i]];
  }
  return null;
}

// BR-ATT-08: các lượt cách nhau dưới khoảng khử trùng coi là một lượt.
export function dedupePunches<P extends PunchLike>(punches: P[], gapMinutes: number): P[] {
  const kept: P[] = [];
  for (const punch of [...punches].sort((a, b) => a.at.localeCompare(b.at))) {
    const last = kept.at(-1);
    const nearLast = last && last.at.slice(0, 10) === punch.at.slice(0, 10) && minuteOf(punch.at) - minuteOf(last.at) < gapMinutes;
    if (punch.source === 'ADJUST' || !nearLast) kept.push(punch);
  }
  return kept;
}

export interface ShiftContext {
  holiday: boolean;
  // Đang tạm nghỉ: ghi nghỉ không lương, kể cả ngày lễ (chủ dự án chốt 30/12/2026).
  suspended?: boolean;
  // Bán thời gian không trừ công đi muộn, về sớm; ngày lễ, nghỉ có lương tính như toàn thời gian (chốt 30/12/2026).
  partTime?: boolean;
  absences: Absence[];
  onsite: boolean;
  deductByMinutes: boolean;
  // Phút đi muộn / về sớm đã có đơn được duyệt cho ca này.
  excused?: { late: number; early: number };
}

export interface ShiftEvaluation {
  checkIn: string | null;
  checkOut: string | null;
  lateMinutes: number;
  earlyMinutes: number;
  workValue: number;
  normValue: number;
  status: ResultStatus;
  leaveCode: string | null;
  onsite: boolean;
  adjusted: boolean;
}

// BR-ATT-11: lượt thuộc ca nếu nằm trong cửa sổ; giờ vào sớm nhất, giờ ra muộn nhất; lượt Điều chỉnh thay giờ tương ứng.
// Ngày Onsite chỉ tính lượt GPS (BR-LVO-16). Số lần vào, ra do HR đặt theo từng ca; chiều nào đặt 0 thì không xét chiều đó.
function resolveInOut(shift: ShiftTimes, punches: PunchLike[], onsite: boolean) {
  const { from, to } = windowOf(shift);
  const inWindow = punches.filter((p) => minuteOf(p.at) >= from && minuteOf(p.at) <= to);
  const raw = inWindow.filter((p) => p.source !== 'ADJUST' && (!onsite || p.source === 'GPS'));
  const adjustIn = shift.checkInCount ? inWindow.findLast((p) => p.source === 'ADJUST' && p.kind === 'IN') : undefined;
  const adjustOut = shift.checkOutCount ? inWindow.findLast((p) => p.source === 'ADJUST' && p.kind === 'OUT') : undefined;
  let checkIn = shift.checkInCount && raw.length ? minuteOf(raw[0].at) : null;
  let checkOut = shift.checkOutCount && raw.length ? minuteOf(raw.at(-1)!.at) : null;
  if (checkIn !== null && checkOut !== null && raw.length === 1) {
    const middle = (toMin(shift.startTime) + toMin(shift.endTime)) / 2;
    if (checkIn < middle) checkOut = null;
    else checkIn = null;
  }
  if (adjustIn) checkIn = minuteOf(adjustIn.at);
  if (adjustOut) checkOut = minuteOf(adjustOut.at);
  const required = (adjustIn ? 0 : shift.checkInCount) + (adjustOut ? 0 : shift.checkOutCount);
  return { checkIn, checkOut, adjusted: Boolean(adjustIn || adjustOut), missing: missingSide(shift, checkIn, checkOut, raw.length, required) };
}

function missingSide(shift: ShiftTimes, checkIn: number | null, checkOut: number | null, punched: number, required: number): ResultStatus | null {
  if (checkIn === null && shift.checkInCount) return 'MISSING_IN';
  if (checkOut === null && shift.checkOutCount) return 'MISSING_OUT';
  if (punched >= required) return null;
  // Lượt chấm đi theo thứ tự vào, ra, vào, ra nên số lượt chẵn nghĩa là đang thiếu lượt vào.
  return !shift.checkOutCount || (shift.checkInCount && punched % 2 === 0) ? 'MISSING_IN' : 'MISSING_OUT';
}

const timeStatus = (late: number, early: number): ResultStatus => (late && early ? 'LATE_EARLY' : late ? 'LATE' : early ? 'EARLY' : 'FULL');

// Mã loại nghỉ không lương có sẵn, dùng cho ngày tạm nghỉ.
const UNPAID_CODE = 'KL';

// BR-ATT-12, BR-ATT-13.
export function evaluateShift(shift: ShiftTimes, punches: PunchLike[], ctx: ShiftContext): ShiftEvaluation {
  const norm = shift.workValue;
  const absence = ctx.absences.find((a) => covers(a, shift));
  // Đơn làm từ xa phải chấm công: xét lượt chấm như ngày thường, chỉ ghi kèm mã đơn.
  const punchedCode = absence?.work && absence.requirePunch ? absence.code : null;
  const base = { checkIn: null, checkOut: null, lateMinutes: 0, earlyMinutes: 0, normValue: norm, leaveCode: punchedCode, onsite: ctx.onsite, adjusted: false };
  if (ctx.suspended) return { ...base, leaveCode: UNPAID_CODE, workValue: 0, status: 'UNPAID' };
  if (ctx.holiday) return { ...base, leaveCode: null, workValue: norm, status: 'HOLIDAY' };

  if (absence && !punchedCode) {
    if (absence.work) return { ...base, workValue: norm, status: 'FULL', leaveCode: absence.code };
    return { ...base, workValue: absence.paid ? norm : 0, status: absence.paid ? 'LEAVE' : 'UNPAID', leaveCode: absence.code };
  }

  const { checkIn, checkOut, adjusted, missing } = resolveInOut(shift, punches, ctx.onsite);
  const shown = { checkIn: checkIn === null ? null : fromMin(checkIn), checkOut: checkOut === null ? null : fromMin(checkOut), adjusted };
  if (checkIn === null && checkOut === null) return { ...base, ...shown, workValue: 0, status: 'ABSENT' };
  if (missing) return { ...base, ...shown, workValue: 0, status: missing };

  // Đơn đi muộn, về sớm phủ đúng số phút đăng ký; phần vượt vẫn xét như thường, kể cả số phút linh hoạt của ca.
  const flex = (minutes: number) => (minutes > shift.flexMinutes ? minutes : 0);
  const late = checkIn === null ? 0 : flex(Math.max(0, checkIn - toMin(shift.startTime) - (ctx.excused?.late ?? 0)));
  const early = checkOut === null ? 0 : flex(Math.max(0, toMin(shift.endTime) - checkOut - (ctx.excused?.early ?? 0)));
  const standard = standardMinutes(shift);
  const workValue = ctx.deductByMinutes && !ctx.partTime ? round2(Math.max(0, (norm * (standard - late - early)) / standard)) : norm;
  return { ...base, ...shown, lateMinutes: late, earlyMinutes: early, workValue, status: timeStatus(late, early) };
}

// Số lượt nhân viên cần chấm trong ngày: ca ngày Lễ và ca đã có đơn nghỉ không yêu cầu chấm công (BR-ATT-13).
export const requiredPunches = (shifts: ShiftTimes[], holiday: boolean, absences: Absence[]) =>
  holiday ? 0 : shifts.filter((s) => !absences.some((a) => covers(a, s) && !(a.work && a.requirePunch))).reduce((sum, s) => sum + s.checkInCount + s.checkOutCount, 0);

export const NEEDS_ATTENTION: ResultStatus[] = ['MISSING_IN', 'MISSING_OUT', 'ABSENT'];
export const PRESENT: ResultStatus[] = ['FULL', 'LATE', 'EARLY', 'LATE_EARLY'];

// Trang Tổng quan: kết quả trong ngày chưa chốt nên phút muộn tính thẳng từ giờ vào so với giờ bắt đầu ca (vượt thời gian cho phép).
export function liveLateMinutes(result: { checkIn: string | null; lateMinutes: number }, shift: { startTime: string; flexMinutes: number }): number {
  const late = result.checkIn ? toMin(result.checkIn) - toMin(shift.startTime) : 0;
  return Math.max(result.lateMinutes, late > shift.flexMinutes ? late : 0);
}

export type Presence = 'onTime' | 'outside' | 'leave' | 'late' | 'notIn';
type PresenceRow = { status: ResultStatus; checkIn: string | null; lateMinutes: number; leaveCode: string | null; onsite: boolean };

// Mỗi người mỗi ngày thuộc đúng một nhóm, xét việc cần để ý trước; null là ngày lễ, không tính.
export function presenceOf(rows: PresenceRow[]): Presence | null {
  const onLeave = (r: PresenceRow) => r.status === 'LEAVE' || r.status === 'UNPAID';
  if (rows.every((r) => r.status === 'HOLIDAY')) return null;
  if (rows.some((r) => r.lateMinutes > 0)) return 'late';
  if (rows.every((r) => !r.checkIn && NEEDS_ATTENTION.includes(r.status))) return 'notIn';
  if (rows.some(onLeave)) return 'leave';
  if (rows.some((r) => r.onsite || r.leaveCode)) return 'outside';
  return 'onTime';
}

// Bán thời gian tính theo ca: ca đi làm, ca ngày lễ và ca nghỉ có lương đều là 1 ca (chủ dự án chốt 30/12/2026).
export const paidShift = (r: { status: ResultStatus }) => PRESENT.includes(r.status) || r.status === 'HOLIDAY' || r.status === 'LEAVE';
export const shiftCount = (results: { status: ResultStatus }[]) => results.filter(paidShift).length;

// Màu ngày trên Calendar View (F17.2): good xanh, warn vàng, bad đỏ, off tím, none xám. pending là có ca nhưng chưa có kết quả chốt.
export type DayTone = 'good' | 'warn' | 'bad' | 'off' | 'none' | 'pending';

export function dayToneOf(statuses: ResultStatus[], scheduled: boolean): DayTone {
  if (!statuses.length) return scheduled ? 'pending' : 'none';
  if (statuses.some((s) => NEEDS_ATTENTION.includes(s))) return 'bad';
  if (statuses.some((s) => s === 'LATE' || s === 'EARLY' || s === 'LATE_EARLY')) return 'warn';
  if (statuses.every((s) => s === 'LEAVE' || s === 'UNPAID' || s === 'HOLIDAY')) return 'off';
  return 'good';
}

// Báo cáo chấm công: mức OT lũy kế so với giới hạn tháng, năm. NEAR từ ngưỡng cảnh báo (% giới hạn), OVER từ 100%.
export type OtLevel = 'OK' | 'NEAR' | 'OVER';

export function otLevel(figures: { monthHours: number; yearHours: number }, limits: { month: number; year: number; percent: number }): OtLevel {
  const ratios = [limits.month ? figures.monthHours / limits.month : 0, limits.year ? figures.yearHours / limits.year : 0];
  const top = Math.max(...ratios);
  return top >= 1 ? 'OVER' : top >= limits.percent / 100 ? 'NEAR' : 'OK';
}

export const otTypeOf = (dayType: DayType): OtType =>
  dayType === 'HOLIDAY' ? 'HOLIDAY' : dayType === 'WEEKLY_OFF' || dayType === 'SPECIAL_OFF' ? 'WEEKEND' : 'WORKDAY';

const roundDown = (minutes: number, step: number, min: number) => {
  const rounded = Math.floor(minutes / step) * step;
  return rounded < min ? 0 : rounded;
};

const overlap = (aFrom: number, aTo: number, bFrom: number, bTo: number) => Math.max(0, Math.min(aTo, bTo) - Math.max(aFrom, bFrom));

export interface OtContext {
  punches: PunchLike[];
  shifts: ShiftTimes[];
  approved: { id: number; startTime: string; endTime: string }[];
  roundStep: number;
  minMinutes: number;
  // Ngày lễ làm trong giờ ca cũng là làm thêm, nên phải bỏ giờ nghỉ trưa.
  holiday?: boolean;
}

// Giờ nghỉ của một ngày: nghỉ trong ca và khoảng giữa hai ca. Khoảng trống trên 2 giờ là ngoài giờ làm, không phải giờ nghỉ.
function breaksOf(shifts: ShiftTimes[]): [number, number][] {
  const sorted = [...shifts].sort((a, b) => a.startTime.localeCompare(b.startTime));
  const inside = sorted.flatMap((s): [number, number][] => (s.breakStart && s.breakEnd ? [[toMin(s.breakStart), toMin(s.breakEnd)]] : []));
  const between = sorted.slice(1).map((s, i): [number, number] => [toMin(sorted[i].endTime), toMin(s.startTime)]);
  return [...inside, ...between.filter(([from, to]) => to - from <= 120)];
}

const workedMinutes = (ctx: OtContext, from: number, to: number) =>
  Math.max(0, to - from) - (ctx.holiday ? breaksOf(ctx.shifts).reduce((sum, [start, end]) => sum + overlap(from, to, start, end), 0) : 0);

export interface OtActual {
  requestId: number | null;
  minutes: number;
}

// Strategy theo cấu hình "Yêu cầu duyệt trước" (BR-ATT-16).
export const OT_STRATEGIES: Record<'PRE_APPROVED' | 'PRESENCE', (ctx: OtContext) => OtActual[]> = {
  PRE_APPROVED(ctx) {
    if (!ctx.punches.length) return ctx.approved.map((r) => ({ requestId: r.id, minutes: 0 }));
    const first = minuteOf(ctx.punches[0].at);
    const last = minuteOf(ctx.punches.at(-1)!.at);
    return ctx.approved.map((r) => ({
      requestId: r.id,
      minutes: roundDown(workedMinutes(ctx, Math.max(first, toMin(r.startTime)), Math.min(last, toMin(r.endTime))), ctx.roundStep, ctx.minMinutes),
    }));
  },
  PRESENCE(ctx) {
    if (ctx.punches.length < 2) return [];
    const first = minuteOf(ctx.punches[0].at);
    const last = minuteOf(ctx.punches.at(-1)!.at);
    // Giờ nghỉ giữa hai ca không tính OT: chỉ lấy phần trước ca đầu và sau ca cuối.
    const starts = ctx.shifts.map((s) => toMin(s.startTime));
    const ends = ctx.shifts.map((s) => toMin(s.endTime));
    const outside = ctx.shifts.length && !ctx.holiday ? Math.max(0, Math.min(...starts) - first) + Math.max(0, last - Math.max(...ends)) : workedMinutes(ctx, first, last);
    const minutes = roundDown(outside, ctx.roundStep, ctx.minMinutes);
    return minutes ? [{ requestId: null, minutes }] : [];
  },
};

// Kỳ công chứa một ngày, theo "Ngày bắt đầu kỳ công".
export function periodRange(date: string, startDay: number) {
  let year = Number(date.slice(0, 4));
  let month = Number(date.slice(5, 7));
  if (Number(date.slice(8, 10)) < startDay) {
    month -= 1;
    if (month === 0) {
      month = 12;
      year -= 1;
    }
  }
  const pad = (n: number) => String(n).padStart(2, '0');
  const start = `${year}-${pad(month)}-${pad(startDay)}`;
  const nextYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;
  return { start, end: addDays(`${nextYear}-${pad(nextMonth)}-${pad(Math.min(startDay, lastDayOfMonth(nextYear, nextMonth)))}`, -1) };
}

// ATT-06: đợt xác nhận còn nhận thao tác của nhân viên khi kỳ chưa chốt, đã mở và chưa quá hạn.
export const confirmationOpen = (period: { status: string; confirmOpenedAt: string | null; confirmDeadline: string | null }, today: string) =>
  period.status === 'OPEN' && Boolean(period.confirmOpenedAt) && Boolean(period.confirmDeadline) && today <= period.confirmDeadline!;

export type ConfirmationStatus = 'CONFIRMED' | 'FEEDBACK' | 'WAITING' | 'AUTO';

// Quá hạn mà chưa xác nhận, không còn phản hồi chờ xử lý thì coi như đồng ý (AUTO).
export function confirmationStatus(confirmed: boolean, openFeedback: boolean, deadlinePassed: boolean): ConfirmationStatus {
  if (confirmed) return 'CONFIRMED';
  if (openFeedback) return 'FEEDBACK';
  return deadlinePassed ? 'AUTO' : 'WAITING';
}

const ipToNumber = (ip: string) => ip.split('.').reduce((n, part) => n * 256 + Number(part), 0);

// BR-ATT-08: danh sách rỗng là không giới hạn; hỗ trợ IP đơn và dải dạng CIDR.
export function ipAllowed(ip: string | null, allowList: string[]) {
  if (!allowList.length) return true;
  if (!ip) return false;
  const address = ip.replace('::ffff:', '');
  return allowList.some((entry) => {
    const [base, bits] = entry.trim().split('/');
    if (!bits) return base === address;
    const mask = 2 ** (32 - Number(bits));
    return Math.floor(ipToNumber(base) / mask) === Math.floor(ipToNumber(address) / mask);
  });
}

// Ngày lễ âm lịch tính sẵn, HR kiểm tra lại trước khi dùng (ATT mục 10, câu 7).
const LUNAR: Record<number, { tet: string; hungKings: string }> = {
  2026: { tet: '2026-02-17', hungKings: '2026-04-26' },
  2027: { tet: '2027-02-06', hungKings: '2027-04-16' },
  2028: { tet: '2028-01-26', hungKings: '2028-04-04' },
  2029: { tet: '2029-02-13', hungKings: '2029-04-23' },
  2030: { tet: '2030-02-02', hungKings: '2030-04-12' },
};

export function defaultHolidays(year: number) {
  const fixed = [
    { name: 'Tết Dương lịch', fromDate: `${year}-01-01`, toDate: `${year}-01-01` },
    { name: 'Giải phóng miền Nam, Quốc tế Lao động', fromDate: `${year}-04-30`, toDate: `${year}-05-01` },
    { name: 'Quốc khánh', fromDate: `${year}-09-02`, toDate: `${year}-09-03` },
    // Nghị quyết 28/2026/QH16: nghỉ hưởng lương từ năm 2026.
    ...(year >= 2026 ? [{ name: 'Ngày Văn hóa Việt Nam', fromDate: `${year}-11-24`, toDate: `${year}-11-24` }] : []),
    // Luật sửa đổi Bộ luật Lao động thông qua 21/11/2026, hiệu lực 01/03/2027.
    ...(year >= 2027 ? [{ name: 'Ngày Tổ quốc tri ân', fromDate: `${year}-07-27`, toDate: `${year}-07-27` }] : []),
  ];
  const lunar = LUNAR[year];
  if (!lunar) return fixed;
  return [
    ...fixed,
    { name: 'Tết Nguyên đán', fromDate: addDays(lunar.tet, -1), toDate: addDays(lunar.tet, 3) },
    { name: 'Giỗ Tổ Hùng Vương', fromDate: lunar.hungKings, toDate: lunar.hungKings },
  ].sort((a, b) => a.fromDate.localeCompare(b.fromDate));
}
