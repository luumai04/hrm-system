import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { findTypeByCode, findType, updateType } from '../src/modules/lvo/models/leave.repo.ts';
import { setClock } from '../src/shared/clock.ts';
import { saveSetting } from '../src/shared/settings.ts';
import { eq } from 'drizzle-orm';
import { findUserByEmail } from '../src/modules/core/index.ts';
import { db } from '../src/shared/db.ts';
import { notifications } from '../src/shared/schema.ts';
import { actorOf, boot, closeDb, expectCode, orgFixture, SYSTEM_HR } from './helpers.ts';

// Chế độ làm việc Tại văn phòng / Từ xa / Hybrid (chủ dự án chốt 17/12/2026).
let c: Awaited<ReturnType<typeof boot>>;
let f: Awaited<ReturnType<typeof orgFixture>>;
let remote: { id: number };
let hybrid: { id: number };
let partTime: { id: number };
let office: { id: number };
let wfh: number;
let unpaid: number;

const att = () => c.modules.att.services;
const titlesOf = async (email: string) => (await db().select().from(notifications).where(eq(notifications.userId, (await findUserByEmail(email))!.id))).map((n) => n.title);
const lvo = () => c.modules.lvo.services;

const OFFICE = { lat: 21.0285, lng: 105.8542, accuracy: 20 };
const HOME = { lat: 21.2, lng: 105.6, accuracy: 20 };

const staff = () => actorOf('staff@test.vn');
const manager = () => actorOf('manager@test.vn');
const hr = () => actorOf('hr@test.vn');

const punch = async (email: string, position = HOME, ip = '203.0.113.9') => att().punchService.webPunch(await actorOf(email), ip, position);
const results = async (employeeId: number, date: string) => (await att().timesheet.dayDetail(await hr(), employeeId, date)).shifts;
const wfhInput = (date: string) => ({ typeId: wfh, fromDate: date, toDate: date, firstSession: 'ALL' as const, lastSession: 'ALL' as const, reason: 'Làm ở nhà' });

// HR đặt "Hình thức chấm: Online" cho ô của một ngày trên bảng phân ca; ca của ngày giữ nguyên.
const markOnline = async (employeeId: number, date: string, online = true) => att().scheduleService.setPunchMode(await hr(), { employeeId, date, online });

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
  office = await f.person('office@test.vn', 'EMPLOYEE', under);
  wfh = (await findTypeByCode('WFH'))!.id;
  unpaid = (await findTypeByCode('KL'))!.id;
  await lvo().locations.create(SYSTEM_HR, { name: 'Văn phòng chính', address: '1 Tràng Tiền, Hà Nội', lat: OFFICE.lat, lng: OFFICE.lng, radius: 150, forAttendance: true });
  await att().scheduleService.generateFixed(null, '2026-11-02', '2027-01-31');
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

// Lịch Hybrid (chốt 25/12/2026): HR đánh dấu "Hình thức chấm: Online" trên ô bảng phân ca, hoặc nhân viên làm đơn WFH trong quỹ làm từ xa.
test('ngày đánh dấu Hình thức chấm Online thì chấm Online không cần đơn, ca của ngày giữ nguyên; ngày khác phải ở công ty', async () => {
  setClock('2026-11-04 08:00:00');
  await markOnline(hybrid.id, '2026-11-05');
  await expectCode('MSG-LVO-05', () => punch('hybrid@test.vn'));
  setClock('2026-11-05 08:00:00');
  assert.equal((await punch('hybrid@test.vn')).place, 'Online');
  assert.equal((await att().scheduleService.effectiveShifts(hybrid.id, '2026-11-05')).length, 2);
  // Ngày khác vẫn phải làm đơn WFH nên không phải người "luôn Online".
  assert.deepEqual(await att().punchService.profile(hybrid.id), { app: true, alwaysOnline: false, otMakeup: false });
});

test('ngày đánh dấu Online: đơn WFH bị chặn, nghỉ nửa ngày vẫn tạo được; bỏ dấu thì tạo được WFH', async () => {
  setClock('2026-11-06 09:00:00');
  await markOnline(hybrid.id, '2026-11-12');
  const actor = await actorOf('hybrid@test.vn');
  await expectCode('VALIDATION', () => lvo().leaves.createDefault(actor, wfhInput('2026-11-12')));
  const halfDay = { ...wfhInput('2026-11-12'), typeId: unpaid, firstSession: 'AM' as const, lastSession: 'AM' as const };
  assert.equal((await lvo().leaves.createDefault(actor, halfDay)).status, 'PENDING');
  assert.equal((await lvo().leaves.createDefault(actor, wfhInput('2026-11-11'))).status, 'PENDING');
  await markOnline(hybrid.id, '2026-11-13');
  await markOnline(hybrid.id, '2026-11-13', false);
  assert.equal((await lvo().leaves.createDefault(actor, wfhInput('2026-11-13'))).status, 'PENDING');
});

