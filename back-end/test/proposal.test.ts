import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { setClock } from '../src/shared/clock.ts';
import { actorOf, boot, closeDb, expectCode, orgFixture } from './helpers.ts';

// Đơn đề xuất: chỉ duyệt, không tác động gì sau đó (chủ dự án chốt 18/12/2026).
let c: Awaited<ReturnType<typeof boot>>;
let f: Awaited<ReturnType<typeof orgFixture>>;
let file: { originalname: string; mimetype: string; size: number; buffer: Buffer };

const core = () => c.modules.core.services;
const as = (name: string) => actorOf(`${name}@test.vn`);

before(async () => {
  setClock('2026-12-14 09:00:00');
  c = await boot();
  f = await orgFixture(c);
  await f.person('board@test.vn', 'BOARD');
  await f.person('other@test.vn', 'EMPLOYEE', { managerId: f.hr.id });
  file = { originalname: 'bao-gia.pdf', mimetype: 'application/pdf', size: 3, buffer: Buffer.from('pdf') };
});

after(async () => {
  setClock(null);
  await closeDb();
});

const typeNamed = async (name: string) => (await core().workflows.activeTypes('proposal')).find((t) => t.name === name)!;
const send = async (who: string, amount: number | undefined, title = 'Mua màn hình') =>
  core().proposals.create(await as(who), { title, reason: 'Phục vụ công việc', requestTypeId: (await typeNamed('Mua thiết bị')).id, extra: { amount } });
const trail = async (id: number) => core().proposals.trail(await as('hr'), id);

test('Có sẵn 3 loại đề xuất và quy trình từ 20 triệu thêm Ban giám đốc', async () => {
  const types = await core().workflows.activeTypes('proposal');
  assert.deepEqual(types.map((t) => t.name).sort(), ['Chi phí đào tạo', 'Công tác phí', 'Mua thiết bị']);
  assert.ok(types.every((t) => t.groupLabel === 'Đơn đề xuất' && t.fields.some((x) => 'key' in x && x.type === 'money' && x.required) && t.fields.some((x) => 'key' in x && x.type === 'file')));
  const workflow = (await core().workflows.listWorkflows()).find((w) => w.defaultFor === 'proposal')!;
  assert.deepEqual(workflow.summary, ['Quản lý trực tiếp', 'Ban giám đốc (khi số tiền từ 20.000.000 đ)']);
});

test('Dưới 20 triệu chỉ quản lý duyệt, từ 20 triệu thêm Ban giám đốc', async () => {
  await expectCode('VALIDATION', () => send('staff', undefined));

  const cheap = await send('staff', 5_000_000);
  assert.match(cheap.code, /^DX/);
  assert.equal((await trail(cheap.id)).levels, 1);
  await core().proposals.approve(await as('manager'), cheap.id);
  assert.equal((await trail(cheap.id)).steps[0].status, 'APPROVED');
  // Đã duyệt thì không hủy được.
  await expectCode('FORBIDDEN', async () => core().proposals.cancel(await as('staff'), cheap.id));

  const costly = await send('staff', 20_000_000, 'Mua máy chủ');
  assert.equal((await trail(costly.id)).levels, 2);
  await core().proposals.approve(await as('manager'), costly.id);
  const waiting = (await c.modules.home.services.home.inbox(await as('board'))).find((r) => r.type === 'proposal' && r.id === costly.id)!;
  assert.deepEqual([waiting.title, waiting.detail], ['Mua thiết bị', 'Mua máy chủ']);
  await core().proposals.approve(await as('board'), costly.id);
  assert.equal((await trail(costly.id)).steps[1].status, 'APPROVED');
});

test('Mỗi người thấy đúng phạm vi; danh sách Đơn từ hiện tên loại đề xuất', async () => {
  const mine = await send('other', 1_000_000, 'Mua chuột');
  const ids = async (who: string) => (await c.modules.lvo.services.requestCenter.list(await as(who))).filter((r) => r.kind === 'proposal').map((r) => r.id);
  assert.ok((await ids('other')).includes(mine.id));
  assert.ok(!(await ids('staff')).includes(mine.id));
  assert.ok(!(await ids('manager')).includes(mine.id));
  assert.ok((await ids('hr')).includes(mine.id));
  assert.ok((await ids('board')).includes(mine.id));
  const row = (await c.modules.lvo.services.requestCenter.list(await as('other'))).find((r) => r.kind === 'proposal' && r.id === mine.id)!;
  assert.deepEqual([row.title, row.group, row.when], ['Mua thiết bị', 'Đơn đề xuất', 'Mua chuột']);

  await expectCode('FORBIDDEN', async () => core().proposals.cancel(await as('staff'), mine.id));
  await core().proposals.cancel(await as('other'), mine.id);
});

test('Đính kèm file báo giá và HR thêm được loại đề xuất mới', async () => {
  const fileId = (await core().requestForms.upload(await as('staff'), [file as Express.Multer.File]))[0].id;
  const request = await core().proposals.create(await as('staff'), { title: 'Học AWS', reason: 'Nâng cao kỹ năng', requestTypeId: (await typeNamed('Chi phí đào tạo')).id, extra: { amount: 3_000_000, attachment: [fileId] } });
  assert.deepEqual((await core().proposals.trail(await as('manager'), request.id)).fields.map((v) => v.text), ['3.000.000 đ', 'bao-gia.pdf']);

  const workflowId = (await core().workflows.listWorkflows()).find((w) => w.defaultFor === 'proposal')!.id;
  const added = await core().workflows.saveType(await as('hr'), null, { code: 'TB', name: 'Tổ chức team building', base: 'proposal', workflowId, description: null, status: 'ACTIVE' });
  const row = await core().proposals.create(await as('staff'), { title: 'Đi Đà Lạt', reason: 'Gắn kết', requestTypeId: added.id });
  // Loại không hỏi số tiền thì cấp theo số tiền vẫn áp dụng.
  assert.equal((await trail(row.id)).levels, 2);
});

test('Nghỉ việc thì đơn đề xuất còn chờ bị hủy', async () => {
  const request = await send('staff', 2_000_000);
  await core().employees.changeStatus(await as('hr'), f.staff.id, { action: 'RESIGN', date: '2026-12-13', reason: 'Nghỉ', headReplacementId: null, managerReplacementId: null });
  assert.equal((await core().proposals.list(await as('hr'), {})).find((r) => r.request.id === request.id)!.request.status, 'CANCELLED');
});
