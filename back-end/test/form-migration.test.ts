import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { setClock } from '../src/shared/clock.ts';
import { checkFormVersion } from '../src/shared/form/index.ts';
import type { LayoutItem } from '../src/modules/core/models/request-fields.ts';
import { actorOf, boot, closeDb, orgFixture } from './helpers.ts';

// Chuyển trường cũ (request_types.fields) sang phiên bản form (chủ dự án chốt 18/12/2026, bước 7.0).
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

async function proposalType(code: string, fields?: LayoutItem[]) {
  const workflowId = (await core().workflows.listWorkflows()).find((w) => w.defaultFor === 'proposal')!.id;
  return core().workflows.saveType(await actorOf('hr@test.vn'), null, { code, name: `Đề xuất ${code}`, base: 'proposal', workflowId, description: null, status: 'ACTIVE', fields });
}
const keys = async (typeId: number) => (await versions().current(typeId))!.form.fields.map((f) => f.key);

test('Mỗi đơn gốc có form mặc định hợp lệ với tham số effect, liên kết đủ tham số bắt buộc', () => {
  for (const base of [...BASES, 'leave'] as const) {
    const template = versions().templateFor(base);
    assert.ok(template, `Đơn gốc ${base} chưa có form mặc định`);
    const spec = versions().specFor(base);
    assert.deepEqual(checkFormVersion({ form: template.form, binding: template.binding, effectConfig: {} }, spec), [], base);
    // Mỗi trường mặc định thuộc đúng một cụm (slot) của form cũ để chuyển loại đơn cũ không mất chỗ.
    const placed = Object.values(template.slots).flat();
    assert.deepEqual([...placed].sort(), template.form.fields.map((f) => f.key).sort(), base);
  }
});

test('Chuyển loại đơn hệ thống của mọi đơn gốc: có phiên bản 1 hợp lệ, đủ liên kết', async () => {
  for (const base of BASES) {
    await versions().migrateLegacy(base);
    const types = (await core().workflows.listTypes()).filter((t) => t.base === base);
    assert.ok(types.length > 0, base);
    for (const type of types) {
      const current = (await versions().current(type.id))!;
      assert.equal(current.version, 1, `${base}/${type.code}`);
      assert.deepEqual(checkFormVersion({ form: current.form, binding: current.binding, effectConfig: current.effectConfig }, versions().specFor(base)), [], `${base}/${type.code}`);
    }
  }
});

test('Đề xuất mặc định: tiêu đề, nội dung, số tiền gắn vào tham số số tiền, file đính kèm giữ nguyên', async () => {
  const type = (await core().workflows.listTypes()).find((t) => t.code === 'DXTB')!;
  const current = (await versions().current(type.id))!;
  assert.deepEqual(current.form.fields.map((f) => [f.key, f.type, f.required]), [['title', 'text', true], ['reason', 'textarea', true], ['amount', 'money', true], ['attachment', 'file', false]]);
  assert.deepEqual(current.binding, { title: 'title', reason: 'reason', amount: 'amount' });
});

test('Trường HR thêm giữ đúng thứ tự đã xếp; ô chọn thành lựa chọn có value; số tiền gắn vào tham số theo tên', async () => {
  const type = await proposalType('MIG1', [
    { system: 'title' },
    { key: 'handover', label: 'Người bàn giao', type: 'employee', required: false },
    { system: 'reason' },
    { key: 'budget', label: 'Số tiền dự kiến', type: 'money', required: true },
    { key: 'vehicle', label: 'Phương tiện', type: 'select', required: false, options: ['Máy bay', 'Ô tô'] },
  ]);
  await versions().migrateLegacy('proposal');
  const current = (await versions().current(type.id))!;
  assert.deepEqual(await keys(type.id), ['title', 'handover', 'reason', 'budget', 'vehicle']);
  assert.deepEqual(current.form.fields.find((f) => f.key === 'vehicle')!.options, [{ value: 'Máy bay', label: 'Máy bay' }, { value: 'Ô tô', label: 'Ô tô' }]);
  assert.deepEqual(current.binding, { title: 'title', reason: 'reason', amount: 'budget' });
});

test('Trường hệ thống chưa được xếp: chưa xếp lần nào thì đứng trước, đã xếp một phần thì nối vào cuối', async () => {
  const custom: LayoutItem = { key: 'note', label: 'Ghi chú thêm', type: 'text', required: false };
  const none = await proposalType('MIG2', [custom]);
  const some = await proposalType('MIG3', [{ system: 'reason' }, custom]);
  const empty = await proposalType('MIG4');
  await versions().migrateLegacy('proposal');
  assert.deepEqual(await keys(none.id), ['title', 'reason', 'note']);
  assert.deepEqual(await keys(some.id), ['reason', 'note', 'title']);
  assert.deepEqual(await keys(empty.id), ['title', 'reason']);
});

test('Trường HR thêm trùng key hoặc tên với trường mặc định thì được đổi tên, không làm hỏng form', async () => {
  const type = await proposalType('MIG5', [{ system: 'title' }, { system: 'reason' }, { key: 'reason', label: 'Nội dung', type: 'text', required: false }]);
  await versions().migrateLegacy('proposal');
  const fields = (await versions().current(type.id))!.form.fields;
  assert.deepEqual(fields.map((f) => f.key), ['title', 'reason', 'reason_2']);
  assert.deepEqual(fields.map((f) => f.label), ['Tiêu đề', 'Nội dung', 'Nội dung (2)']);
});

test('Chạy lại không tạo thêm phiên bản và không đụng loại đã có phiên bản', async () => {
  const type = (await core().workflows.listTypes()).find((t) => t.code === 'MIG1')!;
  const edited = { ...(await versions().current(type.id))!.form, fields: (await versions().current(type.id))!.form.fields.slice(0, 3) };
  await versions().save(await actorOf('hr@test.vn'), type.id, { form: edited, binding: { title: 'title', reason: 'reason' } });
  assert.equal(await versions().migrateLegacy('proposal'), 0);
  assert.equal((await versions().current(type.id))!.version, 2);
});

test('Cập nhật hồ sơ không có form nên không chuyển', async () => {
  assert.equal(await versions().migrateLegacy('profile'), 0);
  const profile = (await core().workflows.listTypes()).find((t) => t.base === 'profile')!;
  assert.equal(await versions().current(profile.id).catch(() => 'khong-co'), 'khong-co');
});
