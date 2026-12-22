import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { absenceLabel, coverage, type Absence } from '../src/modules/lvo/models/policy.ts';
import { findTypeByCode } from '../src/modules/lvo/models/leave.repo.ts';
import { setClock } from '../src/shared/clock.ts';
import { actorOf, boot, closeDb, employeeInput, expectCode, orgFixture, SYSTEM_HR } from './helpers.ts';

// LVO-05 cảnh báo thiếu người khi duyệt và LVO-06 lịch vắng mặt của team (thiết kế trong "HRM – Chức năng và CSDL").
let c: Awaited<ReturnType<typeof boot>>;
let f: Awaited<ReturnType<typeof orgFixture>>;
const lvo = () => c.modules.lvo.services;
const staff = () => actorOf('staff@test.vn');
const manager = () => actorOf('manager@test.vn');
const hr = () => actorOf('hr@test.vn');
const DAY = '2026-11-05';
let unpaid = 0;
let wfh = 0;
let leaveId = 0;

const leave = (typeId: number, session: 'ALL' | 'AM' | 'PM', date = DAY) => ({ typeId, fromDate: date, toDate: date, firstSession: session, lastSession: session, reason: 'Việc riêng' });

before(async () => {
  setClock('2026-11-02 09:00:00');
  c = await boot();
  f = await orgFixture(c);
  // Phòng Kỹ thuật: HR, Manager, Staff và thêm 2 người, đều lịch Hành chính (ca SA, CH).
  await f.person('an@test.vn', 'EMPLOYEE', { managerId: f.manager.id });
  await f.person('binh@test.vn', 'EMPLOYEE', { managerId: f.manager.id });
  unpaid = (await findTypeByCode('KL'))!.id;
  wfh = (await findTypeByCode('WFH'))!.id;
});
after(async () => {
  setClock(null);
  await closeDb();
});

test('Đếm người còn làm theo ca: nghỉ theo buổi chỉ trừ ca của buổi đó; ngưỡng theo ca ưu tiên ngưỡng chung', () => {
  const shift = (id: number, code: string, startTime: string) => ({ id, code, name: code, startTime, endTime: startTime });
  const entries = [1, 2, 3].flatMap((employeeId) => [
    { employeeId, date: DAY, shift: shift(10, 'SA', '08:00') },
    { employeeId, date: DAY, shift: shift(11, 'CH', '13:00') },
  ]);
  const absence = (employeeId: number, kind: Absence['kind'], session: Absence['session']): Absence => ({ employeeId, date: DAY, kind, session, status: 'PENDING', ref: 'x', label: '' });
  const [day] = coverage([DAY], entries, [absence(1, 'LEAVE', 'AM'), absence(2, 'ONSITE', 'ALL')], [
    { shiftId: null, minStaff: 2 },
    { shiftId: 11, minStaff: 1 },
  ]);
  assert.deepEqual(
    day.shifts.map((s) => [s.code, s.scheduled, s.remaining, s.min, s.warn]),
    [
      ['SA', 3, 1, 2, true],
      ['CH', 3, 2, 1, false],
    ],
  );
  assert.equal(absenceLabel('LEAVE', 'PM', 'Nghỉ ốm'), 'Nghỉ chiều');
  assert.equal(absenceLabel('AWAY', 'ALL', 'Làm việc từ xa'), 'Làm việc từ xa');
});

test('HR đặt ngưỡng theo phòng ban, theo ca; không trùng ngưỡng của cùng ca', async () => {
  const rule = await lvo().staffing.createRule(await hr(), { departmentId: f.department.id, shiftId: null, minStaff: 4, status: 'ACTIVE' });
  assert.equal(rule.minStaff, 4);
  await assert.rejects(async () => lvo().staffing.createRule(await hr(), { departmentId: f.department.id, shiftId: null, minStaff: 3, status: 'ACTIVE' }), /đã có ngưỡng/);
  await expectCode('NOT_FOUND', async () => lvo().staffing.createRule(await hr(), { departmentId: f.department.id, shiftId: 9999, minStaff: 3, status: 'ACTIVE' }));
  assert.equal((await lvo().staffing.listRules()).length, 1);
});

