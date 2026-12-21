import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { eq, and } from 'drizzle-orm';
import { setClock } from '../src/shared/clock.ts';
import { db, tx } from '../src/shared/db.ts';
import { requestValues } from '../src/modules/core/models/schema.ts';
import { shown } from '../src/modules/core/models/request-value.repo.ts';
import { actorOf, boot, closeDb, expectCode, orgFixture } from './helpers.ts';

// Tạo đơn bằng câu trả lời theo form của loại đơn (chủ dự án chốt 18/12/2026, bước 7.0).
let c: Awaited<ReturnType<typeof boot>>;
let f: Awaited<ReturnType<typeof orgFixture>>;
const core = () => c.modules.core.services;

before(async () => {
  setClock('2026-12-18 09:00:00');
  c = await boot();
  f = await orgFixture(c);
  await core().formVersions.migrateLegacy('proposal');
});

after(async () => {
  setClock(null);
  await closeDb();
});

const typeId = async (code: string) => (await core().workflows.listTypes()).find((t) => t.code === code)!.id;
const saved = async (requestId: number) => (await db().select().from(requestValues).where(and(eq(requestValues.requestType, 'proposal'), eq(requestValues.requestId, requestId))))[0];
const submit = async (answers: Record<string, unknown>, code = 'DXTB') => core().formSubmit.prepare(await actorOf('staff@test.vn'), await typeId(code), answers, ['title', 'reason']);

test('Câu trả lời hợp lệ: lấy tham số cho nghiệp vụ, lưu bản chụp kèm mã phiên bản; tham số do nghiệp vụ tự lưu bị ẩn khi hiển thị', async () => {
  const sub = await submit({ title: 'Mua máy tính', reason: 'Máy cũ hỏng', amount: 5000000 });
  assert.deepEqual(sub.params, { title: 'Mua máy tính', reason: 'Máy cũ hỏng', amount: 5000000 });
  await tx(() => sub.save('proposal', 9001));
  const row = (await saved(9001))!;
  assert.equal(row.versionId, sub.versionId);
  assert.deepEqual(row.fields.map((v) => [v.key, v.param ?? null, v.text]), [['title', 'title', 'Mua máy tính'], ['reason', 'reason', 'Máy cũ hỏng'], ['amount', null, '5.000.000 đ']]);
  assert.deepEqual(shown(row.fields).map((v) => v.key), ['amount']);
  // Số tiền vẫn nằm trong bản chụp với kiểu money để bộ duyệt chọn cấp theo số tiền.
  assert.equal(row.fields.find((v) => v.type === 'money')!.value, 5000000);
});

test('Thiếu trường bắt buộc hoặc sai kiểu thì báo đúng tên trường', async () => {
  await expectCode('VALIDATION', () => submit({ title: 'Mua máy', amount: 100 }));
  await expectCode('VALIDATION', () => submit({ title: 'Mua máy', reason: 'x', amount: 'nhiều' }));
});

test('Trường đang ẩn theo điều kiện không bị đòi nhập và không được lưu', async () => {
  const type = (await core().workflows.listTypes()).find((t) => t.code === 'DXCTP')!;
  const form = {
    fields: [
      { key: 'title', type: 'text', label: 'Tiêu đề', required: true },
      { key: 'reason', type: 'textarea', label: 'Nội dung', required: true },
      { key: 'abroad', type: 'boolean', label: 'Đi nước ngoài', required: false },
      { key: 'visa', type: 'text', label: 'Số hộ chiếu', required: true, visibleWhen: { '==': [{ var: 'abroad' }, true] } },
    ],
  };
  await core().formVersions.save(await actorOf('hr@test.vn'), type.id, { form, binding: { title: 'title', reason: 'reason' } });
  const home = await submit({ title: 'Đi Hải Phòng', reason: 'Gặp khách', abroad: false, visa: 'B123' }, 'DXCTP');
  assert.deepEqual(Object.keys(home.snapshot).sort(), ['abroad', 'reason', 'title']);
  await expectCode('VALIDATION', () => submit({ title: 'Đi Nhật', reason: 'Gặp khách', abroad: true }, 'DXCTP'));
});

