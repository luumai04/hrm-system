import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { eq } from 'drizzle-orm';
import { setClock } from '../src/shared/clock.ts';
import { db } from '../src/shared/db.ts';
import { saveSetting } from '../src/shared/settings.ts';
import { employees, type WorkType } from '../src/modules/core/models/schema.ts';
import { evaluateShift, type PunchLike, type ShiftContext, type ShiftTimes } from '../src/modules/att/models/policy.ts';
import { overloadAlerts } from '../src/modules/home/models/policy.ts';
import { actorOf, boot, closeDb, expectCode, orgFixture, SYSTEM_HR, sendOt } from './helpers.ts';

// Hình thức làm việc Toàn thời gian / Bán thời gian (chủ dự án chốt 13/12/2026).
let c: Awaited<ReturnType<typeof boot>>;
let f: Awaited<ReturnType<typeof orgFixture>>;
let partTimer: { id: number };
const att = () => c.modules.att.services;
const lvo = () => c.modules.lvo.services;
const OFFICE = { lat: 21.0285, lng: 105.8542, accuracy: 20 };

before(async () => {
  setClock('2026-11-02 09:00:00');
  c = await boot();
  f = await orgFixture(c);
  await lvo().locations.create(SYSTEM_HR, { name: 'Văn phòng chính', address: '1 Tràng Tiền, Hà Nội', lat: OFFICE.lat, lng: OFFICE.lng, radius: 150, forAttendance: true });
  partTimer = await f.person('pt@test.vn', 'EMPLOYEE', { managerId: f.manager.id, workType: 'PART_TIME' });
});
after(async () => {
  setClock(null);
  await closeDb();
});

const hr = () => actorOf('hr@test.vn');
const pt = () => actorOf('pt@test.vn');
const setWorkType = (id: number, workType: WorkType) => db().update(employees).set({ workType }).where(eq(employees.id, id));

async function punchAt(date: string, times: string[]) {
  const actor = await pt();
  for (const time of times) {
    setClock(`${date} ${time}:00`);
    await att().punchService.webPunch(actor, '10.0.0.5', OFFICE);
  }
}

const morning: ShiftTimes = { code: 'S', startTime: '08:00', endTime: '12:00', breakStart: null, breakEnd: null, workValue: 0.5, flexMinutes: 5, earlyWindow: 60, lateWindow: 30, checkInCount: 1, checkOutCount: 1 };
const punch = (time: string): PunchLike => ({ at: `2026-11-04 ${time}:00`, source: 'WEB', kind: null });
const ctx: ShiftContext = { holiday: false, absences: [], onsite: false, deductByMinutes: true };

test('Bán thời gian: ngày lễ không phủ công, có chấm thì tính như ngày thường; không trừ công đi muộn', () => {
  const holiday = { ...ctx, holiday: true, partTime: true };
  assert.deepEqual([evaluateShift(morning, [], holiday).status, evaluateShift(morning, [], holiday).workValue], ['HOLIDAY', 0]);
  assert.deepEqual([evaluateShift(morning, [punch('08:00'), punch('12:00')], holiday).status, evaluateShift(morning, [punch('08:00'), punch('12:00')], holiday).workValue], ['FULL', 0.5]);
  assert.equal(evaluateShift(morning, [], { ...ctx, holiday: true }).workValue, 0.5);
  const late = [punch('08:40'), punch('12:00')];
  assert.equal(evaluateShift(morning, late, { ...ctx, partTime: true }).workValue, 0.5);
  assert.equal(evaluateShift(morning, late, { ...ctx, partTime: true }).lateMinutes, 40);
  assert.ok(evaluateShift(morning, late, ctx).workValue < 0.5);
});

