import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { eq } from 'drizzle-orm';
import { findUserByEmail } from '../src/modules/core/index.ts';
import { setClock } from '../src/shared/clock.ts';
import { db } from '../src/shared/db.ts';
import { notifications } from '../src/shared/schema.ts';
import { actorOf, boot, closeDb, expectCode, orgFixture } from './helpers.ts';

// HR tạo hộ đơn nghỉ và duyệt luôn (Tài liệu nghiệp vụ, tạo đơn US-02, BR-CR-02, 03).
let c: Awaited<ReturnType<typeof boot>>;
let f: Awaited<ReturnType<typeof orgFixture>>;
const lvo = () => c.modules.lvo.services;
const att = () => c.modules.att.services;

const MONDAY = '2026-11-02';
const staff = () => actorOf('staff@test.vn');
const hr = () => actorOf('hr@test.vn');
const manager = () => actorOf('manager@test.vn');
const admin = () => actorOf('admin2@test.vn');

const input = async (date: string, code = 'P') => ({
  typeId: (await lvo().leaves.types()).find((t) => t.code === code)!.id,
  fromDate: date,
  toDate: date,
  firstSession: 'ALL' as const,
  lastSession: 'ALL' as const,
  reason: 'Nằm viện, không tự gửi đơn được',
});

const balanceOf = async () => lvo().balance.myBalance(await hr(), f.staff.id, 2026);

async function titlesFor(email: string) {
  const user = (await findUserByEmail(email))!;
  return (await db().select().from(notifications).where(eq(notifications.userId, user.id))).map((n) => n.title);
}

before(async () => {
  setClock('2026-10-05 09:00:00');
  c = await boot();
  f = await orgFixture(c);
  await f.person('admin2@test.vn', 'ADMIN');
  setClock(`${MONDAY} 09:00:00`);
  await lvo().balance.runDailyJobs();
  await lvo().balance.adjust(await hr(), { employeeId: f.staff.id, year: 2026, delta: 3, reason: 'Số dư đầu kỳ' });
});
after(async () => {
  setClock(null);
  await closeDb();
});

test('Chỉ HR được tạo hộ: Employee, Manager tạo cho người khác đều bị chặn', async () => {
  const leave = await input('2026-11-09');
  await expectCode('FORBIDDEN', async () => lvo().leaves.createDefault(await staff(), leave, { employeeId: f.hr.id }));
  await expectCode('FORBIDDEN', async () => lvo().leaves.createDefault(await manager(), leave, { employeeId: f.staff.id }));
  await expectCode('FORBIDDEN', async () => lvo().leaves.preview(await staff(), leave, f.hr.id));
  await expectCode('NOT_FOUND', async () => lvo().leaves.createDefault(await hr(), leave, { employeeId: 999_999 }));
});

test('Xem trước theo đúng người được chọn: số dư và người duyệt của nhân viên đó (BR-CR-02)', async () => {
  const leave = await input('2026-11-09');
  const forStaff = await lvo().leaves.preview(await hr(), leave, f.staff.id);
  assert.equal(forStaff.available, (await balanceOf()).available);
  assert.deepEqual(forStaff.approvers, [f.manager.fullName]);
  assert.deepEqual((await lvo().leaves.preview(await hr(), leave)).approvers, ['HR']);
});

test('Tạo hộ không duyệt luôn: đơn của nhân viên, chờ Quản lý duyệt, nhân viên và người duyệt đều được báo', async () => {
  const before = await balanceOf();
  const row = await lvo().leaves.createDefault(await hr(), await input('2026-11-09'), { employeeId: f.staff.id });
  assert.deepEqual([row.employeeId, row.status], [f.staff.id, 'PENDING']);
  assert.equal((await balanceOf()).held, before.held + 1);
  assert.ok((await titlesFor('staff@test.vn')).includes(`HR đã tạo hộ đơn nghỉ ${row.code} cho bạn`));
  assert.ok((await titlesFor('manager@test.vn')).includes('Có đơn nghỉ mới chờ duyệt'));
  assert.equal((await lvo().leaves.detail(await hr(), row.id)).history[0].action, 'Tạo hộ');
  assert.equal((await lvo().leaves.approve(await manager(), row.id))?.status, 'APPROVED');
});

