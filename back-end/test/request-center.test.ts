import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { personalSchema } from '../src/modules/core/models/employee.validation.ts';
import { findTypeByCode } from '../src/modules/lvo/models/leave.repo.ts';
import { setClock } from '../src/shared/clock.ts';
import { parse } from '../src/shared/http.ts';
import { actorOf, boot, closeDb, orgFixture } from './helpers.ts';

// Màn Đơn từ đọc một danh sách từ LVO, gom theo 3 nhóm đơn (chốt 17/12/2026).
let c: Awaited<ReturnType<typeof boot>>;
let f: Awaited<ReturnType<typeof orgFixture>>;

const staff = () => actorOf('staff@test.vn');
const listOf = async (email: string) => c.modules.lvo.services.requestCenter.list(await actorOf(email));

before(async () => {
  setClock('2026-12-14 09:00:00');
  c = await boot();
  f = await orgFixture(c);
  await f.person('other@test.vn', 'EMPLOYEE');
  const { lvo, att, core } = c.modules;

  const location = await lvo.services.locations.create(await actorOf('manager@test.vn'), { name: 'Chi nhánh Đà Nẵng', address: 'Đà Nẵng', lat: 16.05, lng: 108.2, radius: 200 });
  const unpaid = (await findTypeByCode('KL'))!.id;
  await lvo.services.leaves.create(await staff(), { typeId: unpaid, fromDate: '2026-12-21', toDate: '2026-12-22', firstSession: 'ALL', lastSession: 'ALL', reason: 'Việc nhà' }, []);
  await lvo.services.onsite.create(await staff(), { kind: 'CUSTOMER', title: 'Triển khai', locationId: location.id, fromDate: '2026-12-28', toDate: '2026-12-28', purpose: 'Gặp khách', memberIds: [], requestTypeId: null });
  await att.services.ot.create(await staff(), { date: '2026-12-15', startTime: '18:00', endTime: '19:00', reason: 'Trực hệ thống' });
  await core.services.resignations.create(await staff(), { lastDate: '2027-01-29', reason: 'Chuyển chỗ ở' });
  const row = (await core.services.employees.detail(await staff(), f.staff.id)) as unknown as Record<string, unknown>;
  await core.services.profileRequests.create(await staff(), parse(personalSchema, { ...row, major: 'Công nghệ thông tin' }), 'Bổ sung bằng', []);
});

after(async () => {
  setClock(null);
  await closeDb();
});

test('một danh sách gồm đơn của cả ba nhóm, mỗi đơn kèm đường dẫn để duyệt', async () => {
  const items = await listOf('staff@test.vn');
  assert.deepEqual(
    items.map((i) => [i.kind, i.group]).sort(),
    [['leave', 'Đơn vắng mặt'], ['onsite', 'Đơn vắng mặt'], ['ot', 'Đơn sửa công'], ['profile', 'Đơn nhân sự'], ['resignation', 'Đơn nhân sự']],
  );
  for (const item of items) assert.match(item.path, new RegExp(`/${item.id}$`));
  const of = (kind: string) => items.find((i) => i.kind === kind)!;
  assert.equal(of('leave').path.startsWith('/lvo/leave/'), true);
  assert.equal(of('leave').title, 'Nghỉ không lương');
  assert.equal(of('leave').when, '21/12/2026 – 22/12/2026, 2 ngày');
  assert.deepEqual(of('leave').dates, ['2026-12-21', '2026-12-22']);
  assert.equal(of('onsite').when, '28/12/2026, Chi nhánh Đà Nẵng');
  assert.equal(of('ot').when, '15/12/2026, 18:00–19:00');
  assert.equal(of('resignation').when, 'Ngày nghỉ việc dự kiến 29/01/2027');
  assert.equal(of('profile').profile!.changes.length, 1);
  assert.deepEqual(items.map((i) => i.createdAt), items.map((i) => i.createdAt).toSorted().reverse());
});

test('phạm vi và quyền xem giữ như từng loại đơn', async () => {
  assert.deepEqual(await listOf('other@test.vn'), []);
  assert.deepEqual((await listOf('manager@test.vn')).map((i) => i.kind).filter((k) => k === 'leave' || k === 'ot').sort(), ['leave', 'ot']);
  const actor = await staff();
  const { 'att.ot': _ot, ...perms } = actor.perms;
  const withoutOt = await c.modules.lvo.services.requestCenter.list({ ...actor, perms });
  assert.equal(withoutOt.some((i) => i.kind === 'ot'), false);
  assert.equal(withoutOt.length, 4);
});

test('khoảng ngày: đơn nghỉ quá 365 ngày và OT quá 120 ngày không còn trong danh sách', async () => {
  setClock('2029-01-01 09:00:00');
  const kinds = (await listOf('staff@test.vn')).map((i) => i.kind);
  assert.equal(kinds.includes('leave'), false);
  assert.equal(kinds.includes('ot'), false);
  assert.equal(kinds.includes('resignation'), true);
  setClock('2026-12-14 09:00:00');
});