test('đánh dấu Online hàng loạt theo thứ cho người lịch cố định; sinh lại ca thì dấu vẫn còn', async () => {
  setClock('2026-11-06 09:00:00');
  const input = { from: '2026-11-16', to: '2026-11-22', weekdays: [4], employeeIds: [hybrid.id], departmentIds: [], online: true };
  assert.equal((await att().scheduleService.bulkPunchMode(await hr(), input)).count, 1);
  await att().scheduleService.onCalendarChanged(['2026-11-19']);
  assert.equal((await att().scheduleService.effectiveShifts(hybrid.id, '2026-11-19')).length, 2);
  setClock('2026-11-18 08:00:00');
  await expectCode('MSG-LVO-05', () => punch('hybrid@test.vn'));
  setClock('2026-11-19 08:00:00');
  assert.equal((await punch('hybrid@test.vn')).place, 'Online');
});

test('Hybrid tự do mọi ngày: chấm Online mọi ngày, đến văn phòng thì ghi tên địa điểm, không cần đơn WFH', async () => {
  await saveSetting('att.hybrid_mode', 'FREE');
  setClock('2026-11-06 08:00:00');
  assert.equal((await punch('hybrid@test.vn')).place, 'Online');
  setClock('2026-11-06 12:00:00');
  assert.equal((await punch('hybrid@test.vn', OFFICE)).place, 'Văn phòng chính');
  assert.equal((await att().punchService.profile(hybrid.id)).alwaysOnline, true);
  await expectCode('VALIDATION', async () => lvo().leaves.createDefault(await actorOf('hybrid@test.vn'), wfhInput('2026-11-17')));
  await saveSetting('att.hybrid_mode', 'SCHEDULE');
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

test('người Từ xa không tạo đơn Làm việc từ xa, kể cả HR tạo hộ', async () => {
  setClock('2026-11-06 09:00:00');
  await expectCode('VALIDATION', async () => lvo().leaves.createDefault(await actorOf('remote@test.vn'), wfhInput('2026-11-12')));
  await expectCode('VALIDATION', async () => lvo().leaves.createDefault(await hr(), wfhInput('2026-11-12'), { employeeId: remote.id }));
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

test('hồ sơ lưu hình thức làm việc, mặc định Tại văn phòng', async () => {
  const actor = await hr();
  const { employees } = c.modules.core.services;
  assert.equal(((await employees.detail(actor, f.staff.id)) as { workMode?: string }).workMode, 'OFFICE');
  assert.equal(((await employees.detail(actor, hybrid.id)) as { workMode?: string }).workMode, 'HYBRID');
});

test('Hybrid làm đơn WFH: tối đa số ngày mỗi tuần, nửa ngày tính 0,5, tuần sau tính lại, HR tạo hộ không áp; có đơn duyệt mới chấm Online', async () => {
  await saveSetting('att.hybrid_max_days', 2);
  setClock('2026-11-13 09:00:00');
  const actor = await actorOf('hybrid@test.vn');
  const half = (date: string) => ({ ...wfhInput(date), firstSession: 'AM' as const, lastSession: 'AM' as const });
  await approvedWfh('hybrid@test.vn', '2026-11-23');
  await lvo().leaves.createDefault(actor, half('2026-11-24'));
  await expectCode('VALIDATION', () => lvo().leaves.createDefault(actor, wfhInput('2026-11-25')));
  await lvo().leaves.createDefault(actor, half('2026-11-25'));
  await expectCode('VALIDATION', () => lvo().leaves.createDefault(actor, half('2026-11-26')));
  assert.equal((await lvo().leaves.createDefault(actor, wfhInput('2026-11-30'))).status, 'PENDING');
  assert.equal((await lvo().leaves.createDefault(await hr(), wfhInput('2026-11-27'), { employeeId: hybrid.id })).status, 'PENDING');
  // Giới hạn chỉ áp cho người Hybrid.
  await approvedWfh('staff@test.vn', '2026-11-24');
  await approvedWfh('staff@test.vn', '2026-11-25');
  assert.equal((await lvo().leaves.createDefault(await staff(), wfhInput('2026-11-26'))).status, 'PENDING');

  setClock('2026-11-20 08:00:00');
  await expectCode('MSG-LVO-05', () => punch('hybrid@test.vn'));
  setClock('2026-11-23 08:00:00');
  assert.equal((await punch('hybrid@test.vn')).place, 'Online');
  await saveSetting('att.hybrid_max_days', 0);
});

test('quỹ làm từ xa của người Tại văn phòng tính theo tháng dương lịch: vượt bị chặn, xem trước hiện đã dùng, tháng sau tính lại, HR tạo hộ không áp, Hybrid không tính theo tháng', async () => {
  await saveSetting('att.office_max_days_month', 2);
  setClock('2026-11-23 09:00:00');
  const actor = await actorOf('office@test.vn');
  const half = (date: string) => ({ ...wfhInput(date), firstSession: 'AM' as const, lastSession: 'AM' as const });
  await approvedWfh('office@test.vn', '2026-12-01');
  await lvo().leaves.createDefault(actor, half('2026-12-02'));
  await expectCode('VALIDATION', () => lvo().leaves.createDefault(actor, wfhInput('2026-12-03')));
  await lvo().leaves.createDefault(actor, half('2026-12-03'));
  assert.deepEqual((await lvo().leaves.preview(actor, half('2026-12-30'))).remoteQuota, { period: 'MONTH', max: 2, periods: [{ start: '2026-12-01', used: 2 }] });
  await expectCode('VALIDATION', () => lvo().leaves.createDefault(actor, half('2026-12-30')));
  assert.equal((await lvo().leaves.createDefault(actor, wfhInput('2027-01-04'))).status, 'PENDING');
  assert.equal((await lvo().leaves.createDefault(await hr(), wfhInput('2026-12-30'), { employeeId: office.id })).status, 'PENDING');
  const hybridActor = await actorOf('hybrid@test.vn');
  await lvo().leaves.createDefault(hybridActor, wfhInput('2026-12-07'));
  assert.equal((await lvo().leaves.createDefault(hybridActor, wfhInput('2026-12-08'))).status, 'PENDING');
  await saveSetting('att.office_max_days_month', 0);
});

test('gửi trùng ngày đơn WFH khi quỹ tuần đã đủ thì báo trùng đơn (MSG-LVO-03), không báo vượt quỹ', async () => {
  await saveSetting('att.hybrid_max_days', 1);
  setClock('2027-01-05 09:00:00');
  const actor = await actorOf('hybrid@test.vn');
  await lvo().leaves.createDefault(actor, wfhInput('2027-01-11'));
  await expectCode('MSG-LVO-03', () => lvo().leaves.createDefault(actor, wfhInput('2027-01-11')));
  await saveSetting('att.hybrid_max_days', 0);
});

test('đơn WFH nửa ngày: chỉ chấm Online trong cửa sổ ca của buổi đó, buổi còn lại phải ở công ty', async () => {
  setClock('2027-01-05 09:00:00');
  const row = await lvo().leaves.createDefault(await staff(), { ...wfhInput('2027-01-13'), firstSession: 'AM', lastSession: 'AM' });
  await lvo().leaves.approve(await manager(), row.id);
  setClock('2027-01-13 08:00:00');
  assert.equal((await punch('staff@test.vn')).place, 'Online');
  setClock('2027-01-13 13:00:00');
  await expectCode('MSG-LVO-05', () => punch('staff@test.vn'));
});

test('đặt Online cho ngày đã có đơn WFH thì báo lại mã đơn (từng ô và hàng loạt)', async () => {
  setClock('2027-01-05 09:00:00');
  const row = await lvo().leaves.createDefault(await actorOf('office@test.vn'), wfhInput('2027-01-14'));
  const single = await markOnline(office.id, '2027-01-14');
  assert.equal(single.warnings.length, 1);
  assert.match(single.warnings[0], new RegExp(row.code));
  const bulk = await att().scheduleService.bulkPunchMode(await hr(), { from: '2027-01-14', to: '2027-01-15', weekdays: [], employeeIds: [office.id], departmentIds: [], online: true });
  assert.equal(bulk.warnings.length, 1);
  assert.equal((await markOnline(office.id, '2027-01-15', false)).warnings.length, 0);
});

test('xem trước đơn WFH qua hai tuần hiện quỹ của từng tuần', async () => {
  await saveSetting('att.hybrid_max_days', 2);
  setClock('2027-01-05 09:00:00');
  const preview = await lvo().leaves.preview(await actorOf('hybrid@test.vn'), { ...wfhInput('2027-01-15'), toDate: '2027-01-19' });
  assert.deepEqual(preview.remoteQuota, { period: 'WEEK', max: 2, periods: [{ start: '2027-01-11', used: 1 }, { start: '2027-01-18', used: 0 }] });
  await saveSetting('att.hybrid_max_days', 0);
});

test('sửa ca ngày đã công bố kèm đổi hình thức chấm: lưu cả hai, nhân viên nhận một thông báo', async () => {
  setClock('2027-01-05 09:00:00');
  const [morning] = await att().scheduleService.effectiveShifts(hybrid.id, '2027-01-20');
  const before = (await titlesOf('hybrid@test.vn')).length;
  await att().scheduleService.editDay(await hr(), { employeeId: hybrid.id, date: '2027-01-20', shiftIds: [morning.id], reason: 'Họp khách hàng', online: true });
  assert.equal((await titlesOf('hybrid@test.vn')).length, before + 1);
  assert.ok((await att().scheduleService.matrix(await hr(), { from: '2027-01-20', to: '2027-01-20' })).online.includes(`${hybrid.id}:2027-01-20`));
});
