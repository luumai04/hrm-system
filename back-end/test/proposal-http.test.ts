import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { createApp } from '../src/app.ts';
import { setClock } from '../src/shared/clock.ts';
import { boot, closeDb, orgFixture } from './helpers.ts';

// Tạo đơn đề xuất qua API bằng câu trả lời theo form (bước 7.1).
let c: Awaited<ReturnType<typeof boot>>;
let server: Server;
let base: string;
let staff = '';
let hr = '';

async function login(email: string) {
  const { hashPassword } = await import('../src/modules/core/services/auth.service.ts');
  const accounts = await import('../src/modules/core/models/account.repo.ts');
  await accounts.setPassword((await accounts.findUserByEmail(email))!.id, hashPassword('Test@123'), false);
  const res = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'Test@123' }) });
  return res.headers.get('set-cookie')!.split(';')[0]!;
}
const call = (cookie: string, method: string, path: string, body?: unknown) => fetch(`${base}/api${path}`, { method, headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: body ? JSON.stringify(body) : undefined });

before(async () => {
  setClock('2026-12-18 09:00:00');
  c = await boot();
  await orgFixture(c);
  await new Promise<void>((resolve) => {
    server = createApp(c).listen(0, () => resolve());
  });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  staff = await login('staff@test.vn');
  hr = await login('hr@test.vn');
});
after(async () => {
  setClock(null);
  server.close();
  await closeDb();
});

test('Danh sách loại đang dùng kèm biểu mẫu; gửi đơn bằng câu trả lời; thiếu trường thì 422 kèm lỗi theo trường', async () => {
  const types = (await (await call(staff, 'GET', '/request-types/active?base=proposal')).json()) as { id: number; code: string; form: { fields: { key: string }[] }; version: number }[];
  const type = types.find((t) => t.code === 'DXTB')!;
  assert.deepEqual(type.form.fields.map((f) => f.key), ['title', 'reason', 'amount', 'attachment']);

  const ok = await call(staff, 'POST', '/proposals', { requestTypeId: type.id, answers: { title: 'Mua ghế', reason: 'Ghế cũ gãy', amount: 3000000 } });
  assert.equal(ok.status, 201);
  assert.equal(((await ok.json()) as { title: string }).title, 'Mua ghế');

  const bad = await call(staff, 'POST', '/proposals', { requestTypeId: type.id, answers: { title: 'Mua ghế' } });
  assert.equal(bad.status, 422);
  const { error } = (await bad.json()) as { error: { message: string; details: { issues: { field: string }[] } } };
  assert.match(error.message, /Nội dung/);
  assert.deepEqual(error.details.issues.map((i) => i.field), ['reason', 'amount']);
  // Gửi kiểu cũ (tiêu đề, nội dung rời) không còn được nhận.
  assert.equal((await call(staff, 'POST', '/proposals', { requestTypeId: type.id, title: 'a', reason: 'b' })).status, 422);
});

test('HR lấy biểu mẫu mặc định của đơn gốc để thêm loại đơn, kèm biểu mẫu riêng; nhân viên không có quyền', async () => {
  const template = (await (await call(hr, 'GET', '/request-types/form-template/proposal')).json()) as { form: { fields: unknown[] }; binding: Record<string, string>; spec: { params: { name: string }[] } };
  assert.deepEqual(template.spec.params.map((p) => p.name), ['title', 'reason', 'amount']);
  assert.equal(template.form.fields.length, 2);
  assert.equal((await call(staff, 'GET', '/request-types/form-template/proposal')).status, 403);
  assert.equal((await call(hr, 'GET', '/request-types/form-template/profile')).status, 200);

  const created = await call(hr, 'POST', '/request-types', { code: 'XE', name: 'Thuê xe', base: 'proposal', status: 'ACTIVE', form: { form: { fields: [...template.form.fields, { key: 'plate', type: 'text', label: 'Biển số', required: false }] }, binding: template.binding } });
  assert.equal(created.status, 201);
  const fields = ((await (await call(staff, 'GET', '/request-types/active?base=proposal')).json()) as { code: string; form: { fields: unknown[] } }[]).find((t) => t.code === 'XE')!.form.fields;
  assert.equal(fields.length, 3);

  // Tab Quy trình duyệt của loại vừa tạo: nhận cách duyệt lần lượt, nhân viên không sửa được.
  const id = ((await created.json()) as { id: number }).id;
  const levels = [{ mode: 'SEQUENCE', approvers: [{ kind: 'MANAGER' }, { kind: 'HEAD' }] }];
  assert.equal((await call(staff, 'PUT', `/request-types/${id}/workflow`, { levels })).status, 403);
  assert.equal((await call(hr, 'PUT', `/request-types/${id}/workflow`, { levels })).status, 200);
  assert.deepEqual(((await (await call(hr, 'GET', `/request-types/${id}/workflow`)).json()) as { levels: unknown }).levels, levels);
  assert.equal((await call(hr, 'PUT', `/request-types/${id}/workflow`, { levels: [{ mode: 'SAI', approvers: [{ kind: 'MANAGER' }] }] })).status, 422);
});
