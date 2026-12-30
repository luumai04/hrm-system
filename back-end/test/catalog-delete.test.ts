import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import * as aieRepo from '../src/modules/aie/models/aie.repo.ts';
import { setClock } from '../src/shared/clock.ts';
import { actorOf, boot, closeDb, expectCode, orgFixture, sendOnsite, SYSTEM_HR } from './helpers.ts';

// Danh mục trong Cấu hình (chủ dự án chốt 25/12/2026): xóa được khi chưa có dữ liệu nào dùng tới, đã dùng thì chỉ ngừng dùng.
let c: Awaited<ReturnType<typeof boot>>;
let f: Awaited<ReturnType<typeof orgFixture>>;

before(async () => {
  setClock('2026-12-25 09:00:00');
  c = await boot();
  f = await orgFixture(c);
});
after(async () => {
  setClock(null);
  await closeDb();
});

const core = () => c.modules.core.services;

test('Phòng ban: chưa dùng thì xóa được; còn nhân viên hoặc phòng con thì chỉ ngừng sử dụng', async () => {
  const empty = (await core().org.createDepartment(SYSTEM_HR, { code: 'XOA', name: 'Phòng tạm', parentId: null, headEmployeeId: null, description: null }))!;
  await core().org.removeDepartment(SYSTEM_HR, empty.id);
  assert.equal((await core().org.listDepartments()).some((d) => d.id === empty.id), false);

  await expectCode('IN_USE', () => core().org.removeDepartment(SYSTEM_HR, f.department.id));
  const parent = (await core().org.createDepartment(SYSTEM_HR, { code: 'CHA', name: 'Phòng cha', parentId: null, headEmployeeId: null, description: null }))!;
  await core().org.createDepartment(SYSTEM_HR, { code: 'CON', name: 'Phòng con', parentId: parent.id, headEmployeeId: null, description: null });
  await expectCode('IN_USE', () => core().org.removeDepartment(SYSTEM_HR, parent.id));
});

test('Chức danh: chưa dùng thì xóa được; đã có nhân viên thì chỉ ngừng sử dụng', async () => {
  const empty = (await core().org.createPosition(SYSTEM_HR, { name: 'Chức danh tạm', description: null }))!;
  await core().org.removePosition(SYSTEM_HR, empty.id);
  assert.equal((await core().org.listPositions()).some((p) => p.id === empty.id), false);
  await expectCode('IN_USE', () => core().org.removePosition(SYSTEM_HR, f.position.id));
});

test('Chức danh: số nhân viên đếm đúng theo từng chức danh', async () => {
  const empty = (await core().org.createPosition(SYSTEM_HR, { name: 'Chức danh chưa có người', description: null }))!;
  const rows = await core().org.listPositions();
  assert.equal(rows.find((p) => p.id === f.position.id)!.employeeCount, 3);
  assert.equal(rows.find((p) => p.id === empty.id)!.employeeCount, 0);
});

const att = () => c.modules.att.services;
const shiftInput = (code: string) => ({ code, name: `Ca ${code}`, startTime: '18:00', endTime: '21:00', breakStart: null, breakEnd: null, workValue: 0.5, flexMinutes: 5, earlyWindow: 30, lateWindow: 30, color: null });

test('Ca, mẫu ca trong ngày, mẫu lịch làm việc: chưa dùng thì xóa được; đang nằm trong mẫu khác hoặc là lịch mặc định thì chỉ ngừng sử dụng', async () => {
  const lone = await att().shiftService.createShift(SYSTEM_HR, shiftInput('XA'));
  await att().shiftService.removeShift(SYSTEM_HR, lone.id);
  assert.equal((await att().shiftService.listShifts()).some((s) => s.id === lone.id), false);

  const shift = await att().shiftService.createShift(SYSTEM_HR, shiftInput('XB'));
  const day = (await att().shiftService.saveDayTemplate(SYSTEM_HR, null, { name: 'Mẫu xóa thử', shiftIds: [shift.id] }))!;
  await expectCode('IN_USE', () => att().shiftService.removeShift(SYSTEM_HR, shift.id));

  const week = { kind: 'WEEK' as const, cycleDays: 7, anchorDate: '2026-12-21', days: [{ dayIndex: 1, dayTemplateId: day.id }] };
  const schedule = (await att().shiftService.saveScheduleTemplate(SYSTEM_HR, null, { name: 'Lịch xóa thử', ...week }))!;
  await expectCode('IN_USE', () => att().shiftService.removeDayTemplate(SYSTEM_HR, day.id));

  const fallback = (await att().shiftService.workModeView()).defaultScheduleId;
  await expectCode('IN_USE', () => att().shiftService.removeScheduleTemplate(SYSTEM_HR, fallback!));
  await att().shiftService.removeScheduleTemplate(SYSTEM_HR, schedule.id);
  await att().shiftService.removeDayTemplate(SYSTEM_HR, day.id);
  await att().shiftService.removeShift(SYSTEM_HR, shift.id);
});

const lvo = () => c.modules.lvo.services;
const site = (name: string) => ({ name, address: '1 Tràng Tiền, Hà Nội', lat: 21.02, lng: 105.85, radius: 150, forAttendance: false });

test('Địa điểm: chưa có lịch công tác thì xóa được; đã có lịch công tác thì chỉ ngừng sử dụng', async () => {
  const unused = await lvo().locations.create(SYSTEM_HR, site('Kho tạm'));
  await lvo().locations.remove(SYSTEM_HR, unused.id);
  assert.equal((await lvo().locations.list(SYSTEM_HR)).some((l) => l.id === unused.id), false);

  const used = await lvo().locations.create(SYSTEM_HR, site('Khách hàng A'));
  await sendOnsite(c, await actorOf('staff@test.vn'), { kind: 'CUSTOMER', title: 'Gặp khách', locationId: used.id, fromDate: '2026-12-28', toDate: '2026-12-28', purpose: 'Demo' });
  await expectCode('IN_USE', () => lvo().locations.remove(SYSTEM_HR, used.id));
});

test('Ngưỡng nhân sự xóa được bất cứ lúc nào', async () => {
  const rule = await lvo().staffing.createRule(SYSTEM_HR, { departmentId: f.department.id, shiftId: null, minStaff: 2, status: 'ACTIVE' });
  await lvo().staffing.removeRule(SYSTEM_HR, rule.id);
  assert.equal((await lvo().staffing.listRules()).some((r) => r.rule.id === rule.id), false);
});

const aie = () => c.modules.aie.services;

test('Mô hình AI: mô hình đang dùng không xóa được, mô hình khác xóa được', async () => {
  const local = { kind: 'LLM' as const, baseUrl: 'http://localhost:11434/v1', apiKey: null };
  const active = await aie().models.create(SYSTEM_HR, { ...local, name: 'dang-dung' });
  await aieRepo.updateModel(active.id, { status: 'READY' });
  await aie().models.activate(SYSTEM_HR, active.id);
  await expectCode('IN_USE', () => aie().models.remove(SYSTEM_HR, active.id));
  const model = await aie().models.create(SYSTEM_HR, { ...local, name: 'thu-xoa' });
  await aie().models.remove(SYSTEM_HR, model.id);
  assert.equal((await aie().models.list()).some((m) => m.id === model.id), false);
});
