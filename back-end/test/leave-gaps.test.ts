import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { setClock } from '../src/shared/clock.ts';
import * as punches from '../src/modules/att/models/punch.repo.ts';
import { actorOf, boot, closeDb, expectCode, orgFixture } from './helpers.ts';

// Lỗ hổng nghiệp vụ về phép (chủ dự án chốt 30/12/2026): nghỉ dài quá phần lịch đã sinh, phép chuyển năm, đơn nghỉ vắt năm.
let c: Awaited<ReturnType<typeof boot>>;
let f: Awaited<ReturnType<typeof orgFixture>>;
const att = () => c.modules.att.services;
const lvo = () => c.modules.lvo.services;
const hr = () => actorOf('hr@test.vn');
const typeId = async (code: string) => (await lvo().leaves.types()).find((t) => t.code === code)!.id;
const input = async (code: string, fromDate: string, toDate: string) => ({ typeId: await typeId(code), fromDate, toDate, firstSession: 'ALL' as const, lastSession: 'ALL' as const, reason: 'Việc gia đình' });
const daysOf = async (id: number) => (await lvo().leaves.detail(await hr(), id)).request.days;
const balanceOf = async (employeeId: number, year: number) => lvo().balance.myBalance(await hr(), employeeId, year);
const newDay = async (at: string) => {
  setClock(`${at} 09:00:00`);
  await att().scheduleService.runDailyJobs();
  await lvo().balance.runDailyJobs();
};

before(async () => {
  setClock('2026-10-05 09:00:00');
  c = await boot();
  f = await orgFixture(c);
  await lvo().balance.runDailyJobs();
});
after(async () => {
  setClock(null);
  await closeDb();
});

test('Đơn nghỉ dài: lịch sinh thêm tới đâu thì số ngày tính tiếp tới đó, không bị ghi vắng mặt', async () => {
  const person = await f.person('dai@test.vn', 'EMPLOYEE', { managerId: f.manager.id });
  const approved = await lvo().leaves.createDefault(await hr(), await input('KL', '2026-10-12', '2026-12-11'), { employeeId: person.id, autoApprove: true });
  assert.equal(approved.days, 29);
  await newDay('2026-11-02');
  assert.equal(await daysOf(approved.id), 45);
  await att().processing.processDay(person.id, '2026-11-02');
  setClock('2026-12-10 09:00:00');
  await att().processing.processDay(person.id, '2026-12-09');
  assert.deepEqual([...new Set((await punches.resultsOfDay(person.id, '2026-12-09')).map((r) => r.result.status))], ['UNPAID']);
  setClock('2026-11-02 09:00:00');
});

test('Đơn dài còn chờ duyệt cũng tính tiếp số ngày khi lịch sinh thêm', async () => {
  await f.person('cho@test.vn', 'EMPLOYEE', { managerId: f.manager.id });
  const pending = await lvo().leaves.createDefault(await actorOf('cho@test.vn'), await input('KL', '2026-12-14', '2026-12-25'));
  assert.equal(pending.days, 4);
  assert.equal((await lvo().leaves.preview(await actorOf('cho@test.vn'), await input('KL', '2026-12-28', '2026-12-31')).catch(() => null))?.scheduledUntil, '2026-12-17');
  await newDay('2026-11-16');
  assert.equal(await daysOf(pending.id), 10);
});

test('Xem trước đơn năm sau không chốt phép chuyển; sang năm mới mới chốt theo số còn lại thật', async () => {
  await newDay('2026-12-14');
  const staff = f.staff.id;
  const free = (await balanceOf(staff, 2026)).available;
  await lvo().balance.adjust(await hr(), { employeeId: staff, year: 2026, delta: 4 - free, reason: 'Số dư thử' });
  const preview = await lvo().leaves.preview(await actorOf('staff@test.vn'), await input('P', '2027-01-11', '2027-01-11'));
  assert.equal(preview.available, 4);
  await lvo().balance.adjust(await hr(), { employeeId: staff, year: 2026, delta: -3, reason: 'Đã dùng thêm' });
  assert.equal((await balanceOf(staff, 2027)).available, 1);
});

test('Đơn nghỉ vắt năm: ngày của năm nào trừ phép năm đó, hủy thì hoàn đúng năm', async () => {
  const staff = f.staff.id;
  await lvo().balance.adjust(await hr(), { employeeId: staff, year: 2026, delta: 6, reason: 'Số dư thử' });
  // 30, 31/12/2026 và 01, 04, 05, 06/01/2027: đang còn 7 ngày năm 2026, chuyển tối đa 5.
  const r = await lvo().leaves.createDefault(await actorOf('staff@test.vn'), await input('P', '2026-12-30', '2027-01-06'));
  assert.equal(r.days, 6);
  await lvo().leaves.approve(await actorOf('manager@test.vn'), r.id);
  assert.deepEqual([(await balanceOf(staff, 2026)).used, (await balanceOf(staff, 2027)).used], [2, 4]);
  // Bốn ngày của 2027 lấy từ phần sẽ chuyển sang, nên năm 2026 chỉ còn dùng được 1 ngày.
  assert.deepEqual([(await balanceOf(staff, 2026)).available, (await balanceOf(staff, 2027)).available], [1, 1]);
  await expectCode('MSG-LVO-01', async () => lvo().leaves.createDefault(await actorOf('staff@test.vn'), await input('P', '2026-12-21', '2026-12-22')));

  await newDay('2027-01-04');
  const settled = await balanceOf(staff, 2027);
  assert.deepEqual([settled.carry, settled.carryUsed, settled.used], [5, 4, 0]);
  await lvo().leaves.cancel(await hr(), r.id, 'Hoãn nghỉ');
  assert.deepEqual([(await balanceOf(staff, 2026)).used, (await balanceOf(staff, 2027)).available], [0, settled.available + 4]);
  assert.equal((await balanceOf(staff, 2027)).carry, 5);
});

test('Sang năm mới, đơn bổ sung cho năm cũ làm giảm phép đã chuyển để không dùng hai lần', async () => {
  setClock('2026-12-28 09:00:00');
  const person = await f.person('bu@test.vn', 'EMPLOYEE', { managerId: f.manager.id });
  await lvo().balance.runDailyJobs();
  const free = (await balanceOf(person.id, 2026)).available;
  await lvo().balance.adjust(await hr(), { employeeId: person.id, year: 2026, delta: 3 - free, reason: 'Số dư thử' });
  await newDay('2027-01-04');
  assert.equal((await balanceOf(person.id, 2027)).carry, 3);
  await lvo().leaves.createDefault(await hr(), await input('P', '2026-12-31', '2026-12-31'), { employeeId: person.id, autoApprove: true });
  assert.equal((await balanceOf(person.id, 2027)).carry, 2);
});
