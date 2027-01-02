import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { OT_STRATEGIES, type ShiftTimes } from '../src/modules/att/models/policy.ts';
import type { StatusChange } from '../src/modules/core/services/employee.service.ts';
import { setClock } from '../src/shared/clock.ts';
import { updateSettings } from '../src/shared/settings.ts';
import { actorOf, boot, closeDb, expectCode, orgFixture, sendLateEarly, sendOt, SYSTEM_HR } from './helpers.ts';

// Chấm công khớp nhau giữa các màn hình (chủ dự án chốt 02/01/2027).
let c: Awaited<ReturnType<typeof boot>>;
let f: Awaited<ReturnType<typeof orgFixture>>;
const core = () => c.modules.core.services;
const att = () => c.modules.att.services;
const lvo = () => c.modules.lvo.services;
const hr = () => actorOf('hr@test.vn');
const status = (id: number, change: StatusChange) => core().employees.changeStatus(SYSTEM_HR, id, change);
const member = (email: string) => f.person(email, 'EMPLOYEE', { managerId: f.manager.id });
const leaveOn = async (employeeId: number, code: string, date: string, session: 'ALL' | 'AM' = 'ALL') => {
  const typeId = (await lvo().leaves.types()).find((t) => t.code === code)!.id;
  return lvo().leaves.createDefault(await hr(), { typeId, fromDate: date, toDate: date, firstSession: session, lastSession: session, reason: 'Việc riêng' }, { employeeId, autoApprove: true });
};
const evening = (date: string) => ({ date, startTime: '18:00', endTime: '20:00', reason: 'Gấp việc' });

before(async () => {
  setClock('2026-11-02 09:00:00');
  c = await boot();
  f = await orgFixture(c);
  await lvo().balance.runDailyJobs();
});
after(async () => {
  setClock(null);
  await closeDb();
});

test('Lịch từng ngày hiện số giờ làm thêm HR đã sửa, khớp bảng công', async () => {
  const person = await member('sua@test.vn');
  setClock('2026-11-04 09:00:00');
  await att().timesheet.editCell(await hr(), { employeeId: person.id, date: '2026-11-03', field: 'OT', value: 2.5, reason: 'Quên đơn' });
  const [day] = await att().timesheet.calendarView(await hr(), person.id, '2026-11-03', '2026-11-03');
  const row = (await att().timesheet.list(await hr(), { from: '2026-11-03', to: '2026-11-03' })).find((r) => r.employeeId === person.id)!;
  assert.deepEqual([day.otHours, row.ot.WORKDAY], [2.5, 2.5]);
  setClock('2026-11-02 09:00:00');
});

test('Chốt kỳ công đếm cả đơn đi muộn, về sớm còn chờ', async () => {
  await member('muon@test.vn');
  const me = await actorOf('muon@test.vn');
  const period = await att().periods.ensurePeriod('2026-11-03');
  const before = (await att().periods.preview(period.id)).pending.lateEarly;
  const shift = (await att().shiftService.listShifts()).find((s) => s.startTime === '08:00')!;
  await sendLateEarly(c, me, { date: '2026-11-03', shiftId: shift.id, kind: 'LATE', minutes: 30, reason: 'Khám bệnh' });
  assert.deepEqual([before, (await att().periods.preview(period.id)).pending.lateEarly], [0, 1]);
});

test('Làm thêm ngày lễ không tính giờ nghỉ giữa hai ca và giờ nghỉ trong ca', () => {
  const base = { code: 'X', breakStart: null, breakEnd: null, workValue: 0.5, flexMinutes: 0, earlyWindow: 30, lateWindow: 30, checkInCount: 1, checkOutCount: 1 };
  const halves = [{ ...base, startTime: '08:00', endTime: '12:00' }, { ...base, startTime: '13:00', endTime: '17:00' }] as ShiftTimes[];
  const full = [{ ...base, startTime: '08:00', endTime: '17:00', breakStart: '12:00', breakEnd: '13:00' }] as ShiftTimes[];
  const at = (time: string) => ({ at: `2026-09-02 ${time}:00`, source: 'GPS' as const, kind: null });
  const run = (shifts: ShiftTimes[], startTime: string, endTime: string, strategy: keyof typeof OT_STRATEGIES = 'PRE_APPROVED') =>
    OT_STRATEGIES[strategy]({ holiday: true, shifts, approved: [{ id: 1, startTime, endTime }], punches: [at('08:00'), at(endTime)], roundStep: 15, minMinutes: 30 })[0].minutes;
  assert.deepEqual([run(halves, '08:00', '17:00'), run(full, '08:00', '17:00')], [480, 480]);
  assert.deepEqual([run(halves, '08:00', '12:00'), run(halves, '10:00', '12:30'), run(halves, '08:00', '20:00')], [240, 120, 660]);
  assert.equal(run(full, '08:00', '17:00', 'PRESENCE'), 480);
});

