import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { createApp } from '../src/app.ts';
import { setClock } from '../src/shared/clock.ts';
import type { EffectSpec, Field, FormSchema } from '../src/shared/form/index.ts';
import * as approvals from '../src/modules/core/models/approval.repo.ts';
import { actorOf, boot, closeDb, expectCode, orgFixture } from './helpers.ts';

// Phiên bản form của loại đơn (chủ dự án chốt 18/12/2026): mỗi lần Lưu là một phiên bản mới, không có nháp.
let c: Awaited<ReturnType<typeof boot>>;
let server: Server;
let base: string;

const versions = () => c.modules.core.services.formVersions;
const hr = () => actorOf('hr@test.vn');
const typeOf = async (code: string) => (await c.modules.core.services.workflows.listTypes()).find((t) => t.code === code)!;

// Loại đơn chưa có phiên bản nào, để các test không lẫn nhau. Mọi đơn gốc đã có form mặc định khi tạo loại,
// nên thêm thẳng vào bảng để có một loại trống.
const freshType = async (code: string, base = 'onsite' as const) => {
  const workflowId = (await c.modules.core.services.workflows.listWorkflows()).find((w) => w.defaultFor === base)!.id;
  return approvals.insertRequestType({ code, name: `Loại ${code}`, base, workflowId, description: null });
};

const field = (key: string, type: Field['type'], more: Partial<Field> = {}): Field => ({ key, type, label: `Trường ${key}`, required: false, ...more });
const form = (...fields: Field[]): FormSchema => ({ fields });

