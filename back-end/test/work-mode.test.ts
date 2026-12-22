import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { findTypeByCode, findType, updateType } from '../src/modules/lvo/models/leave.repo.ts';
import { setClock } from '../src/shared/clock.ts';
import { saveSetting } from '../src/shared/settings.ts';
import { actorOf, boot, closeDb, expectCode, orgFixture, SYSTEM_HR } from './helpers.ts';

// Chế độ làm việc Tại văn phòng / Từ xa / Hybrid (chủ dự án chốt 17/12/2026).
let c: Awaited<ReturnType<typeof boot>>;
let f: Awaited<ReturnType<typeof orgFixture>>;
let remote: { id: number };
let hybrid: { id: number };
let partTime: { id: number };
let wfh: number;

const att = () => c.modules.att.services;
const lvo = () => c.modules.lvo.services;

const OFFICE = { lat: 21.0285, lng: 105.8542, accuracy: 20 };
const HOME = { lat: 21.2, lng: 105.6, accuracy: 20 };

const staff = () => actorOf('staff@test.vn');
const manager = () => actorOf('manager@test.vn');
const hr = () => actorOf('hr@test.vn');

const punch = async (email: string, position = HOME, ip = '203.0.113.9') => att().punchService.webPunch(await actorOf(email), ip, position);
const results = async (employeeId: number, date: string) => (await att().timesheet.dayDetail(await hr(), employeeId, date)).shifts;
const wfhInput = (date: string) => ({ typeId: wfh, fromDate: date, toDate: date, firstSession: 'ALL' as const, lastSession: 'ALL' as const, reason: 'Làm ở nhà' });

async function approvedWfh(email: string, date: string) {
  const row = await lvo().leaves.createDefault(await actorOf(email), wfhInput(date));
  await lvo().leaves.approve(await manager(), row.id);
  return row;
}

async function day(date: string, employeeId: number) {
  setClock(`${date} 19:00:00`);
  await att().processing.processDay(employeeId, date);
  const sheet = (await att().timesheet.list(await hr(), { from: date, to: date })).find((r) => r.employeeId === employeeId)!;
  return { shifts: await results(employeeId, date), sheet };
}

before(async () => {
  setClock('2026-11-02 09:00:00');
  c = await boot();
  f = await orgFixture(c);
  const under = { managerId: f.manager.id };
  remote = await f.person('remote@test.vn', 'EMPLOYEE', { ...under, workMode: 'REMOTE' });
  hybrid = await f.person('hybrid@test.vn', 'EMPLOYEE', { ...under, workMode: 'HYBRID' });
  partTime = await f.person('part@test.vn', 'EMPLOYEE', { ...under, workType: 'PART_TIME' });
  wfh = (await findTypeByCode('WFH'))!.id;
  await lvo().locations.create(SYSTEM_HR, { name: 'Văn phòng chính', address: '1 Tràng Tiền, Hà Nội', lat: OFFICE.lat, lng: OFFICE.lng, radius: 150, forAttendance: true });
  await att().scheduleService.generateFixed(null, '2026-11-02', '2026-11-30');
});

after(async () => {
  setClock(null);
  await closeDb();
});

test('người tại văn phòng phải đứng trong bán kính; người Từ xa chấm ở đâu cũng được, không xét IP', async () => {
  setClock('2026-11-03 08:00:00');
  await saveSetting('att.ip_allow', ['192.168.1.0/24']);
  await expectCode('MSG-ATT-02', () => punch('staff@test.vn'));
  assert.equal((await punch('remote@test.vn')).place, 'Online');
  await saveSetting('att.ip_allow', []);
  await expectCode('MSG-LVO-05', () => punch('staff@test.vn'));
  setClock('2026-11-03 12:00:00');
  // Đang ở công ty thì vẫn ghi tên địa điểm.
  assert.equal((await punch('remote@test.vn', OFFICE)).place, 'Văn phòng chính');
});

test('Hybrid chấm Online không cần đơn; công ty tắt thì chấm như người tại văn phòng', async () => {
  setClock('2026-11-04 08:00:00');
  assert.equal((await punch('hybrid@test.vn')).place, 'Online');
  await saveSetting('att.hybrid_online', false);
  setClock('2026-11-04 12:00:00');
  await expectCode('MSG-LVO-05', () => punch('hybrid@test.vn'));
  await expectCode('MSG-LVO-05', () => punch('remote@test.vn').then(() => punch('hybrid@test.vn')));
  await saveSetting('att.hybrid_online', true);
});

