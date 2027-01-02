import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  dedupePunches,
  defaultHolidays,
  evaluateShift,
  findOverlap,
  ipAllowed,
  OT_STRATEGIES,
  periodRange,
  requiredPunches,
  type PunchLike,
  type ShiftContext,
  type ShiftTimes,
} from '../src/modules/att/models/policy.ts';

const morning: ShiftTimes = { code: 'S', startTime: '08:00', endTime: '12:00', breakStart: null, breakEnd: null, workValue: 0.5, flexMinutes: 5, earlyWindow: 60, lateWindow: 30, checkInCount: 1, checkOutCount: 1 };
const afternoon: ShiftTimes = { ...morning, code: 'C', startTime: '13:00', endTime: '17:00', earlyWindow: 30, lateWindow: 60 };
const ctx: ShiftContext = { holiday: false, absences: [], onsite: false, deductByMinutes: true };
const punch = (time: string, source: PunchLike['source'] = 'WEB', kind: PunchLike['kind'] = null): PunchLike => ({ at: `2026-10-30 ${time}:00`, source, kind });
const pick = (r: ReturnType<typeof evaluateShift>) => [r.status, r.checkIn, r.checkOut, r.workValue];

test('Số lần chấm: ca chỉ cần giờ vào hoặc chỉ cần giờ ra thì mọi lượt thuộc chiều đó', () => {
  const inOnly = { ...morning, checkOutCount: 0 };
  const outOnly = { ...afternoon, checkInCount: 0 };
  assert.deepEqual(pick(evaluateShift(inOnly, [punch('07:55')], ctx)), ['FULL', '07:55', null, 0.5]);
  assert.deepEqual(pick(evaluateShift(outOnly, [punch('17:03')], ctx)), ['FULL', null, '17:03', 0.5]);
  const late = evaluateShift(inOnly, [punch('11:00')], ctx);
  assert.deepEqual([late.status, late.checkIn, late.lateMinutes], ['LATE', '11:00', 180]);
  const early = evaluateShift(outOnly, [punch('13:10')], ctx);
  assert.deepEqual([early.status, early.checkOut, early.earlyMinutes], ['EARLY', '13:10', 230]);
  assert.equal(evaluateShift(inOnly, [], ctx).status, 'ABSENT');
  assert.equal(evaluateShift(outOnly, [], ctx).status, 'ABSENT');
});

test('Số lần chấm: 2 ca nhưng chỉ chấm đầu và cuối ngày vẫn đủ 1 công', () => {
  const punches = [punch('07:58'), punch('17:02')];
  const results = [evaluateShift({ ...morning, checkOutCount: 0 }, punches, ctx), evaluateShift({ ...afternoon, checkInCount: 0 }, punches, ctx)];
  assert.deepEqual(results.map((r) => r.status), ['FULL', 'FULL']);
  assert.equal(results[0].workValue + results[1].workValue, 1);
});

test('Số lần chấm: ca 2 vào 2 ra phải đủ 4 lượt, thiếu lượt nào báo đúng lượt đó', () => {
  const allDay: ShiftTimes = { ...morning, endTime: '17:00', breakStart: '12:00', breakEnd: '13:00', workValue: 1, lateWindow: 60, checkInCount: 2, checkOutCount: 2 };
  const times = ['08:00', '12:00', '13:00', '17:00'];
  const statusAfter = (count: number) => evaluateShift(allDay, times.slice(0, count).map((t) => punch(t)), ctx);
  assert.deepEqual([0, 1, 2, 3, 4].map((n) => statusAfter(n).status), ['ABSENT', 'MISSING_OUT', 'MISSING_IN', 'MISSING_OUT', 'FULL']);
  assert.equal(statusAfter(3).workValue, 0);
  assert.equal(statusAfter(4).workValue, 1);
  assert.equal(evaluateShift(allDay, [punch('16:50')], ctx).status, 'MISSING_IN');
  const adjusted = evaluateShift(allDay, [punch('08:00'), punch('17:00'), punch('08:00', 'ADJUST', 'IN')], ctx);
  assert.deepEqual([adjusted.status, adjusted.adjusted], ['FULL', true]);
});

test('Số lần chấm: chiều đặt 0 lần thì lượt điều chỉnh của chiều đó không tính', () => {
  const inOnly = { ...morning, checkOutCount: 0 };
  const result = evaluateShift(inOnly, [punch('08:00'), punch('09:00', 'ADJUST', 'OUT')], ctx);
  assert.deepEqual(pick(result), ['FULL', '08:00', null, 0.5]);
});

