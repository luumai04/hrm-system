import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import * as punchRepo from '../src/modules/att/models/punch.repo.ts';
import { setClock } from '../src/shared/clock.ts';
import { actorOf, boot, closeDb, orgFixture, SYSTEM_HR } from './helpers.ts';

let c: Awaited<ReturnType<typeof boot>>;
let f: Awaited<ReturnType<typeof orgFixture>>;

before(async () => {
  setClock('2026-12-30 09:00:00');
  c = await boot();
  f = await orgFixture(c);
});
after(async () => {
  setClock(null);
  await closeDb();
});

const two = (n: number) => String(n).padStart(2, '0');
const list = async (email: string, filter: object) =>
  c.modules.att.services.punchService.list(await actorOf(email), { from: '2026-11-01', to: '2026-11-30', limit: 50, offset: 0, ...filter });

test('Lượt chấm: tháng có hơn 500 lượt vẫn xem được đủ qua các trang, mới nhất trước', async () => {
  for (let day = 1; day <= 30; day++) {
    for (let hour = 0; hour < 18; hour++) {
      await punchRepo.insertPunch({ employeeId: hour % 2 ? f.staff.id : f.manager.id, at: `2026-11-${two(day)} ${two(hour + 5)}:00:00`, source: 'DEVICE' } as never);
    }
  }
  const first = await list('hr@test.vn', {});
  assert.equal(first.total, 540);
  assert.equal(first.rows.length, 50);
  assert.equal(first.rows[0].at, '2026-11-30 22:00:00');
  const last = await list('hr@test.vn', { offset: 500 });
  assert.equal(last.rows.length, 40);
  assert.equal(last.rows.at(-1)!.at, '2026-11-01 05:00:00');
  assert.equal(last.rows.at(-1)!.employeeName, f.manager.fullName);
});

test('Lượt chấm: lọc theo phòng ban, vẫn trong phạm vi được xem', async () => {
  const other = (await c.modules.core.services.org.createDepartment(SYSTEM_HR, { code: 'KD', name: 'Kinh doanh', parentId: null, headEmployeeId: null, description: null }))!;
  assert.equal((await list('hr@test.vn', { departmentId: f.department.id })).total, 540);
  assert.equal((await list('hr@test.vn', { departmentId: other.id })).total, 0);
  assert.equal((await list('staff@test.vn', { departmentId: f.department.id })).total, 270);
});

test('Nhật ký thao tác: hiện tên loại đối tượng và tên đối tượng thay cho mã kỹ thuật', async () => {
  const accounts = c.modules.core.services.accounts;
  await c.modules.core.services.org.updatePosition(SYSTEM_HR, f.position.id, { name: 'Lập trình viên', description: 'Mô tả' });
  const { rows } = await accounts.audit({ limit: 200, offset: 0 });
  const find = (type: string, id: number) => rows.find((r) => r.objectType === type && r.objectId === String(id))!;
  assert.deepEqual([find('position', f.position.id).objectTypeName, find('position', f.position.id).objectName], ['Chức danh', 'Lập trình viên']);
  assert.deepEqual([find('employee', f.staff.id).objectTypeName, find('employee', f.staff.id).objectName], ['Nhân viên', f.staff.fullName]);
  assert.ok(rows.filter((r) => r.objectType === 'user').every((r) => r.objectTypeName === 'Tài khoản' && r.objectName?.includes('@')));
  assert.ok(rows.every((r) => !r.objectTypeName.includes('.')));
});
