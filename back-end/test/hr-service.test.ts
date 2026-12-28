import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { eq } from 'drizzle-orm';
import { setClock } from '../src/shared/clock.ts';
import { db } from '../src/shared/db.ts';
import { notifications } from '../src/shared/schema.ts';
import { checkFormVersion } from '../src/shared/form/index.ts';
import { findUserByEmail } from '../src/modules/core/index.ts';
import { actorOf, boot, closeDb, expectCode, level, orgFixture, roleIdOf } from './helpers.ts';

// Yêu cầu dịch vụ nhân sự (chủ dự án chốt 22/12/2026): một đơn gốc ở nhóm Đơn nhân sự, 6 loại có sẵn, HR duyệt là xong.
let c: Awaited<ReturnType<typeof boot>>;
let f: Awaited<ReturnType<typeof orgFixture>>;

const core = () => c.modules.core.services;
const as = (name: string) => actorOf(`${name}@test.vn`);
const typeNamed = async (name: string) => (await core().workflows.activeTypes('hr-service')).find((t) => t.name === name)!;
const titlesOf = async (email: string) => (await db().select().from(notifications).where(eq(notifications.userId, (await findUserByEmail(email))!.id))).map((n) => n.title);

before(async () => {
  setClock('2026-12-22 09:00:00');
  c = await boot();
  f = await orgFixture(c);
});

after(async () => {
  setClock(null);
  await closeDb();
});

const certificate = async (answers: Record<string, unknown>) => core().hrServices.create(await as('staff'), { requestTypeId: (await typeNamed('Giấy xác nhận')).id, answers });

test('Có sẵn 6 loại ở nhóm Đơn nhân sự, mỗi loại có biểu mẫu phiên bản 1 hợp lệ; quy trình mặc định do HR duyệt', async () => {
  const types = await core().workflows.activeTypes('hr-service');
  assert.deepEqual(types.map((t) => t.name).sort(), ['Cấp hoặc trả thiết bị', 'Cấp tài khoản, email, thẻ ra vào', 'Giấy xác nhận', 'Hỗ trợ giấy tờ bảo hiểm', 'Hỗ trợ hành chính', 'Đăng ký đào tạo, khóa học'].sort());
  for (const type of types) {
    assert.equal(type.groupLabel, 'Đơn nhân sự', type.name);
    const current = (await core().formVersions.current(type.id))!;
    assert.equal(current.version, 1, type.name);
    assert.deepEqual(checkFormVersion({ form: current.form, binding: current.binding, effectConfig: current.effectConfig }, core().formVersions.specFor('hr-service')), [], type.name);
  }
  const certificateForm = (await core().formVersions.current((await typeNamed('Giấy xác nhận')).id))!.form;
  assert.deepEqual(certificateForm.fields.find((x) => x.key === 'paper')!.options!.map((o) => o.label), ['Xác nhận đang công tác', 'Xác nhận thu nhập', 'Bản sao hợp đồng lao động']);
  for (const type of (await core().workflows.listTypes()).filter((t) => t.base === 'hr-service')) {
    assert.deepEqual((await core().workflows.typeWorkflow(type.id)).levels, [level('ANY', { kind: 'ROLE', roleId: await roleIdOf('HR') })], type.name);
  }
});

test('Nhân viên gửi, HR duyệt là xong, nhân viên nhận thông báo; quản lý không duyệt được', async () => {
  await expectCode('VALIDATION', () => certificate({ title: 'Xin giấy xác nhận', reason: 'Làm hồ sơ vay' }));
  const row = await certificate({ title: 'Xin giấy xác nhận', reason: 'Làm hồ sơ vay ngân hàng', paper: 'INCOME', copies: 2 });
  assert.equal(row.status, 'PENDING');
  assert.match(row.code, /^DV/);
  await expectCode('FORBIDDEN', async () => core().hrServices.approve(await as('manager'), row.id));
  const approved = await core().hrServices.approve(await as('hr'), row.id);
  assert.equal(approved.status, 'APPROVED');
  assert.ok((await titlesOf('staff@test.vn')).includes(`Yêu cầu dịch vụ ${row.code} đã được duyệt`));
  const trail = await core().hrServices.trail(await as('hr'), row.id);
  assert.deepEqual(trail.fields.map((v) => [v.label, v.text]), [['Loại giấy', 'Xác nhận thu nhập'], ['Số bản', '2']]);
});

test('Hiện trong danh sách Đơn từ ở nhóm Đơn nhân sự với tên loại làm tiêu đề; người gửi hủy được khi còn chờ', async () => {
  const row = await certificate({ title: 'Xin bản sao hợp đồng', reason: 'Bổ sung hồ sơ', paper: 'CONTRACT' });
  const listed = (await c.modules.lvo.services.requestCenter.list(await as('staff'))).find((r) => r.kind === 'hr-service' && r.id === row.id)!;
  assert.equal(listed.group, 'Đơn nhân sự');
  assert.equal(listed.title, 'Giấy xác nhận');
  await expectCode('FORBIDDEN', async () => core().hrServices.cancel(await as('manager'), row.id));
  assert.equal((await core().hrServices.cancel(await as('staff'), row.id)).status, 'CANCELLED');
  assert.ok(f.staff.id > 0);
});
