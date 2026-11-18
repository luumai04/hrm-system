import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { eq } from 'drizzle-orm';
import { findUserByEmail } from '../src/modules/core/index.ts';
import { celebrations } from '../src/modules/core/models/policy.ts';
import { overloadAlerts, workStreak } from '../src/modules/home/models/policy.ts';
import { setClock } from '../src/shared/clock.ts';
import { db } from '../src/shared/db.ts';
import { notifications } from '../src/shared/schema.ts';
import { saveSetting } from '../src/shared/settings.ts';
import { actorOf, boot, closeDb, expectCode, orgFixture, SYSTEM_HR } from './helpers.ts';

// HOME-01..04 và SHR-04 (chủ dự án chốt 17/11/2026: HR đăng tin, sinh nhật toàn công ty, cảnh báo quá tải hiện trên Tổng quan và báo một lần).
let c: Awaited<ReturnType<typeof boot>>;
let f: Awaited<ReturnType<typeof orgFixture>>;
const home = () => c.modules.home.services.home;
const news = () => c.modules.core.services.announcements;
const staff = () => actorOf('staff@test.vn');
const manager = () => actorOf('manager@test.vn');
const hr = () => actorOf('hr@test.vn');
const OFFICE = { lat: 21.0285, lng: 105.8542, accuracy: 20 };
const notices = async (email: string) => (await db().select().from(notifications).where(eq(notifications.userId, (await findUserByEmail(email))!.id))).map((n) => n.title);

async function punch(date: string, times: string[]) {
  for (const time of times) {
    setClock(`${date} ${time}:00`);
    await c.modules.att.services.punchService.webPunch(await staff(), '10.0.0.5', OFFICE);
  }
  setClock(`${date} 19:00:00`);
  await c.modules.att.services.processing.processDay(f.staff.id, date);
}

before(async () => {
  setClock('2026-11-02 08:00:00');
  c = await boot();
  f = await orgFixture(c);
  await c.modules.lvo.services.locations.create(SYSTEM_HR, { name: 'Văn phòng', address: 'Hà Nội', lat: OFFICE.lat, lng: OFFICE.lng, radius: 150, forAttendance: true });
});
after(async () => {
  setClock(null);
  await closeDb();
});

test('SHR-04: chuỗi ngày đi làm liền, ngưỡng OT theo phần trăm giới hạn, phép năm trước sắp hết hạn', () => {
  const dates = new Set(['2026-11-03', '2026-11-04', '2026-11-05']);
  assert.deepEqual(workStreak(dates, '2026-11-05'), { length: 3, start: '2026-11-03' });
  assert.deepEqual(workStreak(dates, '2026-11-06'), { length: 3, start: '2026-11-03' });
  assert.equal(workStreak(dates, '2026-11-08').length, 0);
  const alerts = overloadAlerts({
    employeeIds: [1, 2],
    today: '2026-11-05',
    otMonth: new Map([[1, 32 * 60], [2, 31 * 60]]),
    otYear: new Map(),
    limits: { month: 40, year: 200, percent: 80 },
    workedDates: new Map([[2, dates]]),
    streakDays: 3,
    carry: [{ employeeId: 1, remaining: 2.5, expiry: '2026-11-30' }, { employeeId: 9, remaining: 1, expiry: '2026-11-30' }],
  });
  assert.deepEqual(
    alerts.map((a) => [a.employeeId, a.kind, a.text]),
    [
      [1, 'OT_MONTH', 'OT tháng này 32/40 giờ'],
      [2, 'STREAK', 'Đã làm 3 ngày liền không nghỉ'],
      [1, 'CARRY', 'Còn 2.5 ngày phép năm trước, hết hạn 30/11/2026'],
    ],
  );
});

test('HOME-04: sinh nhật, kỷ niệm trong tháng và người mới; không lộ năm sinh', () => {
  const person = (id: number, birthDate: string, joinDate: string) => ({ id, fullName: `NV ${id}`, departmentName: 'KT', avatarFileId: null, birthDate, joinDate });
  const result = celebrations([person(1, '1990-11-20', '2020-11-10'), person(2, '1995-11-05', '2026-10-25'), person(3, '1992-03-01', '2024-01-01')], '2026-11-05');
  assert.deepEqual(result.birthdays.map((b) => [b.id, b.day, b.isToday]), [[2, '11-05', true], [1, '11-20', false]]);
  assert.equal(JSON.stringify(result.birthdays).includes('1990'), false);
  assert.deepEqual(result.anniversaries.map((a) => [a.id, a.years]), [[1, 6]]);
  assert.deepEqual(result.newcomers.map((n) => n.id), [2]);
});

