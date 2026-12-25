import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Container } from '../src/container.ts';
import type { Actor } from '../src/shared/actor.ts';
import { setClock } from '../src/shared/clock.ts';
import { db } from '../src/shared/db.ts';
import * as approval from '../src/modules/core/models/approval.repo.ts';
import * as proposals from '../src/modules/core/models/proposal.repo.ts';
import { actorOf, boot, closeDb, level, orgFixture, roleIdOf, sendResignation, setDefaultLevels } from './helpers.ts';

let c: Container;
let boss: Actor;
let hr: Actor;
let staff: Actor;
let staffId: number;
let typeId: number;
let queries = 0;

const countQueries = async (run: () => Promise<unknown>) => {
  queries = 0;
  await run();
  return queries;
};
async function addProposals(count: number) {
  for (let i = 0; i < count; i += 1) await proposals.insert({ title: 'Mua chuột', reason: 'Hỏng', requestTypeId: typeId, code: `DX${queries}-${i}-${Math.random()}`, employeeId: staffId });
}

before(async () => {
  setClock('2026-12-02 08:00:00');
  c = await boot();
  const f = await orgFixture(c);
  staffId = f.staff.id;
  typeId = (await approval.findSystemType('proposal'))!.id;
  [boss, hr, staff] = [await actorOf('manager@test.vn'), await actorOf('hr@test.vn'), await actorOf('staff@test.vn')];
  const client = (db() as unknown as { $client: { query: (...args: unknown[]) => unknown } }).$client;
  const query = client.query.bind(client);
  client.query = (...args) => {
    queries += 1;
    return query(...args);
  };
});
after(async () => {
  setClock(null);
  await closeDb();
});

test('Hộp duyệt: mỗi đơn thêm vào không kéo theo hàng chục truy vấn', async () => {
  const home = c.modules.home.services.home;
  await addProposals(2);
  const few = await countQueries(() => home.inbox(boss));
  await addProposals(10);
  const many = await countQueries(() => home.inbox(boss));
  assert.equal((await home.inbox(boss)).length, 12);
  assert.ok((many - few) / 10 <= 1.5, `mỗi đơn thêm ${(many - few) / 10} truy vấn`);
});

test('Hộp duyệt: đúng người ở đúng cấp, kèm cấp hiện tại và cờ chờ bổ sung', async () => {
  const home = c.modules.home.services.home;
  await setDefaultLevels('resignation', [level('ANY', { kind: 'MANAGER' }), level('ANY', { kind: 'ROLE', roleId: await roleIdOf('HR') })]);
  const { resignations } = c.modules.core.services;
  const row = await sendResignation(c.modules.core.services, staff, '2026-12-31', 'Chuyển việc');
  const mine = async (actor: Actor) => (await home.inbox(actor)).filter((i) => i.type === 'resignation').map(({ id, level, levels, needsInfo }) => ({ id, level, levels, needsInfo }));
  assert.deepEqual(await mine(boss), [{ id: row.id, level: 1, levels: 2, needsInfo: false }]);
  assert.deepEqual(await mine(hr), []);
  await resignations.requestInfo(boss, row.id, 'Bàn giao cho ai?');
  assert.equal((await mine(boss))[0].needsInfo, true);
  assert.equal((await home.todos(staff)).filter((t) => t.kind === 'supplement').length, 1);
  await resignations.supplement(staff, row.id, 'Bàn giao cho Bình');
  await resignations.approve(boss, row.id);
  assert.deepEqual(await mine(boss), []);
  assert.deepEqual(await mine(hr), [{ id: row.id, level: 2, levels: 2, needsInfo: false }]);
});
