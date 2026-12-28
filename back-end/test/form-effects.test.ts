import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { createApp } from '../src/app.ts';
import { setClock } from '../src/shared/clock.ts';
import { FIELD_TYPES, suggestBinding, type EffectSpec, type Field, type FormSchema } from '../src/shared/form/index.ts';
import { actorOf, boot, closeDb, orgFixture } from './helpers.ts';

// Tham số effect do module sở hữu đơn gốc khai báo (chủ dự án chốt 18/12/2026).
let c: Awaited<ReturnType<typeof boot>>;
let server: Server;
let base: string;

const versions = () => c.modules.core.services.formVersions;
const types = async () => c.modules.core.services.workflows.listTypes();

before(async () => {
  setClock('2026-12-18 09:00:00');
  c = await boot();
  await orgFixture(c);
  const { hashPassword } = await import('../src/modules/core/services/auth.service.ts');
  const accounts = await import('../src/modules/core/models/account.repo.ts');
  const user = (await accounts.findUserByEmail('hr@test.vn'))!;
  await accounts.setPassword(user.id, hashPassword('Test@123'), false);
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

const BASES = ['leave', 'onsite', 'ot', 'adjustment', 'shift-change', 'late-early', 'resignation', 'proposal'] as const;

test('Mỗi đơn gốc có tham số effect do module sở hữu đăng ký', () => {
  for (const b of BASES) assert.ok(versions().specFor(b).params.length > 0, `Đơn gốc ${b} chưa đăng ký tham số effect`);
  // Cập nhật hồ sơ và Offer không có form nên không có tham số.
  assert.equal(versions().specFor('profile').params.length, 0);
  assert.equal(versions().specFor('offer').params.length, 0);
});

test('Khai báo tham số hợp lệ: tên không trùng, kiểu có thật, ô chọn có giá trị cố định thì phải là kiểu chọn', () => {
  for (const b of BASES) {
    const { params } = versions().specFor(b);
    assert.equal(new Set(params.map((p) => p.name)).size, params.length, `${b}: trùng tên tham số`);
    for (const p of params) {
      assert.ok(p.types.length > 0, `${b}.${p.name}: chưa có kiểu`);
      for (const t of p.types) assert.ok((FIELD_TYPES as readonly string[]).includes(t), `${b}.${p.name}: kiểu ${t} không có trong schema`);
      if (p.values) assert.deepEqual(p.types, ['select'], `${b}.${p.name}: giá trị cố định chỉ cho ô chọn một`);
    }
  }
});

const field = (key: string, type: Field['type'], label: string, more: Partial<Field> = {}): Field => ({ key, type, label, required: true, ...more });
const opts = (...values: string[]) => values.map((v) => ({ value: v, label: v }));

test('Biểu mẫu đủ trường cho Đi muộn, về sớm gắn được hết và lưu được thành phiên bản', async () => {
  const lateEarly = (await types()).find((t) => t.base === 'late-early')!;
  const form: FormSchema = {
    fields: [field('d', 'date', 'Ngày'), field('s', 'shift', 'Ca'), field('k', 'select', 'Đi muộn hay về sớm', { options: opts('LATE', 'EARLY') }), field('m', 'number', 'Số phút'), field('r', 'textarea', 'Lý do')],
  };
  const spec = versions().specFor('late-early') as EffectSpec;
  const binding = suggestBinding(form, spec, {});
  assert.deepEqual(binding, { date: 'd', shiftId: 's', kind: 'k', minutes: 'm', reason: 'r' });
  const saved = await versions().save(await actorOf('hr@test.vn'), lateEarly.id, { form, binding });
  // Loại hệ thống đã có bản 1 từ form mặc định.
  assert.equal(saved.version, 2);
});

test('Biểu mẫu thiếu tham số bắt buộc của đơn gốc không lưu được', async () => {
  const ot = (await types()).find((t) => t.base === 'ot')!;
  await assert.rejects(
    async () => versions().save(await actorOf('hr@test.vn'), ot.id, { form: { fields: [field('d', 'date', 'Ngày')] }, binding: { date: 'd' } }),
    (error: { details: { issues: { message: string }[] } }) => error.details.issues.some((i) => /Giờ bắt đầu/.test(i.message)),
  );
});

test('API: màn Liên kết đọc được tham số effect của loại đơn', async () => {
  const login = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'hr@test.vn', password: 'Test@123' }) });
  const cookie = login.headers.get('set-cookie')!.split(';')[0]!;
  const type = (await types()).find((t) => t.base === 'shift-change')!;
  const response = await fetch(`${base}/api/request-types/${type.id}/form/effect`, { headers: { Cookie: cookie } });
  assert.equal(response.status, 200);
  const body = (await response.json()) as { base: string; params: { name: string }[] };
  assert.equal(body.base, 'shift-change');
  assert.deepEqual(body.params.map((p) => p.name), ['dates', 'dayTemplateId', 'reason']);
});
