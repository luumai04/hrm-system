import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import * as punches from '../src/modules/att/models/punch.repo.ts';
import { readRows } from '../src/shared/adapters/spreadsheet.ts';
import { setClock } from '../src/shared/clock.ts';
import { actorOf, boot, closeDb, expectCode, orgFixture, SYSTEM_HR } from './helpers.ts';

// Sửa tay bảng công: tổng lấy đúng số HR nhập, làm thêm giờ vào đúng cột, không ai tự sửa của mình (chủ dự án chốt 02/01/2027).
let c: Awaited<ReturnType<typeof boot>>;
let f: Awaited<ReturnType<typeof orgFixture>>;
let partTimer: { id: number };
const att = () => c.modules.att.services;
const hr = () => actorOf('hr@test.vn');
const SATURDAY = '2026-11-07';
const HOLIDAY = '2026-11-10';

before(async () => {
  setClock('2026-11-02 09:00:00');
  c = await boot();
  f = await orgFixture(c);
  partTimer = await f.person('pt@test.vn', 'EMPLOYEE', { managerId: f.manager.id, workType: 'PART_TIME' });
  await att().calendar.createPeriod(SYSTEM_HR, { name: 'Lễ thử', type: 'HOLIDAY', fromDate: HOLIDAY, toDate: HOLIDAY, note: null });
  setClock('2026-11-12 09:00:00');
});
after(async () => {
  setClock(null);
  await closeDb();
});

const edit = async (employeeId: number, date: string, field: 'WORK' | 'OT', value: number) => att().timesheet.editCell(await hr(), { employeeId, date, field, value, reason: 'Duyệt ngoại lệ' });
const rowOf = async (employeeId: number, date: string) => (await att().timesheet.list(await hr(), { from: date, to: date })).find((r) => r.employeeId === employeeId)!;

// HR bổ sung giờ cho một ca, làm số công hệ thống của ngày đó thay đổi.
async function fillShift(employeeId: number, date: string, startTime: string) {
  const shift = (await att().scheduleService.effectiveShifts(employeeId, date)).find((s) => s.startTime === startTime)!;
  await att().adjustments.createDirect(await hr(), employeeId, { date, shiftId: shift.id, kind: 'BOTH', checkIn: shift.startTime, checkOut: shift.endTime, reason: 'Máy chấm công lỗi' });
}

test('Số công hệ thống đổi sau khi HR sửa tay: tổng vẫn là số HR nhập và gắn cờ cần xem lại', async () => {
  const date = '2026-11-03';
  await fillShift(f.staff.id, date, '08:00');
  assert.equal((await rowOf(f.staff.id, date)).worked, 0.5);
  await edit(f.staff.id, date, 'WORK', 1);
  await fillShift(f.staff.id, date, '13:00');
  const row = await rowOf(f.staff.id, date);
  assert.deepEqual([row.worked, row.actual, row.needsReview], [1, 1, true]);
});

test('Bán thời gian: số ca sửa tay cũng giữ nguyên khi số ca hệ thống đổi', async () => {
  const date = '2026-11-03';
  await fillShift(partTimer.id, date, '08:00');
  await edit(partTimer.id, date, 'WORK', 2);
  await fillShift(partTimer.id, date, '13:00');
  assert.equal((await rowOf(partTimer.id, date)).workedShifts, 2);
});

test('Ngày lễ sửa công bằng số hệ thống thì công thực tế không đổi', async () => {
  await att().processing.processDay(f.staff.id, HOLIDAY);
  await edit(f.staff.id, HOLIDAY, 'WORK', 1);
  assert.equal((await rowOf(f.staff.id, HOLIDAY)).actual, 1);
});

test('Làm thêm giờ sửa tay vào đúng cột theo loại ngày, số giờ hệ thống đổi sau đó không cộng thêm; Excel cũng đúng', async () => {
  await edit(f.staff.id, '2026-11-04', 'OT', 1);
  await edit(f.staff.id, SATURDAY, 'OT', 3);
  await edit(f.staff.id, HOLIDAY, 'OT', 2);
  await punches.replaceOtActuals(f.staff.id, SATURDAY, [{ requestId: null, minutes: 60, otType: 'WEEKEND' }]);
  const range = { from: '2026-11-04', to: HOLIDAY };
  const row = (await att().timesheet.list(await hr(), range)).find((r) => r.employeeId === f.staff.id)!;
  assert.deepEqual(row.ot, { WORKDAY: 1, WEEKEND: 3, HOLIDAY: 2 });
  const sheet = await readRows(Buffer.from(await att().timesheet.exportExcel(await hr(), range)), 'bang-cong.xlsx');
  assert.deepEqual(sheet.find((r) => r[0] === row.code)!.slice(-3).map(Number), [1, 3, 2]);
});

test('Không ai tự sửa ô bảng công của mình, kể cả Admin; người khác có quyền sửa thay được', async () => {
  const admin = await f.person('admin2@test.vn', 'ADMIN');
  const input = { date: '2026-11-05', field: 'WORK' as const, value: 1, reason: 'Thử' };
  await expectCode('FORBIDDEN', async () => att().timesheet.editCell(await hr(), { ...input, employeeId: f.hr.id }));
  await expectCode('FORBIDDEN', async () => att().timesheet.editCell(await actorOf('admin2@test.vn'), { ...input, employeeId: admin.id }));
  await att().timesheet.editCell(await actorOf('admin2@test.vn'), { ...input, employeeId: f.hr.id });
  assert.equal((await rowOf(f.hr.id, input.date)).worked, 1);
});
