import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { setClock } from '../src/shared/clock.ts';
import { actorOf, boot, closeDb, orgFixture, sendShiftChange, SYSTEM_HR } from './helpers.ts';

// Bảng chấm công toàn công ty: ma trận nhân viên × ngày, HR và Admin xem cả công ty (quyết định của chủ dự án).
let c: Awaited<ReturnType<typeof boot>>;
let f: Awaited<ReturnType<typeof orgFixture>>;
const att = () => c.modules.att.services;

const MONDAY = '2026-11-02';
const TUESDAY = '2026-11-03';
const OFFICE = { lat: 21.0285, lng: 105.8542, accuracy: 20 };
const RANGE = { from: MONDAY, to: '2026-11-08' };

const staff = () => actorOf('staff@test.vn');
const hr = () => actorOf('hr@test.vn');
const manager = () => actorOf('manager@test.vn');
const admin = () => actorOf('admin@hrm.local');

const staffRow = async (filter = RANGE) => (await att().timesheet.matrix(await hr(), filter)).rows.find((r) => r.employeeId === f.staff.id)!;

async function punchAt(date: string, times: string[]) {
  for (const time of times) {
    setClock(`${date} ${time}:00`);
    await att().punchService.webPunch(await staff(), '10.0.0.5', OFFICE);
  }
}

before(async () => {
  setClock(`${MONDAY} 07:00:00`);
  c = await boot();
  f = await orgFixture(c);
  await c.modules.lvo.services.locations.create(SYSTEM_HR, { name: 'Văn phòng', address: '1 Tràng Tiền, Hà Nội', lat: OFFICE.lat, lng: OFFICE.lng, radius: 150, forAttendance: true });
});
after(async () => {
  setClock(null);
  await closeDb();
});

test('Phạm vi: HR và Admin thấy cả công ty, Manager thấy nhân viên dưới quyền, Employee thấy mình', async () => {
  const rowsOf = async (actor: Awaited<ReturnType<typeof hr>>) => (await att().timesheet.matrix(actor, RANGE)).rows.map((r) => r.employeeId).sort();
  const everyone = [f.hr.id, f.manager.id, f.staff.id].sort();
  assert.deepEqual(await rowsOf(await hr()), everyone);
  assert.deepEqual(await rowsOf(await admin()), everyone);
  assert.deepEqual(await rowsOf(await manager()), [f.manager.id, f.staff.id].sort());
  assert.deepEqual(await rowsOf(await staff()), [f.staff.id]);
});

test('Đủ cột ngày của kỳ, đúng loại ngày; lọc theo tên, mã', async () => {
  const { days, rows } = await att().timesheet.matrix(await hr(), { ...RANGE, q: f.staff.code });
  assert.deepEqual(days.map((d) => d.date), ['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07', '2026-11-08']);
  assert.deepEqual(days.map((d) => d.type).slice(4, 6), ['WORK', 'WEEKLY_OFF']);
  assert.deepEqual(rows.map((r) => r.employeeId), [f.staff.id]);
});

test('Giờ chấm công: lượt đầu và cuối đã khử trùng; chỉ 1 lượt thì để khuyết mốc còn lại; không có lượt thì trống', async () => {
  await punchAt(MONDAY, ['07:58', '07:59', '17:02']);
  await punchAt(TUESDAY, ['08:01']);
  setClock(`${TUESDAY} 09:00:00`);
  const { cells } = await staffRow();
  assert.deepEqual([cells[MONDAY].first, cells[MONDAY].last], ['07:58', '17:02']);
  assert.deepEqual([cells[TUESDAY].first, cells[TUESDAY].last], ['08:01', null]);
  assert.deepEqual([cells['2026-11-04'].first, cells['2026-11-04'].last], [null, null]);
});

test('Lượt Điều chỉnh không vào log thô nhưng vẫn tính vào công ngày', async () => {
  setClock(`${TUESDAY} 18:30:00`);
  const shift = (await att().scheduleService.effectiveShifts(f.staff.id, TUESDAY)).at(-1)!;
  await att().adjustments.createDirect(await hr(), f.staff.id, { date: TUESDAY, shiftId: shift.id, kind: 'BOTH', checkIn: '13:00', checkOut: '17:00', reason: 'Quên chấm ca chiều' });
  const { cells } = await staffRow();
  assert.deepEqual([cells[TUESDAY].first, cells[TUESDAY].last], ['08:01', null]);
  assert.equal(cells[TUESDAY].workValue, 0.5);
});

test('Công ngày và màu khớp lịch của nhân viên; HR sửa ô thì hiện giá trị đã sửa', async () => {
  setClock('2026-11-05 09:00:00');
  await att().processing.finalizeDue();
  const { cells } = await staffRow();
  const calendar = await att().timesheet.calendarView(await hr(), f.staff.id, RANGE.from, RANGE.to);
  const scheduled = calendar.find((d) => d.plannedShifts.length)!;
  assert.match(scheduled.plannedTime!.start, /^\d\d:\d\d$/);
  assert.ok(scheduled.plannedTime!.start < scheduled.plannedTime!.end);
  assert.ok(calendar.every((d) => Boolean(d.plannedTime) === d.plannedShifts.length > 0));
  for (const day of calendar) assert.deepEqual([cells[day.date].workValue, cells[day.date].tone, cells[day.date].edited], [day.workValue, day.tone, day.edited], day.date);
  await att().timesheet.editCell(await hr(), { employeeId: f.staff.id, date: MONDAY, field: 'WORK', value: 0.75, reason: 'Duyệt ngoại lệ' });
  assert.deepEqual([(await staffRow()).cells[MONDAY].workValue, (await staffRow()).cells[MONDAY].edited], [0.75, true]);
});

test('Ca: theo lịch hiệu lực, có lịch ghi đè thì thay lịch gốc, không lộ lịch nháp, sắp theo giờ vào', async () => {
  const { shiftService, scheduleService, shiftChanges } = att();
  const date = '2026-11-09';
  const week = { from: date, to: date };
  setClock('2026-11-05 09:00:00');
  assert.deepEqual((await staffRow(week)).cells[date].shifts.map((s) => s.code), ['SA', 'CH']);

  const late = await shiftService.createShift(SYSTEM_HR, { code: 'TOI', name: 'Ca tối', startTime: '18:00', endTime: '21:00', breakStart: null, breakEnd: null, workValue: 0.5, flexMinutes: 5, earlyWindow: 30, lateWindow: 30, color: null });
  const draftDate = '2026-11-10';
  await scheduleService.editDay(await hr(), { employeeId: f.staff.id, date: draftDate, shiftIds: [], reason: 'Xóa ca để phân lại' });
  await scheduleService.setCell(await hr(), { employeeId: f.staff.id, date: draftDate, dayTemplateId: null, shiftIds: [late.id] });
  assert.deepEqual((await staffRow({ from: draftDate, to: draftDate })).cells[draftDate].shifts, []);

  const dayTemplateId = (await shiftService.saveDayTemplate(SYSTEM_HR, null, { name: 'Zz chỉ ca tối', shiftIds: [late.id] }))!.id;
  const request = await sendShiftChange(c, await staff(), { dates: [date], dayTemplateId, reason: 'Việc nhà' });
  await shiftChanges.approve(await manager(), request.id);
  assert.deepEqual((await staffRow(week)).cells[date].shifts.map((s) => s.code), ['TOI']);
});
