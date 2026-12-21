import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { eq } from 'drizzle-orm';
import { findUserByEmail } from '../src/modules/core/index.ts';
import { confirmationOpen, confirmationStatus } from '../src/modules/att/models/policy.ts';
import { setClock } from '../src/shared/clock.ts';
import { db } from '../src/shared/db.ts';
import { notifications } from '../src/shared/schema.ts';
import { actorOf, boot, closeDb, expectCode, orgFixture, sendAdjustment, SYSTEM_HR } from './helpers.ts';

// ATT-06 xác nhận bảng công (chủ dự án chốt 17/11/2026): mở sau khi kỳ kết thúc, không chặn chốt kỳ,
// quá hạn coi như đồng ý; trong đợt xác nhận được điều chỉnh ngày đã quá hạn BR-ATT-14.
let c: Awaited<ReturnType<typeof boot>>;
let f: Awaited<ReturnType<typeof orgFixture>>;
const att = () => c.modules.att.services;
const staff = () => actorOf('staff@test.vn');
const manager = () => actorOf('manager@test.vn');
const hr = () => actorOf('hr@test.vn');
const OFFICE = { lat: 21.0285, lng: 105.8542, accuracy: 20 };
let periodId = 0;

const titlesFor = async (email: string) => {
  const user = (await findUserByEmail(email))!;
  return (await db().select().from(notifications).where(eq(notifications.userId, user.id))).map((n) => n.title);
};
const statusOf = async (employeeId: number) => (await att().confirmations.progress(await hr(), periodId)).rows.find((r) => r.employeeId === employeeId)?.status;

before(async () => {
  setClock('2026-11-02 09:00:00');
  c = await boot();
  f = await orgFixture(c);
  await c.modules.lvo.services.locations.create(SYSTEM_HR, { name: 'Văn phòng', address: '1 Tràng Tiền, Hà Nội', lat: OFFICE.lat, lng: OFFICE.lng, radius: 150, forAttendance: true });
  // Ngày 05/11 quên chấm ra ca sáng, để sau này báo sai và điều chỉnh.
  for (const time of ['08:00', '13:00', '17:00']) {
    setClock(`2026-11-05 ${time}:00`);
    await att().punchService.webPunch(await staff(), '10.0.0.5', OFFICE);
  }
  setClock('2026-11-05 19:00:00');
  await att().processing.processDay(f.staff.id, '2026-11-05');
  periodId = (await att().periods.ensurePeriod('2026-11-05')).id;
});
after(async () => {
  setClock(null);
  await closeDb();
});

test('Trạng thái xác nhận: đã xác nhận, đang báo sai, chờ, quá hạn coi như đồng ý', () => {
  assert.equal(confirmationStatus(true, true, true), 'CONFIRMED');
  assert.equal(confirmationStatus(false, true, true), 'FEEDBACK');
  assert.equal(confirmationStatus(false, false, false), 'WAITING');
  assert.equal(confirmationStatus(false, false, true), 'AUTO');
  const period = { status: 'OPEN', confirmOpenedAt: '2026-12-01 09:00:00', confirmDeadline: '2026-12-03' };
  assert.equal(confirmationOpen(period, '2026-12-03'), true);
  assert.equal(confirmationOpen(period, '2026-12-04'), false);
  assert.equal(confirmationOpen({ ...period, status: 'CLOSED' }, '2026-12-02'), false);
  assert.equal(confirmationOpen({ ...period, confirmOpenedAt: null }, '2026-12-02'), false);
});

test('Chỉ mở xác nhận khi kỳ đã kết thúc; mở thì báo mọi người có lịch trong kỳ', async () => {
  setClock('2026-11-30 09:00:00');
  await assert.rejects(async () => att().confirmations.open(await hr(), periodId, '2026-12-03'), /kỳ công đã kết thúc/);
  setClock('2026-12-01 09:00:00');
  await assert.rejects(async () => att().confirmations.open(await hr(), periodId, '2026-11-30'), /từ hôm nay trở đi/);
  // Nhân viên chưa thể xác nhận khi HR chưa mở.
  await assert.rejects(async () => att().confirmations.confirm(await staff(), periodId), /chưa mở hoặc đã hết hạn/);

  const state = await att().confirmations.open(await hr(), periodId, '2026-12-03');
  assert.equal(state.windowOpen, true);
  assert.ok(state.total >= 3);
  assert.equal(state.counts.WAITING, state.total);
  assert.ok((await titlesFor('staff@test.vn')).includes('Bảng công kỳ 11/2026 chờ bạn xác nhận'));
  const [mine] = await att().confirmations.mine(await staff());
  assert.equal(mine.period.id, periodId);
  assert.equal(mine.status, 'WAITING');
  assert.ok(mine.summary.standard > 0);
});