test('công ty dùng máy chấm công: người văn phòng chấm máy, người Từ xa vẫn chấm trên ứng dụng', async () => {
  setClock('2026-11-05 08:00:00');
  await saveSetting('core.attendance_mode', 'DEVICE');
  await expectCode('VALIDATION', () => punch('staff@test.vn', OFFICE));
  assert.equal((await punch('remote@test.vn')).place, 'Online');
  assert.deepEqual(await att().punchService.profile(f.staff.id), { app: false, alwaysOnline: false, otMakeup: false });
  assert.deepEqual(await att().punchService.profile(remote.id), { app: true, alwaysOnline: true, otMakeup: false });
  await saveSetting('core.attendance_mode', 'SYSTEM');
});

test('người đã chấm Online không tạo đơn Làm việc từ xa, kể cả HR tạo hộ', async () => {
  setClock('2026-11-06 09:00:00');
  await expectCode('VALIDATION', async () => lvo().leaves.createDefault(await actorOf('remote@test.vn'), wfhInput('2026-11-12')));
  await expectCode('VALIDATION', async () => lvo().leaves.createDefault(await actorOf('hybrid@test.vn'), wfhInput('2026-11-12')));
  await expectCode('VALIDATION', async () => lvo().leaves.createDefault(await hr(), wfhInput('2026-11-12'), { employeeId: remote.id }));
  await saveSetting('att.hybrid_online', false);
  const row = await lvo().leaves.createDefault(await actorOf('hybrid@test.vn'), wfhInput('2026-11-12'));
  assert.equal(row.status, 'PENDING');
  await saveSetting('att.hybrid_online', true);
});

test('đơn WFH được duyệt: được chấm Online hôm đó và phải chấm mới có công', async () => {
  const date = '2026-11-09';
  await approvedWfh('staff@test.vn', date);

  setClock(`${date} 07:55:00`);
  const today = await att().timesheet.myToday(await staff());
  assert.deepEqual([today.online, today.webPunch, today.required > 0], [true, true, true]);
  for (const time of ['07:55', '12:00', '13:00', '17:05']) {
    setClock(`${date} ${time}:00`);
    assert.equal((await punch('staff@test.vn')).place, 'Online');
  }
  const { shifts, sheet } = await day(date, f.staff.id);
  assert.deepEqual(shifts.map((s) => [s.status, s.workValue, s.leaveCode]), [['FULL', 0.5, 'WFH'], ['FULL', 0.5, 'WFH']]);
  assert.deepEqual([sheet.worked, sheet.leaveByCode.WFH, sheet.absent], [1, 1, 0]);

  setClock('2026-11-10 08:00:00');
  await expectCode('MSG-LVO-05', () => punch('staff@test.vn'));
});

test('đơn WFH được duyệt mà không chấm thì vắng, không ghi công WFH', async () => {
  const date = '2026-11-16';
  setClock('2026-11-10 09:00:00');
  await approvedWfh('staff@test.vn', date);
  const { shifts, sheet } = await day(date, f.staff.id);
  assert.deepEqual(shifts.map((s) => [s.status, s.workValue]), [['ABSENT', 0], ['ABSENT', 0]]);
  assert.deepEqual([sheet.worked, sheet.absentValue, sheet.leaveByCode.WFH], [0, 1, undefined]);
});

test('bán thời gian làm WFH có chấm công thì vẫn tính ca', async () => {
  const date = '2026-11-17';
  setClock('2026-11-10 09:00:00');
  await approvedWfh('part@test.vn', date);
  for (const time of ['07:55', '12:00', '13:00', '17:05']) {
    setClock(`${date} ${time}:00`);
    await punch('part@test.vn');
  }
  const { sheet } = await day(date, partTime.id);
  assert.equal(sheet.workedShifts, 2);
});

test('công ty tắt "Duyệt xong vẫn phải chấm công": đơn mới đủ công không cần chấm, đơn đã tạo giữ cách tính cũ', async () => {
  setClock('2026-11-10 09:00:00');
  await approvedWfh('staff@test.vn', '2026-11-18');
  const { id: _id, ...type } = (await findType(wfh))!;
  await updateType(wfh, { ...type, requirePunch: false });
  await approvedWfh('staff@test.vn', '2026-11-19');

  assert.deepEqual((await day('2026-11-18', f.staff.id)).shifts.map((s) => s.status), ['ABSENT', 'ABSENT']);
  assert.deepEqual((await day('2026-11-19', f.staff.id)).shifts.map((s) => [s.status, s.workValue]), [['FULL', 0.5], ['FULL', 0.5]]);
  await updateType(wfh, { requirePunch: true });
});

test('hồ sơ lưu chế độ làm việc, mặc định Tại văn phòng', async () => {
  const actor = await hr();
  const { employees } = c.modules.core.services;
  assert.equal(((await employees.detail(actor, f.staff.id)) as { workMode?: string }).workMode, 'OFFICE');
  assert.equal(((await employees.detail(actor, hybrid.id)) as { workMode?: string }).workMode, 'HYBRID');
});
