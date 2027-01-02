import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { setClock } from '../src/shared/clock.ts';
import { updateSettings } from '../src/shared/settings.ts';
import { actorOf, boot, closeDb, expectCode, orgFixture } from './helpers.ts';

// Rà soát nghiệp vụ 02/01/2027: hạn phép năm trước, việc tang, thai sản, HR hủy đơn tạo hộ nhầm.
let c: Awaited<ReturnType<typeof boot>>;
let f: Awaited<ReturnType<typeof orgFixture>>;
const lvo = () => c.modules.lvo.services;
const hr = () => actorOf('hr@test.vn');
const staff = () => actorOf('staff@test.vn');
const manager = () => actorOf('manager@test.vn');
const input = async (code: string, fromDate: string, toDate = fromDate) => ({
  typeId: (await lvo().leaves.types()).find((t) => t.code === code)!.id,
  fromDate,
  toDate,
  firstSession: 'ALL' as const,
  lastSession: 'ALL' as const,
  reason: 'Việc gia đình',
});

before(async () => {
  setClock('2026-10-20 09:00:00');
  c = await boot();
  f = await orgFixture(c);
  setClock('2026-11-16 09:00:00');
  await c.modules.att.services.scheduleService.runDailyJobs();
});
after(async () => {
  setClock(null);
  await closeDb();
});

test('Hạn dùng phép năm trước chỉ nhận ngày/tháng có thật, sai thì giữ giá trị cũ', async () => {
  const save = async (value: string) => (await updateSettings(await hr(), 'lvo', { 'lvo.carry_expiry': value })).find((s) => s.key === 'lvo.carry_expiry')!.value;
  for (const bad of ['31-12', '', 'cuối tháng 6', '31/02', '29/02', '00/05', '30/13', '1/6']) await expectCode('VALIDATION', () => save(bad));
  assert.equal(await save('31/03'), '31/03');
  assert.equal(await save('31/12'), '31/12');
});

test('Nghỉ việc riêng có lương: gửi lùi trong 7 ngày, không bắt buộc đính kèm', async () => {
  const row = await lvo().leaves.createDefault(await staff(), await input('VR', '2026-11-09'));
  assert.equal(row.status, 'PENDING');
  await expectCode('MSG-LVO-02', async () => lvo().leaves.createDefault(await staff(), await input('VR', '2026-11-06')));
});

test('Nghỉ thai sản: nghỉ dài ngày không trừ phép năm, không tính công, không nghỉ nửa ngày', async () => {
  const before = await lvo().balance.myBalance(await hr(), f.staff.id, 2026);
  const row = await lvo().leaves.createDefault(await staff(), await input('TS', '2026-11-23', '2027-05-22'));
  await lvo().leaves.approve(await manager(), row.id);
  assert.equal((await lvo().balance.myBalance(await hr(), f.staff.id, 2026)).available, before.available);
  setClock('2026-11-23 20:00:00');
  const day = await c.modules.att.services.timesheet.dayDetail(await hr(), f.staff.id, '2026-11-23');
  assert.ok(day.shifts.every((s) => s.status === 'UNPAID' && s.leaveCode === 'TS' && s.workValue === 0));
  setClock('2026-11-16 09:00:00');
  await expectCode('VALIDATION', async () => lvo().leaves.createDefault(await staff(), { ...(await input('TS', '2026-11-20')), firstSession: 'AM' as const, lastSession: 'AM' as const }));
});

test('HR hủy được đơn tạo hộ còn chờ duyệt kèm lý do; đơn nhân viên tự gửi thì không', async () => {
  const mistaken = await lvo().leaves.createDefault(await hr(), await input('KL', '2026-11-18'), { employeeId: f.staff.id });
  assert.equal((await lvo().leaves.trail(await hr(), mistaken.id)).canCancel, true);
  assert.equal((await lvo().leaves.trail(await staff(), mistaken.id)).canCancel, true);
  await expectCode('VALIDATION', async () => lvo().leaves.cancel(await hr(), mistaken.id));
  assert.equal((await lvo().leaves.cancel(await hr(), mistaken.id, 'Chọn nhầm người'))?.status, 'CANCELLED');

  const own = await lvo().leaves.createDefault(await staff(), await input('KL', '2026-11-19'));
  assert.equal((await lvo().leaves.trail(await hr(), own.id)).canCancel, false);
  await expectCode('FORBIDDEN', async () => lvo().leaves.cancel(await hr(), own.id, 'Không được'));
  assert.equal((await lvo().leaves.cancel(await staff(), own.id))?.status, 'CANCELLED');
});