test('Không tạo được đơn làm thêm vào ngày nghỉ phép cả ngày hoặc đang tạm nghỉ; nghỉ nửa ngày thì được', async () => {
  const person = await member('nghi@test.vn');
  const me = await actorOf('nghi@test.vn');
  await leaveOn(person.id, 'KL', '2026-11-10');
  await leaveOn(person.id, 'KL', '2026-11-11', 'AM');
  await expectCode('MSG-ATT-04', () => sendOt(c, me, evening('2026-11-10')));
  assert.equal((await sendOt(c, me, evening('2026-11-11'))).length, 1);
  await status(person.id, { action: 'SUSPEND', from: '2026-11-17', to: '2026-11-20', reason: 'Việc riêng' });
  await expectCode('MSG-ATT-04', () => sendOt(c, me, evening('2026-11-18')));
});

test('Ngày lễ trùng ngày nghỉ hằng tuần: báo ngày nghỉ bù còn thiếu, một lần bấm thêm đủ', async () => {
  await att().calendar.initYear(SYSTEM_HR, 2027);
  const dates = async () => (await att().calendar.view(2027)).compensations.map((p) => [p.fromDate, p.toDate]);
  // Tết 05–09/02 trùng thứ Bảy, Chủ nhật 06–07/02; 01/05 là thứ Bảy.
  assert.deepEqual(await dates(), [['2027-02-10', '2027-02-11'], ['2027-05-03', '2027-05-03']]);
  // HR đã tự thêm một ngày thì chỉ còn báo phần thiếu.
  const own = await att().calendar.createPeriod(SYSTEM_HR, { name: 'Nghỉ bù Tết', type: 'SPECIAL_OFF', fromDate: '2027-02-10', toDate: '2027-02-10', note: null });
  assert.deepEqual(await dates(), [['2027-02-11', '2027-02-11'], ['2027-05-03', '2027-05-03']]);
  await att().calendar.deletePeriod(SYSTEM_HR, own.id);
  await att().calendar.addCompensations(SYSTEM_HR, 2027);
  assert.deepEqual(await dates(), []);
  const added = (await att().calendar.view(2027)).periods.filter((p) => p.type === 'SPECIAL_OFF');
  assert.deepEqual(added.map((p) => p.name), ['Nghỉ bù Tết Nguyên đán', 'Nghỉ bù Giải phóng miền Nam, Quốc tế Lao động']);
  await expectCode('VALIDATION', () => att().calendar.addCompensations(SYSTEM_HR, 2027));
});

test('Giới hạn giờ làm thêm tối thiểu 1 giờ', async () => {
  for (const key of ['workday', 'offday', 'month', 'year', 'month_part', 'year_part']) {
    await assert.rejects(updateSettings(SYSTEM_HR, 'att', { [`att.ot_limit_${key}`]: 0 }), key);
  }
});

test('Ghi nghỉ việc lùi vào kỳ công đã chốt bị chặn; ngày cuối của kỳ đã chốt thì được', async () => {
  const [early, last] = [await member('lui@test.vn'), await member('cuoi@test.vn')];
  const resign = (date: string): StatusChange => ({ action: 'RESIGN', date, reason: 'Chuyển việc', headReplacementId: null, managerReplacementId: null });
  setClock('2026-12-03 09:00:00');
  await att().periods.close(await hr(), (await att().periods.ensurePeriod('2026-11-02')).id);
  await expectCode('MSG-CORE-08', () => status(early.id, resign('2026-11-20')));
  await status(last.id, resign('2026-11-30'));
  assert.equal((await core().employees.detail(await hr(), last.id)).status, 'RESIGNED');
});
