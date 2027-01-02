import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { StatusChange } from '../src/modules/core/services/employee.service.ts';
import { setClock } from '../src/shared/clock.ts';
import { actorOf, boot, closeDb, expectCode, orgFixture, SYSTEM_HR } from './helpers.ts';

// Ngày tạm nghỉ không trừ phép; không ai tự điều chỉnh phép của mình (chủ dự án chốt 02/01/2027).
let c: Awaited<ReturnType<typeof boot>>;
let f: Awaited<ReturnType<typeof orgFixture>>;
const core = () => c.modules.core.services;
const att = () => c.modules.att.services;
const lvo = () => c.modules.lvo.services;
const hr = () => actorOf('hr@test.vn');
const status = (id: number, change: StatusChange) => core().employees.changeStatus(SYSTEM_HR, id, change);
const usedOf = async (id: number) => (await lvo().balance.myBalance(await hr(), id, 2026)).used;
const daysOf = async (id: number) => (await lvo().leaves.detail(await hr(), id)).days.map((d) => d.date);

before(async () => {
  setClock('2026-11-02 09:00:00');
  c = await boot();
  f = await orgFixture(c);
});
after(async () => {
  setClock(null);
  await closeDb();
});

async function personWithLeave(email: string, fromDate: string, toDate: string) {
  const person = await f.person(email, 'EMPLOYEE', { managerId: f.manager.id });
  await lvo().balance.runDailyJobs();
  const typeId = (await lvo().leaves.types()).find((t) => t.code === 'P')!.id;
  const input = { typeId, fromDate, toDate, firstSession: 'ALL' as const, lastSession: 'ALL' as const, reason: 'Việc riêng' };
  const leave = (await lvo().leaves.createDefault(await hr(), input, { employeeId: person.id, autoApprove: true }))!;
  return { person, leave, input };
}

test('Hẹn tạm nghỉ trùng đơn đã duyệt: hoàn phép các ngày trùng; hủy lịch tạm nghỉ thì trừ lại', async () => {
  const { person, leave } = await personWithLeave('hen@test.vn', '2026-11-16', '2026-11-18');
  assert.equal(await usedOf(person.id), 3);
  await status(person.id, { action: 'SUSPEND', from: '2026-11-17', to: '2026-11-30', reason: 'Việc riêng' });
  assert.deepEqual([await usedOf(person.id), await daysOf(leave.id)], [1, ['2026-11-16']]);
  await status(person.id, { action: 'CANCEL_SUSPEND', reason: 'Đổi ý' });
  assert.deepEqual([await usedOf(person.id), (await daysOf(leave.id)).length], [3, 3]);
});

test('Đi làm lại sớm: chỉ trừ lại những ngày sau khi quay lại', async () => {
  const { person, leave } = await personWithLeave('som@test.vn', '2026-11-04', '2026-11-06');
  await status(person.id, { action: 'SUSPEND', from: '2026-11-02', to: '2026-11-30', reason: 'Việc riêng' });
  assert.deepEqual([await usedOf(person.id), await daysOf(leave.id)], [0, []]);
  setClock('2026-11-05 09:00:00');
  await status(person.id, { action: 'RESUME', reason: 'Quay lại sớm' });
  assert.deepEqual([await usedOf(person.id), await daysOf(leave.id)], [2, ['2026-11-05', '2026-11-06']]);
  setClock('2026-11-02 09:00:00');
});

test('Tạo đơn nghỉ trùng lịch tạm nghỉ: chỉ tính ngày ngoài đợt tạm nghỉ', async () => {
  const { person, input } = await personWithLeave('tao@test.vn', '2026-11-09', '2026-11-09');
  await status(person.id, { action: 'SUSPEND', from: '2026-11-24', to: '2026-11-30', reason: 'Việc riêng' });
  const preview = await lvo().leaves.preview(await hr(), { ...input, fromDate: '2026-11-23', toDate: '2026-11-25' }, person.id);
  assert.equal(preview.total, 1);
});

test('Tạm nghỉ ghi lùi sang kỳ trước chưa chốt vẫn hoàn phép; kỳ đã chốt giữ nguyên', async () => {
  const open = await personWithLeave('lui@test.vn', '2026-11-25', '2026-11-26');
  setClock('2026-12-02 09:00:00');
  await status(open.person.id, { action: 'SUSPEND', from: '2026-11-25', to: '2026-12-31', reason: 'Việc riêng' });
  assert.equal(await usedOf(open.person.id), 0);

  setClock('2026-11-02 09:00:00');
  const closed = await personWithLeave('chot@test.vn', '2026-11-30', '2026-12-01');
  setClock('2026-12-02 09:00:00');
  await att().periods.close(await hr(), (await att().periods.ensurePeriod('2026-11-30')).id);
  await expectCode('MSG-CORE-08', () => status(closed.person.id, { action: 'SUSPEND', from: '2026-11-30', to: '2026-12-31', reason: 'Việc riêng' }));
  await status(closed.person.id, { action: 'SUSPEND', from: '2026-12-01', to: '2026-12-31', reason: 'Việc riêng' });
  assert.deepEqual([await usedOf(closed.person.id), await daysOf(closed.leave.id)], [1, ['2026-11-30']]);
  setClock('2026-11-02 09:00:00');
});

test('Không ai tự điều chỉnh số dư phép của mình, kể cả Admin; người khác có quyền điều chỉnh thay được', async () => {
  const admin = await f.person('admin2@test.vn', 'ADMIN');
  const input = { year: 2026, delta: 1, reason: 'Thử' };
  await expectCode('FORBIDDEN', async () => lvo().balance.adjust(await hr(), { ...input, employeeId: f.hr.id }));
  await expectCode('FORBIDDEN', async () => lvo().balance.adjust(await actorOf('admin2@test.vn'), { ...input, employeeId: admin.id }));
  assert.equal((await lvo().balance.adjust(await actorOf('admin2@test.vn'), { ...input, employeeId: f.hr.id }))!.adjusted, 1);
});