test('LVO-05: khi duyệt thấy số người còn làm từng ca, đơn trùng ngày; dưới ngưỡng thì cảnh báo, vẫn duyệt được', async () => {
  const an = await actorOf('an@test.vn');
  await lvo().leaves.createDefault(an, leave(unpaid, 'AM'));
  const mine = await lvo().leaves.createDefault(await staff(), leave(unpaid, 'ALL'));
  leaveId = mine.id;

  const impact = await lvo().staffing.impact(await manager(), 'leave', leaveId);
  assert.equal(impact.warn, true);
  const [department] = impact.departments;
  const [day] = department.days;
  assert.deepEqual(
    day.shifts.map((s) => [s.code, s.scheduled, s.remaining, s.min, s.warn]),
    [
      ['SA', 5, 3, 4, true],
      ['CH', 5, 4, 4, false],
    ],
  );
  assert.deepEqual(department.overlaps.map((o) => [o.label, o.status, o.dates]), [['Nghỉ sáng', 'PENDING', [DAY]]]);

  // Ngưỡng riêng của ca chiều được ưu tiên.
  const afternoon = day.shifts[1].shiftId;
  await lvo().staffing.createRule(await hr(), { departmentId: f.department.id, shiftId: afternoon, minStaff: 5, status: 'ACTIVE' });
  const again = await lvo().staffing.impact(await manager(), 'leave', leaveId);
  assert.deepEqual(again.departments[0].days[0].shifts.map((s) => s.warn), [true, true]);

  // Hộp việc cần duyệt có dòng cảnh báo; duyệt vẫn được.
  const item = (await c.modules.home.services.home.inbox(await manager())).find((i) => i.type === 'leave' && i.id === leaveId);
  assert.equal(item?.warning, 'Thiếu người: 05/11 ca SA còn 3/4 người');
  await lvo().leaves.approve(await manager(), leaveId);
});

test('LVO-05: người không xem được đơn và không phải người duyệt thì không xem được số liệu', async () => {
  await expectCode('FORBIDDEN', async () => lvo().staffing.impact(await actorOf('binh@test.vn'), 'leave', leaveId));
  assert.ok(await lvo().staffing.impact(await staff(), 'leave', leaveId));
  assert.ok(await lvo().staffing.impact(await hr(), 'leave', leaveId));
});

test('LVO-06: đồng nghiệp cùng phòng thấy ai vắng ngày nào, chỉ thấy loại vắng mặt, không thấy loại nghỉ hay lý do', async () => {
  await lvo().leaves.createDefault(await actorOf('binh@test.vn'), leave(wfh, 'ALL', '2026-11-06'));
  const calendar = await lvo().staffing.calendar(await actorOf('an@test.vn'), { from: '2026-11-01', to: '2026-11-30' });
  assert.ok(calendar.employees.some((e) => e.id === f.staff.id));
  const labels = calendar.items.map((i) => `${i.employeeId}:${i.date}:${i.label}:${i.status}`);
  assert.ok(labels.includes(`${f.staff.id}:${DAY}:Nghỉ:APPROVED`));
  assert.ok(labels.some((l) => l.endsWith(`${DAY}:Nghỉ sáng:PENDING`)));
  assert.ok(labels.some((l) => l.endsWith('2026-11-06:Làm việc từ xa:PENDING')));
  assert.equal(JSON.stringify(calendar).includes('không lương'), false);
  assert.equal(JSON.stringify(calendar).includes('Việc riêng'), false);
  await assert.rejects(async () => lvo().staffing.calendar(await hr(), { from: '2026-11-01', to: '2027-01-15' }), /tối đa 62 ngày/);

  // Người phòng khác không thấy (chỉ thấy phòng mình).
  const other = (await c.modules.core.services.org.createDepartment(SYSTEM_HR, { code: 'KD', name: 'Kinh doanh', parentId: null, headEmployeeId: null, description: null }))!;
  await c.modules.core.services.employees.create(SYSTEM_HR, employeeInput(other.id, f.position.id, { workEmail: 'kd@test.vn' }));
  const hrView = await lvo().staffing.calendar(await hr(), { from: '2026-11-01', to: '2026-11-30', departmentId: other.id });
  assert.equal(hrView.items.length, 0);
  assert.equal(hrView.employees.length, 1);
});