test('Chọn người ngoài phạm vi hoặc file của người khác bị chặn; tên người, tên file được ghi vào bản chụp', async () => {
  const type = (await core().workflows.listTypes()).find((t) => t.code === 'DXDT')!;
  const form = {
    fields: [
      { key: 'title', type: 'text', label: 'Tiêu đề', required: true },
      { key: 'reason', type: 'textarea', label: 'Nội dung', required: true },
      { key: 'who', type: 'employee', label: 'Người đi học', required: false },
      { key: 'proof', type: 'file', label: 'Báo giá', required: false },
    ],
  };
  await core().formVersions.save(await actorOf('hr@test.vn'), type.id, { form, binding: { title: 'title', reason: 'reason' } });
  const base = { title: 'Khóa học', reason: 'Nâng cao' };
  await expectCode('VALIDATION', () => submit({ ...base, who: 999999 }, 'DXDT'));
  const file = { originalname: 'bao-gia.pdf', mimetype: 'application/pdf', size: 3, buffer: Buffer.from('pdf') } as Express.Multer.File;
  const fileId = (await core().requestForms.upload(await actorOf('hr@test.vn'), [file]))[0].id;
  await expectCode('VALIDATION', () => submit({ ...base, proof: [fileId] }, 'DXDT'));
  const mine = (await core().requestForms.upload(await actorOf('staff@test.vn'), [file]))[0].id;
  const sub = await submit({ ...base, who: f.manager.id, proof: [mine] }, 'DXDT');
  assert.equal(sub.snapshot.who!.text, f.manager.fullName);
  assert.deepEqual(sub.snapshot.proof!.files, [{ id: mine, name: 'bao-gia.pdf' }]);
});

test('Loại đơn chưa có form hoặc đã ngừng dùng thì không tạo đơn được', async () => {
  const hr = await actorOf('hr@test.vn');
  const workflowId = (await core().workflows.listWorkflows()).find((w) => w.defaultFor === 'proposal')!.id;
  const bare = await core().workflows.saveType(hr, null, { code: 'TRONG', name: 'Tạm ngừng', base: 'proposal', workflowId, description: null, status: 'INACTIVE' });
  await expectCode('VALIDATION', () => submit({ title: 'a', reason: 'b' }, 'TRONG'));
  await core().workflows.saveType(hr, bare.id, { code: 'TRONG', name: 'Tạm ngừng', base: 'proposal', workflowId, description: null, status: 'ACTIVE' });
  assert.ok(await submit({ title: 'a', reason: 'b' }, 'TRONG'));
  // Cập nhật hồ sơ không có form nên không gửi theo form được.
  const profile = (await core().workflows.listTypes()).find((x) => x.base === 'profile')!;
  await expectCode('VALIDATION', async () => core().formSubmit.prepare(await actorOf('staff@test.vn'), profile.id, {}, []));
});

test('Trường Ca, Địa điểm, Mẫu khung giờ chỉ dùng được khi đã gắn vào tham số effect', async () => {
  const type = (await core().workflows.listTypes()).find((t) => t.code === 'DXTB')!;
  const current = (await core().formVersions.current(type.id))!;
  for (const kind of ['shift', 'location', 'dayTemplate'] as const) {
    const form = { fields: [...current.form.fields, { key: 'x', type: kind, label: 'Trường lạ', required: false }] };
    await expectCode('VALIDATION', async () => core().formVersions.save(await actorOf('hr@test.vn'), type.id, { form, binding: current.binding }));
  }
});

test('Danh sách loại đơn đang dùng kèm form, liên kết và mã phiên bản hiện hành', async () => {
  const list = await core().workflows.activeTypes('proposal');
  const dxtb = list.find((t) => t.code === 'DXTB')!;
  assert.equal(dxtb.version, 1);
  assert.deepEqual(dxtb.binding, { title: 'title', reason: 'reason', amount: 'amount' });
  assert.equal(dxtb.form!.fields.length, 4);
  assert.equal((await core().workflows.activeTypes('profile'))[0]!.form, null);
});
