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

// Loại hình Toàn thời gian / Bán thời gian (chốt 13/12/2026); từ 30/12/2026 bán thời gian có phép năm và công lễ như toàn thời gian.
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

test('Bán thời gian: ngày lễ được phủ công như toàn thời gian; không trừ công đi muộn', () => {
  const holiday = evaluateShift(morning, [], { ...ctx, holiday: true, partTime: true });
  assert.deepEqual([holiday.status, holiday.workValue], ['HOLIDAY', 0.5]);
  const late = [punch('08:40'), punch('12:00')];
  assert.equal(evaluateShift(morning, late, { ...ctx, partTime: true }).workValue, 0.5);
  assert.equal(evaluateShift(morning, late, { ...ctx, partTime: true }).lateMinutes, 40);
  assert.ok(evaluateShift(morning, late, ctx).workValue < 0.5);
});

test('Bảng công bán thời gian tính theo ca: ca đi làm và ca ngày lễ là 1 ca, vắng là 0 ca, công không cộng vào dòng tổng', async () => {
  await att().calendar.createPeriod(SYSTEM_HR, { name: 'Lễ thử', type: 'HOLIDAY', fromDate: '2026-11-11', toDate: '2026-11-11', note: null });
  await punchAt('2026-11-09', ['08:00', '12:00']);
  await punchAt('2026-11-10', ['08:30', '12:00', '13:00', '17:00']);
  setClock('2026-11-12 09:00:00');
  for (const date of ['2026-11-09', '2026-11-10', '2026-11-11']) await att().processing.processDay(partTimer.id, date);

  const holiday = (await att().timesheet.dayDetail(await hr(), partTimer.id, '2026-11-11')).shifts;
  assert.deepEqual(holiday.map((s) => [s.status, s.workValue]), [['HOLIDAY', 0.5], ['HOLIDAY', 0.5]]);

  const range = { from: '2026-11-09', to: '2026-11-11' };
  const [row] = await att().timesheet.list(await hr(), { ...range, workType: 'PART_TIME' });
  assert.equal(row.employeeId, partTimer.id);
  assert.deepEqual([row.standardShifts, row.workedShifts, row.standard, row.actual, row.lateCount, row.absent], [6, 5, 0, 0, 1, 1]);
  const full = await att().timesheet.list(await hr(), { ...range, workType: 'FULL_TIME' });
  assert.ok(full.every((r) => r.workType === 'FULL_TIME' && r.standardShifts === 0) && full.some((r) => r.standard > 0));

  const matrix = await att().timesheet.matrix(await hr(), { ...range, workType: 'PART_TIME' });
  assert.deepEqual(Object.values(matrix.rows[0].cells).map((cell) => [cell.workValue, cell.unit]), [[1, 'SHIFT'], [2, 'SHIFT'], [2, 'SHIFT']]);
});

test('Bán thời gian có phép năm như toàn thời gian; mỗi ngày nghỉ là một ngày có ca, kể cả ca cuối tuần, nghỉ có lương được tính ca', async () => {
  setClock('2026-11-12 09:00:00');
  await lvo().balance.runDailyJobs();
  const balance = await lvo().balance.ensureBalance(partTimer.id, 2026);
  assert.deepEqual([balance.yearTotal, balance.granted], [12, 11]);
  const [shift] = await att().shiftService.listShifts();
  // Thứ 7 21/11 có ca, Chủ nhật 22/11 không có ca.
  await att().scheduleService.editDay(await hr(), { employeeId: partTimer.id, date: '2026-11-21', shiftIds: [shift.id], reason: 'Ca cuối tuần' });
  const annual = (await lvo().leaves.types()).find((t) => t.code === 'P')!.id;
  const request = await lvo().leaves.createDefault(await pt(), { typeId: annual, fromDate: '2026-11-20', toDate: '2026-11-22', firstSession: 'ALL', lastSession: 'ALL', reason: 'Việc gia đình' });
  assert.equal(request.days, 2);
  await lvo().leaves.approve(await actorOf('manager@test.vn'), request.id);
  setClock('2026-11-23 09:00:00');
  await att().processing.processDays(partTimer.id, ['2026-11-20', '2026-11-21']);
  const [row] = await att().timesheet.list(await hr(), { from: '2026-11-20', to: '2026-11-22', workType: 'PART_TIME' });
  assert.deepEqual([row.standardShifts, row.workedShifts], [3, 3]);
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