before(async () => {
  setClock('2026-12-18 09:00:00');
  c = await boot();
  await orgFixture(c);
  // Các test dưới đây kiểm tra phiên bản, không kiểm tra liên kết: bỏ tham số thật của đơn gốc để form nào cũng lưu được.
  for (const base of ['onsite', 'ot', 'adjustment', 'shift-change', 'late-early', 'resignation'] as const) versions().registerSpec(base, { params: [] });
  const { hashPassword } = await import('../src/modules/core/services/auth.service.ts');
  const accounts = await import('../src/modules/core/models/account.repo.ts');
  for (const email of ['staff@test.vn', 'hr@test.vn']) {
    const user = (await accounts.findUserByEmail(email))!;
    await accounts.setPassword(user.id, hashPassword('Test@123'), false);
  }
  await new Promise<void>((resolve) => {
    server = createApp(c).listen(0, () => resolve());
  });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(async () => {
  setClock(null);
  server.close();
  await closeDb();
});

test('Loại đơn chưa lưu form nào thì chưa có phiên bản', async () => {
  const type = await freshType('NOV');
  assert.equal(await versions().current(type.id), null);
  assert.deepEqual(await versions().history(type.id), []);
});

test('Lưu lần đầu là phiên bản 1, sửa nội dung là phiên bản mới, lưu y hệt thì không thêm phiên bản', async () => {
  const type = await freshType('FST');
  const first = await versions().save(await hr(), type.id, { form: form(field('a', 'text')) });
  assert.equal(first.version, 1);
  assert.equal(first.changed, true);

  const second = await versions().save(await hr(), type.id, { form: form(field('a', 'text'), field('b', 'date')) });
  assert.equal(second.version, 2);

  const same = await versions().save(await hr(), type.id, { form: form(field('a', 'text'), field('b', 'date')) });
  assert.equal(same.version, 2);
  assert.equal(same.changed, false);
  assert.equal((await versions().history(type.id)).length, 2);
});

test('Đổi mỗi thứ tự trường hay mỗi nhãn cũng là một phiên bản mới', async () => {
  const type = await freshType('ORD');
  await versions().save(await hr(), type.id, { form: form(field('a', 'text'), field('b', 'text')) });
  const swapped = await versions().save(await hr(), type.id, { form: form(field('b', 'text'), field('a', 'text')) });
  assert.equal(swapped.version, 2);
  const renamed = await versions().save(await hr(), type.id, { form: form(field('b', 'text', { label: 'Đổi tên' }), field('a', 'text')) });
  assert.equal(renamed.version, 3);
});

test('Lịch sử xếp mới nhất lên đầu; xem lại được đúng nội dung từng phiên bản', async () => {
  const type = await freshType('HIS');
  const one = form(field('a', 'text'));
  const two = form(field('a', 'text'), field('b', 'money'));
  await versions().save(await hr(), type.id, { form: one });
  await versions().save(await hr(), type.id, { form: two });

  const history = await versions().history(type.id);
  assert.deepEqual(history.map((h) => [h.version, h.fieldCount]), [[2, 2], [1, 1]]);
  assert.equal(history[0]!.createdByName.length > 0, true);

  assert.deepEqual((await versions().get(type.id, 1)).form, one);
  assert.deepEqual((await versions().current(type.id))!.form, two);
  await expectCode('NOT_FOUND', () => versions().get(type.id, 9));
});

test('Form sai không được lưu và báo từng lỗi theo trường', async () => {
  const type = await freshType('ERR');
  await assert.rejects(
    async () => versions().save(await hr(), type.id, { form: form(field('a', 'text'), field('a', 'text', { label: 'Khác' }), field('s', 'select')) }),
    (error: { code: string; details: { issues: { field: string }[] } }) => {
      assert.equal(error.code, 'VALIDATION');
      assert.deepEqual(error.details.issues.map((i) => i.field).sort(), ['a', 's']);
      return true;
    },
  );
  assert.equal(await versions().current(type.id), null);
});

test('Khôi phục phiên bản cũ tạo phiên bản mới có nội dung của bản cũ, không xóa lịch sử', async () => {
  const type = await freshType('RS1');
  const one = form(field('a', 'text'));
  await versions().save(await hr(), type.id, { form: one });
  await versions().save(await hr(), type.id, { form: form(field('a', 'text'), field('b', 'text')) });

  const restored = await versions().restore(await hr(), type.id, 1);
  assert.equal(restored.version, 3);
  assert.deepEqual(restored.form, one);
  assert.equal((await versions().history(type.id)).length, 3);

  // Đang đúng nội dung bản 1 thì khôi phục lại bản 1 không tạo thêm.
  const again = await versions().restore(await hr(), type.id, 1);
  assert.equal(again.version, 3);
  assert.equal(again.changed, false);
});

test('Cập nhật hồ sơ không có form riêng; loại đơn lạ báo không tồn tại', async () => {
  const profile = await typeOf('HS');
  await expectCode('VALIDATION', async () => versions().save(await hr(), profile.id, { form: form(field('a', 'text')) }));
  await expectCode('NOT_FOUND', async () => versions().save(await hr(), 99999, { form: form() }));
});

test('Tham số effect lạ không gắn được', async () => {
  const type = await freshType('RS2');
  await expectCode('VALIDATION', async () => versions().save(await hr(), type.id, { form: form(field('a', 'text')), binding: { salary: 'a' } }));
});

const SPEC: EffectSpec = {
  params: [
    { name: 'minutes', label: 'Số phút', types: ['number'], required: true },
    { name: 'kind', label: 'Loại', types: ['select'], required: true, values: ['LATE', 'EARLY'] },
  ],
  config: [{ name: 'mode', label: 'Cách tính', values: ['A', 'B'] }],
};
const WITH_SPEC = form(field('minutes', 'number', { required: true }), field('kind', 'select', { required: true, options: [{ value: 'LATE', label: 'Muộn' }, { value: 'EARLY', label: 'Sớm' }] }), field('note', 'text'));

test('Có tham số effect thì liên kết được kiểm tra: thiếu tham số bắt buộc, sai kiểu, sai cấu hình đều bị chặn', async () => {
  versions().registerSpec('onsite', SPEC);
  const type = await freshType('LK1');
  const binding = { minutes: 'minutes', kind: 'kind' };

  await expectCode('VALIDATION', async () => versions().save(await hr(), type.id, { form: WITH_SPEC, binding: { minutes: 'minutes' } }));
  await expectCode('VALIDATION', async () => versions().save(await hr(), type.id, { form: WITH_SPEC, binding: { minutes: 'note', kind: 'kind' } }));
  await expectCode('VALIDATION', async () => versions().save(await hr(), type.id, { form: WITH_SPEC, binding, effectConfig: { mode: 'C' } }));
  assert.equal(await versions().current(type.id), null);

  const saved = await versions().save(await hr(), type.id, { form: WITH_SPEC, binding, effectConfig: { mode: 'A' } });
  assert.deepEqual(saved.binding, binding);
  assert.deepEqual(saved.effectConfig, { mode: 'A' });
});

test('Phiên bản sau không được bỏ hay đổi kiểu trường đang gắn effect', async () => {
  const type = await typeOf('LK1');
  const binding = { minutes: 'minutes', kind: 'kind' };
  const without = form(field('kind', 'select', { required: true, options: WITH_SPEC.fields[1]!.options }), field('note', 'text'));
  await expectCode('VALIDATION', async () => versions().save(await hr(), type.id, { form: without, binding }));
  const retyped = form(field('minutes', 'text', { required: true }), WITH_SPEC.fields[1]!);
  await expectCode('VALIDATION', async () => versions().save(await hr(), type.id, { form: retyped, binding }));
  assert.equal((await versions().current(type.id))!.version, 1);
  // Trả lại spec rỗng để các test sau lưu form tự do.
  versions().registerSpec('onsite', { params: [] });
});

async function call(path: string, options: { method?: string; body?: unknown; cookie?: string } = {}) {
  const response = await fetch(`${base}/api${path}`, {
    method: options.method ?? (options.body ? 'POST' : 'GET'),
    headers: { 'Content-Type': 'application/json', ...(options.cookie ? { Cookie: options.cookie } : {}) },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  return { status: response.status, body: (await response.json().catch(() => null)) as any, cookie: response.headers.get('set-cookie')?.split(';')[0] };
}
const loginAs = async (email: string) => (await call('/auth/login', { body: { email, password: 'Test@123' } })).cookie!;

test('API: HR lưu, xem lịch sử và khôi phục; nhân viên không có quyền; form sai trả từng lỗi', async () => {
  const type = await freshType('API');
  const hrCookie = await loginAs('hr@test.vn');
  const staffCookie = await loginAs('staff@test.vn');
  const path = `/request-types/${type.id}/form`;

  const current = await call(path, { cookie: hrCookie });
  assert.equal(current.status, 200);
  assert.equal(current.body, null);

  const saved = await call(path, { method: 'PUT', cookie: hrCookie, body: { form: form(field('a', 'text')) } });
  assert.equal(saved.status, 200);
  assert.equal(saved.body.version, 1);

  const bad = await call(path, { method: 'PUT', cookie: hrCookie, body: { form: form(field('a', 'text'), field('a', 'text', { label: 'Khác' })) } });
  assert.equal(bad.status, 422);
  assert.equal(bad.body.error.details.issues[0].field, 'a');

  await call(path, { method: 'PUT', cookie: hrCookie, body: { form: form(field('a', 'text'), field('b', 'text')) } });
  const history = await call(`${path}/versions`, { cookie: hrCookie });
  assert.deepEqual(history.body.map((h: { version: number }) => h.version), [2, 1]);
  assert.equal((await call(`${path}/versions/1`, { cookie: hrCookie })).body.form.fields.length, 1);

  const restored = await call(`${path}/versions/1/restore`, { method: 'POST', cookie: hrCookie, body: {} });
  assert.equal(restored.status, 200);
  assert.equal(restored.body.version, 3);

  assert.equal((await call(path, { cookie: staffCookie })).status, 403);
  assert.equal((await call(path, { method: 'PUT', cookie: staffCookie, body: { form: form() } })).status, 403);
  assert.equal((await call(path)).status, 401);
});

test('Hai người lưu form cùng lúc thì thành hai phiên bản liên tiếp, không báo lỗi hệ thống', async () => {
  const type = await freshType('FSC');
  const actor = await hr();
  const saved = await Promise.all(['a', 'b', 'c', 'd', 'e'].map((key) => versions().save(actor, type.id, { form: form(field(key, 'text')) })));
  assert.deepEqual(saved.map((s) => s.version).sort(), [1, 2, 3, 4, 5]);
});