test('Báo sai: chỉ ngày trong kỳ, báo HR; còn phản hồi chờ xử lý thì chưa xác nhận được', async () => {
  await assert.rejects(async () => att().confirmations.sendFeedback(await staff(), periodId, { dates: ['2026-12-01'], content: 'Sai' }), /Chỉ chọn ngày trong kỳ/);
  const feedback = await att().confirmations.sendFeedback(await staff(), periodId, { dates: ['2026-11-05', '2026-11-05'], content: 'Quên chấm ra ca sáng' });
  assert.deepEqual(feedback.dates, ['2026-11-05']);
  assert.ok((await titlesFor('hr@test.vn')).some((t) => t.includes('báo sai bảng công kỳ 11/2026')));
  await assert.rejects(async () => att().confirmations.confirm(await staff(), periodId), /phản hồi chưa được HR xử lý/);
  assert.equal(await statusOf(f.staff.id), 'FEEDBACK');
});

test('Trong đợt xác nhận được điều chỉnh ngày đã quá hạn BR-ATT-14; hết đợt thì lại bị chặn', async () => {
  const shift = (await att().timesheet.dayDetail(await hr(), f.staff.id, '2026-11-05')).shifts[0];
  const input = { date: '2026-11-05', shiftId: shift.shiftId, kind: 'OUT' as const, checkIn: null, checkOut: '12:00', reason: 'Quên chấm ra' };
  const request = await sendAdjustment(c, await staff(), input);
  await att().adjustments.approve(await manager(), request.id);
  assert.equal((await att().timesheet.dayDetail(await hr(), f.staff.id, '2026-11-05')).shifts[0].status, 'FULL');

  setClock('2026-12-04 09:00:00');
  await expectCode('MSG-ATT-03', async () => sendAdjustment(c, await staff(), { ...input, shiftId: (await att().timesheet.dayDetail(await hr(), f.staff.id, '2026-11-05')).shifts[1].shiftId, kind: 'IN', checkIn: '13:00', checkOut: null }));
  setClock('2026-12-01 10:00:00');
});

test('HR xử lý phản hồi thì báo nhân viên; xác nhận xong không báo sai được nữa', async () => {
  const [feedback] = (await att().confirmations.progress(await hr(), periodId)).rows.find((r) => r.employeeId === f.staff.id)!.feedback;
  const resolved = await att().confirmations.resolve(await hr(), feedback.id, 'Đã duyệt điều chỉnh ca sáng 05/11');
  assert.equal(resolved!.status, 'RESOLVED');
  await assert.rejects(async () => att().confirmations.resolve(await hr(), feedback.id, 'Lần nữa'), /đã được xử lý/);
  assert.ok((await titlesFor('staff@test.vn')).includes('HR đã xử lý phản hồi bảng công của bạn'));

  const confirmed = await att().confirmations.confirm(await staff(), periodId);
  assert.equal(confirmed!.status, 'CONFIRMED');
  await assert.rejects(async () => att().confirmations.sendFeedback(await staff(), periodId, { dates: ['2026-11-06'], content: 'Sai' }), /đã xác nhận/);
});

test('Nhắc người chưa xác nhận; quá hạn coi như đồng ý; chốt kỳ không bị chặn, xem trước có số liệu', async () => {
  const { count } = await att().confirmations.remind(await hr(), periodId);
  const before = await att().confirmations.progress(await hr(), periodId);
  assert.equal(count, before.counts.WAITING);
  assert.ok((await titlesFor('manager@test.vn')).includes('Nhắc: xác nhận bảng công kỳ 11/2026'));

  setClock('2026-12-04 09:00:00');
  assert.equal(await statusOf(f.manager.id), 'AUTO');
  await assert.rejects(async () => att().confirmations.confirm(await manager(), periodId), /đã hết hạn/);
  await assert.rejects(async () => att().confirmations.remind(await hr(), periodId), /đã hết hạn/);

  const preview = await att().confirmations.summary(await hr(), periodId);
  assert.equal(preview.opened, true);
  assert.equal(preview.counts.CONFIRMED, 1);
  assert.equal(preview.openFeedback, 0);
  await att().periods.close(await hr(), periodId);
  assert.deepEqual(await att().confirmations.mine(await staff()), []);
});