test('Tạo hộ duyệt luôn: trừ phép, tính công nghỉ, quy trình ghi HR duyệt thay ở mọi cấp, báo Quản lý', async () => {
  const before = await balanceOf();
  const date = '2026-11-10';
  const row = (await lvo().leaves.createDefault(await hr(), await input(date), { employeeId: f.staff.id, autoApprove: true }))!;
  assert.equal(row.status, 'APPROVED');
  const after = await balanceOf();
  assert.equal(after.available, before.available - 1);
  assert.equal(after.held, before.held);
  setClock(`${date} 18:30:00`);
  assert.ok((await att().timesheet.dayDetail(await hr(), f.staff.id, date)).shifts.every((s) => s.status === 'LEAVE'));
  const trail = await lvo().leaves.trail(await hr(), row.id);
  assert.ok(trail.steps.every((s) => s.status === 'APPROVED' && s.actorName && s.note === 'HR duyệt thay khi tạo hộ'));
  assert.ok((await titlesFor('staff@test.vn')).includes(`Đơn nghỉ ${row.code} đã được duyệt`));
  assert.ok((await titlesFor('manager@test.vn')).some((t) => t.startsWith(`HR đã tạo và duyệt đơn nghỉ ${row.code}`)));
  setClock(`${MONDAY} 09:00:00`);
});

test('Tạo hộ được cho ngày đã qua; nhân viên tự gửi vẫn bị chặn; vẫn chặn khi không đủ số dư', async () => {
  const past = await input('2026-10-30');
  await expectCode('MSG-LVO-02', async () => lvo().leaves.createDefault(await staff(), past));
  const row = await lvo().leaves.createDefault(await hr(), past, { employeeId: f.staff.id });
  await lvo().leaves.cancel(await hr(), row.id, 'Tạo nhầm');
  await lvo().balance.adjust(await hr(), { employeeId: f.staff.id, year: 2026, delta: -(await balanceOf()).available, reason: 'Về 0 để kiểm thử' });
  await expectCode('MSG-LVO-01', async () => lvo().leaves.createDefault(await hr(), await input('2026-11-16'), { employeeId: f.staff.id, autoApprove: true }));
  await lvo().balance.adjust(await hr(), { employeeId: f.staff.id, year: 2026, delta: 5, reason: 'Trả lại số dư' });
});

test('HR hủy được đơn chờ duyệt đã tạo nhầm, hoàn chờ duyệt; Manager không hủy được đơn của nhân viên dưới quyền', async () => {
  const before = await balanceOf();
  const row = await lvo().leaves.createDefault(await hr(), await input('2026-11-17'), { employeeId: f.staff.id });
  await expectCode('FORBIDDEN', async () => lvo().leaves.cancel(await manager(), row.id, 'Không được'));
  await lvo().leaves.cancel(await hr(), row.id, 'Tạo nhầm người');
  assert.equal((await balanceOf()).held, before.held);
});

test('Không ai tự duyệt đơn của mình: HR đánh dấu duyệt luôn cho chính mình thì đơn vẫn chờ duyệt', async () => {
  await lvo().balance.adjust(await admin(), { employeeId: f.hr.id, year: 2026, delta: 2, reason: 'Số dư đầu kỳ' });
  const own = await lvo().leaves.createDefault(await hr(), await input('2026-11-18'), { employeeId: f.hr.id, autoApprove: true });
  assert.deepEqual([own.employeeId, own.status], [f.hr.id, 'PENDING']);
});

test('Kỳ công đã chốt thì HR cũng không tạo hộ được', async () => {
  const period = await att().periods.ensurePeriod('2026-10-15');
  await att().periods.close(await hr(), period.id);
  await expectCode('MSG-ATT-01', async () => lvo().leaves.createDefault(await hr(), await input('2026-10-28'), { employeeId: f.staff.id, autoApprove: true }));
});
