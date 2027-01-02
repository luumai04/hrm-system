import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { setClock } from '../src/shared/clock.ts';
import { actorOf, boot, closeDb, expectCode, level, orgFixture, sendOt, sendResignation, setDefaultLevels } from './helpers.ts';

// Người có tên trong quy trình duyệt nhưng không quản lý trực tiếp người gửi vẫn thấy đơn để duyệt,
// và xem lại được đơn mình đã duyệt (chủ dự án chốt 02/01/2027).
let c: Awaited<ReturnType<typeof boot>>;
let f: Awaited<ReturnType<typeof orgFixture>>;
const lvo = () => c.modules.lvo.services;
const head = () => actorOf('head@test.vn');
const outsider = () => actorOf('outsider@test.vn');
const staff = () => actorOf('staff@test.vn');
const codes = async (actor: Awaited<ReturnType<typeof actorOf>>) => (await lvo().requestCenter.list(actor)).map((r) => r.code);

async function leaveOn(date: string) {
  const typeId = (await lvo().leaves.types()).find((t) => t.code === 'P')!.id;
  return lvo().leaves.createDefault(await staff(), { typeId, fromDate: date, toDate: date, firstSession: 'ALL', lastSession: 'ALL', reason: 'Việc gia đình' });
}

before(async () => {
  setClock('2026-11-02 09:00:00');
  c = await boot();
  f = await orgFixture(c);
  const person = await f.person('head@test.vn', 'EMPLOYEE');
  await f.person('outsider@test.vn', 'MANAGER');
  for (const type of ['leave', 'ot', 'resignation'] as const) await setDefaultLevels(type, [level('ANY', { kind: 'EMPLOYEE', employeeId: person.id })]);
  await lvo().balance.runDailyJobs();
  await lvo().balance.adjust(await actorOf('hr@test.vn'), { employeeId: f.staff.id, year: 2026, delta: 10, reason: 'Số dư đầu kỳ' });
});
after(async () => {
  setClock(null);
  await closeDb();
});

test('Đơn nghỉ: người duyệt ngoài phạm vi thấy đơn trong danh sách, mở được chi tiết và lý do', async () => {
  const row = await leaveOn('2026-11-16');
  assert.deepEqual(await codes(await head()), [row.code]);
  const detail = await lvo().leaves.detail(await head(), row.id);
  assert.deepEqual([detail.request.reason, detail.canDecide], ['Việc gia đình', true]);
  assert.equal(await lvo().leaves.canReadFile(await head(), row.id), true);
});

test('Đã duyệt thì vẫn xem lại được đơn, kể cả khi quy trình đổi sang người khác', async () => {
  const row = await leaveOn('2026-11-17');
  await lvo().leaves.approve(await head(), row.id);
  await setDefaultLevels('leave', [level('ANY', { kind: 'MANAGER' })]);
  const waiting = await leaveOn('2026-11-18');
  const seen = await codes(await head());
  assert.ok(seen.includes(row.code));
  assert.ok(!seen.includes(waiting.code), 'đơn chưa từng duyệt, không còn tên trong quy trình thì không thấy');
  assert.equal((await lvo().leaves.detail(await head(), row.id)).request.reason, 'Việc gia đình');
  assert.equal((await lvo().leaves.trail(await head(), row.id)).canDecide, false);
  await expectCode('FORBIDDEN', async () => lvo().leaves.detail(await head(), waiting.id));
});

test('Làm thêm giờ, xin nghỉ việc cũng hiện với người duyệt ngoài phạm vi', async () => {
  const ot = (await sendOt(c, await staff(), { date: '2026-11-12', startTime: '18:00', endTime: '20:00', reason: 'Chạy tiến độ' }))[0];
  const resignation = await sendResignation(c.modules.core.services, await staff(), '2026-12-31', 'Chuyển chỗ ở');
  const seen = await codes(await head());
  assert.ok(seen.includes(ot.code));
  assert.ok(seen.includes(resignation.code));
});

test('Người không có tên trong quy trình và không quản lý người gửi thì không thấy đơn nào', async () => {
  assert.deepEqual(await codes(await outsider()), []);
  const [row] = (await lvo().requestCenter.list(await staff())).filter((r) => r.kind === 'leave');
  await expectCode('FORBIDDEN', async () => lvo().leaves.detail(await outsider(), row.id));
  assert.equal(await lvo().leaves.canReadFile(await outsider(), row.id), false);
});
