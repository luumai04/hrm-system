import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import * as leaveRepo from '../src/modules/lvo/models/leave.repo.ts';
import { setClock } from '../src/shared/clock.ts';
import { saveSetting } from '../src/shared/settings.ts';
import { actorOf, boot, closeDb, expectCode, orgFixture } from './helpers.ts';

// Hạn dùng phép năm trước chuyển sang xét theo ngày nghỉ, không theo ngày duyệt (chủ dự án chốt 02/01/2027).
let c: Awaited<ReturnType<typeof boot>>;
let f: Awaited<ReturnType<typeof orgFixture>>;
const att = () => c.modules.att.services;
const lvo = () => c.modules.lvo.services;
const hr = () => actorOf('hr@test.vn');
const leave = async (fromDate: string, toDate = fromDate) => ({ typeId: (await lvo().leaves.types()).find((t) => t.code === 'P')!.id, fromDate, toDate, firstSession: 'ALL' as const, lastSession: 'ALL' as const, reason: 'Việc nhà' });
const figures = async (id: number) => {
  const b = await lvo().balance.myBalance(await hr(), id, 2026);
  return { carryUsed: b.carryUsed, carryExpired: b.carryExpired, used: b.used, available: b.available };
};
const newDay = async (date: string) => {
  setClock(`${date} 09:00:00`);
  await att().scheduleService.runDailyJobs();
  await lvo().balance.runDailyJobs();
};

before(async () => {
  setClock('2026-03-02 09:00:00');
  c = await boot();
  f = await orgFixture(c);
  await saveSetting('lvo.carry_expiry', '31/03');
  await saveSetting('lvo.grant_method', 'YEARLY');
});
after(async () => {
  setClock(null);
  await closeDb();
});

// Người có đúng annual ngày phép năm nay và carry ngày năm trước chuyển sang, hạn 31/03.
async function person(email: string, annual: number, carry: number) {
  setClock('2026-03-02 09:00:00');
  const p = await f.person(email, 'EMPLOYEE', { managerId: f.manager.id });
  await lvo().balance.runDailyJobs();
  const balance = await lvo().balance.ensureBalance(p.id, 2026);
  await leaveRepo.updateBalance(balance.id, { adjusted: annual - balance.granted, carry, carryExpiry: '2026-03-31' });
  return { id: p.id, me: () => actorOf(email) };
}
const manager = () => actorOf('manager@test.vn');

test('Nghỉ tháng 4 duyệt trong tháng 3 trừ phép năm nay, không dùng phép năm trước', async () => {
  const p = await person('tu@test.vn', 5, 3);
  const r = await lvo().leaves.createDefault(await p.me(), await leave('2026-04-02'));
  await lvo().leaves.approve(await manager(), r.id);
  assert.deepEqual(await figures(p.id), { carryUsed: 0, carryExpired: 0, used: 1, available: 7 });
});

test('Đơn vắt qua hạn: phần trước hạn dùng phép năm trước, phần sau trừ phép năm nay', async () => {
  const p = await person('vat@test.vn', 5, 3);
  const r = await lvo().leaves.createDefault(await p.me(), await leave('2026-03-30', '2026-04-02'));
  await lvo().leaves.approve(await manager(), r.id);
  assert.deepEqual(await figures(p.id), { carryUsed: 2, carryExpired: 0, used: 2, available: 4 });
  await lvo().leaves.cancel(await hr(), r.id, 'Hoãn');
  assert.deepEqual(await figures(p.id), { carryUsed: 0, carryExpired: 0, used: 0, available: 8 });
});

test('Hết phép năm nay thì không dùng phép năm trước để nghỉ sau hạn được, kể cả khi còn đơn khác chờ duyệt', async () => {
  const p = await person('het@test.vn', 1, 3);
  await expectCode('MSG-LVO-01', async () => lvo().leaves.createDefault(await p.me(), await leave('2026-04-01', '2026-04-02')));
  const preview = await lvo().leaves.preview(await p.me(), await leave('2026-04-01'));
  assert.deepEqual([preview.available, preview.afterLeave], [1, 0]);
  assert.equal((await lvo().leaves.preview(await p.me(), await leave('2026-03-16'))).available, 4);
  await lvo().leaves.createDefault(await p.me(), await leave('2026-04-01'));
  await expectCode('MSG-LVO-01', async () => lvo().leaves.createDefault(await p.me(), await leave('2026-04-02')));
  assert.equal((await lvo().leaves.createDefault(await p.me(), await leave('2026-03-16', '2026-03-18'))).days, 3);
});

test('Nghỉ tháng 3, sang tháng 4 mới duyệt: vẫn dùng phép năm trước dù đã ghi hết hạn; hủy thì không dùng lại cho ngày sau hạn', async () => {
  const p = await person('tre@test.vn', 5, 3);
  const r = await lvo().leaves.createDefault(await p.me(), await leave('2026-03-30', '2026-03-31'));
  await newDay('2026-04-01');
  assert.equal((await figures(p.id)).carryExpired, 3);
  await lvo().leaves.approve(await manager(), r.id);
  assert.deepEqual(await figures(p.id), { carryUsed: 2, carryExpired: 1, used: 0, available: 5 });
  const ledger = await lvo().balance.ledger(await hr(), p.id, 2026);
  assert.equal(ledger.find((l) => l.kind === 'APPROVE')!.balanceAfter, 5);
  await lvo().leaves.cancel(await hr(), r.id, 'Không nghỉ nữa');
  await newDay('2026-04-02');
  assert.deepEqual(await figures(p.id), { carryUsed: 0, carryExpired: 3, used: 0, available: 5 });
});