test('HOME-01: HR đăng tin cả công ty hoặc theo phòng ban; người ngoài phòng không thấy; HR biết ai chưa đọc', async () => {
  const all = await news().create(await hr(), { title: 'Lịch nghỉ Tết', body: 'Nghỉ từ 14/02', pinned: true, departmentIds: [], visibleUntil: null });
  const other = (await c.modules.core.services.org.createDepartment(SYSTEM_HR, { code: 'KD', name: 'Kinh doanh', parentId: null, headEmployeeId: null, description: null }))!;
  await news().create(await hr(), { title: 'Họp phòng Kinh doanh', body: 'Thứ 2', pinned: false, departmentIds: [other.id], visibleUntil: null });
  await assert.rejects(async () => news().create(await hr(), { title: 'Cũ', body: 'x', pinned: false, departmentIds: [], visibleUntil: '2026-11-01' }), /từ hôm nay/);

  const seen = await news().list(await staff());
  assert.deepEqual(seen.map((a) => [a.title, a.read]), [['Lịch nghỉ Tết', false]]);
  assert.ok((await notices('staff@test.vn')).includes('Thông báo mới: Lịch nghỉ Tết'));
  await news().markRead(await staff(), all.id);
  assert.equal((await news().list(await staff()))[0].read, true);

  const hrView = await news().list(await hr());
  assert.equal(hrView.length, 2);
  const readers = await news().readers(all.id);
  assert.equal(readers.find((r) => r.employeeId === f.staff.id)?.readAt !== null, true);
  assert.equal(readers.find((r) => r.employeeId === f.manager.id)?.readAt, null);
});

test('HOME-02: việc cần làm gồm ca thiếu chấm công còn điều chỉnh được và đơn bị yêu cầu bổ sung', async () => {
  await punch('2026-11-02', ['08:00', '13:00', '17:00']);
  setClock('2026-11-03 09:00:00');
  await c.modules.att.services.processing.finalizeDue();
  const todos = await home().todos(await staff());
  const missing = todos.find((t) => t.kind === 'missing');
  assert.equal(missing?.title, '1 ca thiếu chấm công chưa điều chỉnh');
  assert.match(missing!.detail, /02\/11 ca SA/);

  const shiftId = (await c.modules.att.services.timesheet.dayDetail(await hr(), f.staff.id, '2026-11-02')).shifts[0].shiftId;
  const adjustment = await c.modules.att.services.adjustments.create(await staff(), { date: '2026-11-02', shiftId, kind: 'OUT', checkIn: null, checkOut: '12:00', reason: 'Quên chấm' });
  await c.modules.att.services.adjustments.requestInfo(await manager(), adjustment.id, 'Gửi ảnh camera giúp anh');
  const after = await home().todos(await staff());
  assert.equal(after.some((t) => t.kind === 'missing'), false);
  assert.ok(after.some((t) => t.kind === 'supplement' && t.title.includes('cần bổ sung thông tin')));
});

test('HOME-03: Manager, HR thấy danh sách ai vắng, đi muộn hôm nay; nhân viên không xem được', async () => {
  setClock('2026-11-04 08:20:00');
  await c.modules.att.services.punchService.webPunch(await staff(), '10.0.0.5', OFFICE);
  setClock('2026-11-04 10:30:00');
  const today = await home().absentToday(await manager());
  assert.ok(today.late.some((p) => p.employeeId === f.staff.id && p.lateMinutes > 0));
  assert.ok((await home().absentToday(await hr())).late.length >= 1);
  await expectCode('FORBIDDEN', async () => home().absentToday(await staff()));
});

test('SHR-04: làm liền quá ngưỡng thì hiện trên Tổng quan theo phạm vi và chỉ báo một lần', async () => {
  await saveSetting('alerts.streak_days', 3);
  // 04/11 đi muộn (vẫn là ngày đi làm), 05 và 06/11 đủ công: chuỗi 3 ngày.
  await punch('2026-11-04', ['12:00', '13:00', '17:00']);
  for (const date of ['2026-11-05', '2026-11-06']) await punch(date, ['08:00', '12:00', '13:00', '17:00']);
  setClock('2026-11-06 19:30:00');
  const mine = await home().alerts(await staff());
  assert.ok(mine.some((a) => a.kind === 'STREAK' && a.employeeId === f.staff.id));
  assert.ok((await home().alerts(await manager())).some((a) => a.employeeId === f.staff.id));
  assert.equal((await home().alerts(await staff())).every((a) => a.employeeId === f.staff.id), true);

  await home().runAlerts();
  await home().runAlerts();
  const staffNotices = (await notices('staff@test.vn')).filter((t) => t.startsWith('Cảnh báo: Đã làm'));
  assert.equal(staffNotices.length, 1);
  assert.equal((await notices('manager@test.vn')).filter((t) => t.includes('ngày liền không nghỉ')).length, 1);
});

test('Trang Tổng quan của HR và System Admin', async () => {
  const tasks = await home().hrTasks(await hr());
  assert.equal(typeof tasks.contractsExpiring, 'number');
  assert.deepEqual(tasks.confirmations, []);
  const admin = await home().adminOverview();
  assert.ok(admin.accounts.some((a) => a.status === 'ACTIVE'));
  assert.ok(admin.audit.length > 0);
});