test('Số lượt cần chấm: ngày Lễ không cần, ca đã có đơn nghỉ không tính', () => {
  const shifts = [morning, { ...afternoon, checkInCount: 2 }];
  assert.equal(requiredPunches(shifts, false, []), 5);
  assert.equal(requiredPunches(shifts, true, []), 0);
  assert.equal(requiredPunches(shifts, false, [{ session: 'PM', paid: true, work: false, code: 'P' }]), 2);
  assert.equal(requiredPunches(shifts, false, [{ session: 'ALL', paid: true, work: false, code: 'P' }]), 0);
});

test('BR-ATT-12: ví dụ trong spec, ca chiều đi muộn 24/240 phút được 0,45 công', () => {
  const result = evaluateShift(afternoon, [punch('13:24'), punch('17:00')], ctx);
  assert.equal(result.lateMinutes, 24);
  assert.equal(result.workValue, 0.45);
  assert.equal(result.status, 'LATE');
  const full = evaluateShift(morning, [punch('07:55'), punch('12:01')], ctx);
  assert.equal(full.workValue + result.workValue, 0.95);
});

test('BR-ATT-12: muộn trong thời gian linh hoạt ghi 0, tắt trừ công thì giữ định mức', () => {
  assert.equal(evaluateShift(morning, [punch('08:05'), punch('12:00')], ctx).status, 'FULL');
  const late = evaluateShift(morning, [punch('08:06'), punch('12:00')], ctx);
  assert.equal(late.lateMinutes, 6);
  assert.equal(evaluateShift(morning, [punch('08:30'), punch('12:00')], { ...ctx, deductByMinutes: false }).workValue, 0.5);
});

test('BR-ATT-11: một lượt trước điểm giữa là giờ vào, từ điểm giữa là giờ ra, thiếu lượt 0 công', () => {
  const onlyIn = evaluateShift(morning, [punch('08:00')], ctx);
  assert.deepEqual([onlyIn.status, onlyIn.workValue, onlyIn.checkIn], ['MISSING_OUT', 0, '08:00']);
  const onlyOut = evaluateShift(morning, [punch('10:00')], ctx);
  assert.deepEqual([onlyOut.status, onlyOut.checkOut], ['MISSING_IN', '10:00']);
  assert.equal(evaluateShift(morning, [], ctx).status, 'ABSENT');
});

test('BR-ATT-11: lượt ngoài cửa sổ không tính, lượt Điều chỉnh thay giờ tương ứng', () => {
  assert.equal(evaluateShift(morning, [punch('06:30'), punch('13:00')], ctx).status, 'ABSENT');
  const adjusted = evaluateShift(morning, [punch('08:00'), punch('11:58', 'ADJUST', 'OUT')], ctx);
  assert.deepEqual([adjusted.status, adjusted.adjusted, adjusted.checkOut], ['FULL', true, '11:58']);
});

test('BR-ATT-13: ngày Lễ đủ công không cần chấm; nghỉ có lương đủ công, không lương 0 công; nửa ngày chỉ phủ buổi đó', () => {
  assert.deepEqual([evaluateShift(morning, [], { ...ctx, holiday: true }).status, evaluateShift(morning, [], { ...ctx, holiday: true }).workValue], ['HOLIDAY', 0.5]);
  const paid = { ...ctx, absences: [{ session: 'ALL' as const, paid: true, work: false, code: 'P' }] };
  assert.deepEqual([evaluateShift(afternoon, [], paid).status, evaluateShift(afternoon, [], paid).workValue], ['LEAVE', 0.5]);
  const unpaid = { ...ctx, absences: [{ session: 'ALL' as const, paid: false, work: false, code: 'KL' }] };
  assert.equal(evaluateShift(morning, [], unpaid).workValue, 0);
  const morningOff = { ...ctx, absences: [{ session: 'AM' as const, paid: true, work: false, code: 'P' }] };
  assert.equal(evaluateShift(morning, [], morningOff).status, 'LEAVE');
  assert.equal(evaluateShift(afternoon, [], morningOff).status, 'ABSENT');
});

test('Đơn tính là đi làm (WFH): đủ công như đi làm, không cần chấm, hiện mã loại đơn', () => {
  const wfh = { ...ctx, absences: [{ session: 'AM' as const, paid: true, work: true, code: 'WFH' }] };
  const r = evaluateShift(morning, [], wfh);
  assert.deepEqual([r.status, r.workValue, r.leaveCode], ['FULL', 0.5, 'WFH']);
  assert.equal(evaluateShift(afternoon, [], wfh).status, 'ABSENT');
});

test('BR-LVO-16: ngày đi công tác chỉ tính lượt GPS', () => {
  const onsite = { ...ctx, onsite: true };
  assert.equal(evaluateShift(morning, [punch('08:00'), punch('12:00')], onsite).status, 'ABSENT');
  assert.equal(evaluateShift(morning, [punch('08:00', 'GPS'), punch('12:00', 'GPS')], onsite).status, 'FULL');
});

