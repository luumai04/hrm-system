import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { audit } from '../src/shared/audit.ts';
import { setClock } from '../src/shared/clock.ts';
import { boot, closeDb, SYSTEM_HR } from './helpers.ts';

let c: Awaited<ReturnType<typeof boot>>;

before(async () => {
  setClock('2026-11-02 08:00:00');
  c = await boot();
  await audit(SYSTEM_HR, 'Đăng nhập thành công', 'user', 1);
  setClock('2026-11-03 23:59:30');
  await audit(SYSTEM_HR, 'Khóa tài khoản', 'user', 1);
  await audit(SYSTEM_HR, 'Duyệt đơn nghỉ', 'lvo.leave', 1);
  setClock('2026-11-04 00:00:00');
  await audit(SYSTEM_HR, 'Tạo hợp đồng', 'core.contract', 1);
  await audit(SYSTEM_HR, 'Tạo nhân viên', 'employee', 1);
});
after(async () => {
  setClock(null);
  await closeDb();
});

const actions = async (filter: Record<string, string>) =>
  (await c.modules.core.services.accounts.audit({ limit: 50, offset: 0, from: '2026-11-02', ...filter })).rows.map((r) => r.action);

test('Nhật ký thao tác lọc theo ngày, tính trọn ngày cuối', async () => {
  assert.deepEqual(await actions({ from: '2026-11-03', to: '2026-11-03' }), ['Duyệt đơn nghỉ', 'Khóa tài khoản']);
});

test('Nhật ký thao tác lọc theo nhóm: đăng nhập tách khỏi thao tác với tài khoản', async () => {
  assert.deepEqual(await actions({ group: 'login' }), ['Đăng nhập thành công']);
  assert.deepEqual(await actions({ group: 'system' }), ['Khóa tài khoản']);
  assert.deepEqual(await actions({ group: 'people' }), ['Tạo nhân viên', 'Tạo hợp đồng']);
  assert.deepEqual(await actions({ group: 'leave' }), ['Duyệt đơn nghỉ']);
});