test('Bảng công bán thời gian tính theo ca có chấm công: ca chuẩn bỏ ngày lễ, nghỉ và vắng là 0 ca, công không cộng vào dòng tổng', async () => {
  await att().calendar.createPeriod(SYSTEM_HR, { name: 'Lễ thử', type: 'HOLIDAY', fromDate: '2026-11-11', toDate: '2026-11-11', note: null });
  await punchAt('2026-11-09', ['08:00', '12:00']);
  await punchAt('2026-11-10', ['08:30', '12:00', '13:00', '17:00']);
  setClock('2026-11-12 09:00:00');
  for (const date of ['2026-11-09', '2026-11-10', '2026-11-11']) await att().processing.processDay(partTimer.id, date);

  const holiday = (await att().timesheet.dayDetail(await hr(), partTimer.id, '2026-11-11')).shifts;
  assert.deepEqual(holiday.map((s) => [s.status, s.workValue]), [['HOLIDAY', 0], ['HOLIDAY', 0]]);

  const range = { from: '2026-11-09', to: '2026-11-11' };
  const [row] = await att().timesheet.list(await hr(), { ...range, workType: 'PART_TIME' });
  assert.equal(row.employeeId, partTimer.id);
  assert.deepEqual([row.standardShifts, row.workedShifts, row.standard, row.actual, row.lateCount, row.absent], [4, 3, 0, 0, 1, 1]);
  const full = await att().timesheet.list(await hr(), { ...range, workType: 'FULL_TIME' });
  assert.ok(full.every((r) => r.workType === 'FULL_TIME' && r.standardShifts === 0) && full.some((r) => r.standard > 0));

  const matrix = await att().timesheet.matrix(await hr(), { ...range, workType: 'PART_TIME' });
  assert.deepEqual(Object.values(matrix.rows[0].cells).map((cell) => [cell.workValue, cell.unit]), [[1, 'SHIFT'], [2, 'SHIFT'], [0, 'SHIFT']]);
});

test('Bán thời gian không có phép năm; chuyển sang bán thời gian thì khóa số dư, chuyển lại thì cấp từ tháng sau', async () => {
  const annual = (await lvo().leaves.types()).find((t) => t.code === 'P')!.id;
  const input = { typeId: annual, fromDate: '2026-11-16', toDate: '2026-11-16', firstSession: 'ALL' as const, lastSession: 'ALL' as const, reason: 'Việc gia đình' };
  await expectCode('VALIDATION', async () => lvo().leaves.createDefault(await pt(), input));
  assert.equal((await lvo().balance.ensureBalance(partTimer.id, 2026)).yearTotal, 0);

  await saveSetting('lvo.grant_method', 'MONTHLY');
  const staff = f.staff.id;
  await lvo().balance.accrue(staff, 2026, 5);
  assert.equal((await lvo().balance.ensureBalance(staff, 2026)).granted, 5);
  await setWorkType(staff, 'PART_TIME');
  await lvo().balance.accrue(staff, 2026, 8);
  assert.equal((await lvo().balance.ensureBalance(staff, 2026)).granted, 5);
  await expectCode('VALIDATION', async () => lvo().leaves.createDefault(await actorOf('staff@test.vn'), input));
  await setWorkType(staff, 'FULL_TIME');
  await lvo().balance.accrue(staff, 2026, 10);
  // Tháng 9 đến 12 là 4 ngày, đã qua tháng 9, 10 nên cấp thêm 2 ngày; cả năm 5 + 4.
  const after = await lvo().balance.ensureBalance(staff, 2026);
  assert.deepEqual([after.granted, after.yearTotal], [7, 9]);
});

test('Giới hạn giờ làm thêm tháng riêng cho bán thời gian', async () => {
  setClock('2026-11-12 09:00:00');
  await saveSetting('att.ot_limit_month_part', 1);
  await expectCode('MSG-ATT-04', async () => sendOt(c, await pt(), { date: '2026-11-12', startTime: '17:30', endTime: '19:30', reason: 'Kiểm kê' }));
  assert.equal((await att().ot.limitsOf(partTimer.id)).month, 1);
  assert.equal((await att().ot.limitsOf(f.staff.id)).month, 40);

  const alerts = overloadAlerts({
    employeeIds: [1, 2],
    today: '2026-11-12',
    otMonth: new Map([[1, 120], [2, 120]]),
    otYear: new Map(),
    limits: { month: 40, year: 200, percent: 80 },
    partTime: new Set([2]),
    partLimits: { month: 2, year: 200, percent: 80 },
    workedDates: new Map(),
    streakDays: 0,
    carry: [],
  });
  assert.deepEqual(alerts.map((a) => a.employeeId), [2]);
});