test('BR-ATT-03: mẫu Hành chính với cửa sổ 60/60 mặc định bị chồng, cửa sổ 30 phút thì không', () => {
  assert.ok(findOverlap([{ ...morning, lateWindow: 60 }, { ...afternoon, earlyWindow: 60 }]));
  assert.equal(findOverlap([morning, afternoon]), null);
});

test('BR-ATT-08: khử trùng lượt chấm gần nhau', () => {
  assert.equal(dedupePunches([punch('08:00'), punch('08:01'), punch('08:03')], 2).length, 2);
});

test('BR-ATT-16: làm thêm thực tế là phần giao, làm tròn xuống, dưới tối thiểu là 0, không vượt thời lượng duyệt', () => {
  const base = { shifts: [morning, afternoon], roundStep: 15, minMinutes: 30 };
  const approved = [{ id: 1, startTime: '17:30', endTime: '19:30' }];
  const run = (last: string) => OT_STRATEGIES.PRE_APPROVED({ ...base, approved, punches: [punch('08:00'), punch(last)] })[0].minutes;
  assert.equal(run('19:12'), 90);
  assert.equal(run('17:50'), 0);
  assert.equal(run('21:00'), 120);
  assert.equal(OT_STRATEGIES.PRE_APPROVED({ ...base, approved, punches: [] })[0].minutes, 0);
});

test('BR-ATT-16: tắt duyệt trước thì làm thêm giờ là thời gian có mặt ngoài giờ ca, không tính giờ nghỉ giữa hai ca', () => {
  const actual = OT_STRATEGIES.PRESENCE({ shifts: [morning, afternoon], approved: [], roundStep: 15, minMinutes: 30, punches: [punch('08:00'), punch('18:40')] });
  assert.deepEqual(actual, [{ requestId: null, minutes: 90 }]);
});

test('Kỳ công theo ngày bắt đầu', () => {
  assert.deepEqual(periodRange('2026-10-30', 1), { start: '2026-10-01', end: '2026-10-31' });
  assert.deepEqual(periodRange('2026-10-20', 26), { start: '2026-09-26', end: '2026-10-25' });
  assert.deepEqual(periodRange('2026-12-28', 26), { start: '2026-12-26', end: '2027-01-25' });
});

test('BR-ATT-08: giới hạn IP theo địa chỉ đơn và dải', () => {
  assert.equal(ipAllowed('1.2.3.4', []), true);
  assert.equal(ipAllowed('::ffff:192.168.1.20', ['192.168.1.0/24']), true);
  assert.equal(ipAllowed('192.168.2.20', ['192.168.1.0/24', '10.0.0.1']), false);
  assert.equal(ipAllowed('10.0.0.1', ['10.0.0.1']), true);
});

test('Bộ ngày lễ mặc định có đủ 7 kỳ, Tết năm 2027 và 27/7 từ năm 2027', () => {
  const holidays = defaultHolidays(2027);
  assert.equal(holidays.length, 7);
  assert.ok(holidays.some((h) => h.fromDate === '2027-07-27'));
  assert.ok(!defaultHolidays(2026).some((h) => h.fromDate === '2026-07-27'));
  assert.ok(holidays.some((h) => h.name === 'Tết Nguyên đán' && h.fromDate === '2027-02-05'));
});

test('Đơn đi muộn, về sớm đã duyệt phủ đúng số phút; phần vượt vẫn tính, vẫn có số phút linh hoạt', () => {
  const excused = (late: number, early: number) => ({ ...ctx, excused: { late, early } });
  // Đăng ký muộn 30 phút, vào 08:24: không muộn, đủ công.
  const covered = evaluateShift(afternoon, [punch('13:24'), punch('17:00')], excused(30, 0));
  assert.deepEqual([covered.status, covered.lateMinutes, covered.workValue], ['FULL', 0, 0.5]);
  // Vào 13:34: vượt 4 phút, trong linh hoạt 5 phút nên không muộn; 13:40 vượt 10 phút thì tính 10 phút.
  assert.equal(evaluateShift(afternoon, [punch('13:34'), punch('17:00')], excused(30, 0)).lateMinutes, 0);
  const over = evaluateShift(afternoon, [punch('13:40'), punch('17:00')], excused(30, 0));
  assert.deepEqual([over.status, over.lateMinutes], ['LATE', 10]);
  // Đơn về sớm không phủ đi muộn.
  const early = evaluateShift(afternoon, [punch('13:00'), punch('16:30')], excused(0, 30));
  assert.deepEqual([early.status, early.earlyMinutes, early.workValue], ['FULL', 0, 0.5]);
  assert.equal(evaluateShift(afternoon, [punch('13:20'), punch('17:00')], excused(0, 30)).lateMinutes, 20);
});
