import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { setClock } from '../src/shared/clock.ts';
import { checkFormVersion } from '../src/shared/form/index.ts';
import { actorOf, boot, closeDb, orgFixture } from './helpers.ts';

// Loại đơn luôn có form: loại có sẵn và loại HR tạo không kèm form dùng form mặc định của đơn gốc (bước 7.9).
let c: Awaited<ReturnType<typeof boot>>;
const core = () => c.modules.core.services;
const versions = () => core().formVersions;

before(async () => {
  setClock('2026-12-18 09:00:00');
  c = await boot();
  await orgFixture(c);
});

after(async () => {
  setClock(null);
  await closeDb();
});

const BASES = ['onsite', 'ot', 'adjustment', 'shift-change', 'late-early', 'resignation', 'proposal'] as const;

async function proposalType(code: string) {
  const workflowId = (await core().workflows.listWorkflows()).find((w) => w.defaultFor === 'proposal')!.id;
  return core().workflows.saveType(await actorOf('hr@test.vn'), null, { code, name: `Đề xuất ${code}`, base: 'proposal', workflowId, description: null, status: 'ACTIVE' });
}
const keys = async (typeId: number) => (await versions().current(typeId))!.form.fields.map((f) => f.key);

test('Mỗi đơn gốc có form mặc định hợp lệ với tham số effect, liên kết đủ tham số bắt buộc', () => {
  for (const base of [...BASES, 'leave'] as const) {
    const template = versions().templateFor(base);
    assert.ok(template, `Đơn gốc ${base} chưa có form mặc định`);
    assert.deepEqual(checkFormVersion({ form: template.form, binding: template.binding, effectConfig: {} }, versions().specFor(base)), [], base);
  }
});

test('Loại đơn có sẵn của mọi đơn gốc có phiên bản 1 hợp lệ ngay khi khởi động', async () => {
  for (const base of BASES) {
    const types = (await core().workflows.listTypes()).filter((t) => t.base === base);
    assert.ok(types.length > 0, base);
    for (const type of types) {
      const current = (await versions().current(type.id))!;
      assert.equal(current.version, 1, `${base}/${type.code}`);
      assert.deepEqual(checkFormVersion({ form: current.form, binding: current.binding, effectConfig: current.effectConfig }, versions().specFor(base)), [], `${base}/${type.code}`);
    }
  }
});

test('Đề xuất có sẵn: tiêu đề, nội dung, số tiền bắt buộc gắn vào tham số số tiền, file đính kèm', async () => {
  for (const code of ['DXTB', 'DXCTP', 'DXDT']) {
    const type = (await core().workflows.listTypes()).find((t) => t.code === code)!;
    const current = (await versions().current(type.id))!;
    assert.deepEqual(current.form.fields.map((f) => [f.key, f.type, f.required]), [['title', 'text', true], ['reason', 'textarea', true], ['amount', 'money', true], ['attachment', 'file', false]], code);
    assert.deepEqual(current.binding, { title: 'title', reason: 'reason', amount: 'amount' }, code);
  }
});

test('HR tạo loại đơn không kèm form thì loại đó dùng form mặc định của đơn gốc', async () => {
  const type = await proposalType('MD1');
  assert.deepEqual(await keys(type.id), ['title', 'reason']);
  assert.equal((await versions().current(type.id))!.version, 1);
});

test('Khởi động lại không tạo thêm phiên bản và không đụng loại đã có phiên bản', async () => {
  const type = (await core().workflows.listTypes()).find((t) => t.code === 'DXTB')!;
  const current = (await versions().current(type.id))!;
  await versions().save(await actorOf('hr@test.vn'), type.id, { form: { fields: current.form.fields.slice(0, 3) }, binding: current.binding });
  await c.seed();
  assert.equal((await versions().current(type.id))!.version, 2);
  assert.deepEqual(await keys(type.id), ['title', 'reason', 'amount']);
});

test('Cập nhật hồ sơ không có form', async () => {
  const profile = (await core().workflows.listTypes()).find((t) => t.base === 'profile')!;
  assert.equal(await versions().current(profile.id).catch(() => 'khong-co'), 'khong-co');
});
