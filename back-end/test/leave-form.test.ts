import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Response } from 'express';
import { setClock } from '../src/shared/clock.ts';
import { sendFile } from '../src/shared/files.ts';
import type { Field } from '../src/shared/form/index.ts';
import { actorOf, boot, closeDb, expectCode, orgFixture } from './helpers.ts';

// Đơn nghỉ tạo bằng form HR dựng cho từng loại nghỉ (bước 7.8, chủ dự án chốt 21/12/2026).
let c: Awaited<ReturnType<typeof boot>>;
let f: Awaited<ReturnType<typeof orgFixture>>;
const lvo = () => c.modules.lvo.services;
const core = () => c.modules.core.services;
const hr = () => actorOf('hr@test.vn');
const staff = () => actorOf('staff@test.vn');
const manager = () => actorOf('manager@test.vn');

const typeId = async (code: string) => (await lvo().leaves.types()).find((t) => t.code === code)!.id;
const TYPE = { paid: false, deductAnnual: false, countsAsWork: false, remoteWork: false, requirePunch: false, allowHalfDay: true, noticeDays: 1, backdateDays: 0, maxDays: null, requireAttachment: false, workflowId: null, description: null };

const upload = async (email: string) => {
  const file = { originalname: 'giay-kham.pdf', mimetype: 'application/pdf', size: 3, buffer: Buffer.from('pdf') } as Express.Multer.File;
  return (await core().requestForms.upload(await actorOf(email), [file]))[0].id;
};
const readFile = async (email: string, fileId: number) => sendFile(await actorOf(email), fileId, { setHeader() {}, send() {} } as unknown as Response);

before(async () => {
  setClock('2026-11-02 09:00:00');
  c = await boot();
  f = await orgFixture(c);
  await f.person('other@test.vn', 'EMPLOYEE');
});

after(async () => {
  setClock(null);
  await closeDb();
});

test('Loại nghỉ có sẵn và loại HR tạo không kèm biểu mẫu có phiên bản 1 theo biểu mẫu mặc định; tạo kèm biểu mẫu thì dùng biểu mẫu đó', async () => {
  const unpaid = await lvo().leaveForms.current(await typeId('KL'));
  assert.equal(unpaid!.version, 1);
  assert.deepEqual(unpaid!.binding, { period: 'period', firstSession: 'firstSession', lastSession: 'lastSession', reason: 'reason', files: 'files' });

  const plain = await lvo().types.create(await hr(), { ...TYPE, code: 'TN', name: 'Nghỉ thường' });
  assert.deepEqual((await lvo().leaveForms.current(plain.id))!.form.fields.map((x) => x.key), ['period', 'firstSession', 'lastSession', 'reason', 'files']);

  const template = core().formVersions.templateFor('leave')!;
  const note: Field = { key: 'note', label: 'Công việc bàn giao', type: 'textarea', required: true };
  const old = await lvo().types.create(await hr(), { ...TYPE, code: 'BG', name: 'Nghỉ có bàn giao', form: { form: { fields: [...template.form.fields, note] }, binding: template.binding } });
  const form = (await lvo().leaveForms.current(old.id))!.form;
  assert.deepEqual(form.fields.map((x) => x.key), ['period', 'firstSession', 'lastSession', 'reason', 'files', 'note']);
});

test('Lưu biểu mẫu loại nghỉ là phiên bản mới; lưu y hệt không thêm; khôi phục tạo phiên bản mới', async () => {
  const id = await typeId('KL');
  const { form, binding } = (await lvo().leaveForms.current(id))!;
  const extra: Field = { key: 'phone', type: 'text', label: 'Số điện thoại khi nghỉ', required: false };
  const second = await lvo().leaveForms.save(await hr(), id, { form: { fields: [...form.fields, extra] }, binding });
  assert.equal(second.version, 2);
  assert.equal((await lvo().leaveForms.save(await hr(), id, { form: { fields: [...form.fields, extra] }, binding })).changed, false);
  const restored = await lvo().leaveForms.restore(await hr(), id, 1);
  assert.equal(restored.version, 3);
  assert.deepEqual((await lvo().leaveForms.history(id)).map((h) => h.version), [3, 2, 1]);
  // Thiếu tham số bắt buộc của đơn nghỉ thì không lưu được.
  await expectCode('VALIDATION', async () => lvo().leaveForms.save(await hr(), id, { form, binding: { reason: 'reason' } }));
});

test('Loại bắt buộc đính kèm thì biểu mẫu phải có trường tệp gắn với Đính kèm', async () => {
  const type = await lvo().types.create(await hr(), { ...TYPE, code: 'OMG', name: 'Nghỉ ốm có giấy', requireAttachment: true });
  const { form, binding } = (await lvo().leaveForms.current(type.id))!;
  const withoutFiles = { form: { fields: form.fields.filter((x) => x.key !== 'files') }, binding: { ...binding } as Record<string, string> };
  delete withoutFiles.binding.files;
  await expectCode('VALIDATION', async () => lvo().leaveForms.save(await hr(), type.id, withoutFiles));

  // Loại chưa bắt buộc thì bỏ được; bật bắt buộc sau đó thì bị chặn.
  const loose = await lvo().types.create(await hr(), { ...TYPE, code: 'OMK', name: 'Nghỉ ốm không giấy' });
  await lvo().leaveForms.save(await hr(), loose.id, withoutFiles);
  await expectCode('VALIDATION', async () => lvo().types.update(await hr(), loose.id, { ...TYPE, code: 'OMK', name: 'Nghỉ ốm không giấy', requireAttachment: true }));
});

test('Gửi đơn nghỉ theo biểu mẫu: thiếu trường báo theo từng trường, khoảng ngày tách đúng, buổi bỏ trống là cả ngày, đính kèm theo trường tệp', async () => {
  const id = await typeId('OMG');
  const missing = await lvo().leaves.create(await staff(), { typeId: id, answers: { reason: 'Ốm' } }).catch((e) => e);
  assert.equal(missing.code, 'VALIDATION');
  assert.deepEqual(missing.details.issues.map((i: { field: string }) => i.field), ['period']);

  const answers = { period: { from: '2026-11-04', to: '2026-11-05' }, reason: '  Sốt cao  ' };
  // Loại bắt buộc đính kèm: thiếu file bị chặn theo quy tắc của loại nghỉ.
  await expectCode('VALIDATION', async () => lvo().leaves.create(await staff(), { typeId: id, answers }));

  const fileId = await upload('staff@test.vn');
  const row = await lvo().leaves.create(await staff(), { typeId: id, answers: { ...answers, files: [fileId] } });
  assert.deepEqual([row.fromDate, row.toDate, row.firstSession, row.lastSession, row.reason, row.days], ['2026-11-04', '2026-11-05', 'ALL', 'ALL', 'Sốt cao', 2]);
  assert.equal(row.formVersionId, (await lvo().leaveForms.currentRow(id))!.id);

  const detail = await lvo().leaves.detail(await manager(), row.id);
  assert.deepEqual(detail.files.map((x) => x.id), [fileId]);
  // Trường gốc không hiện lặp ở phần trường của đơn.
  assert.deepEqual((await lvo().leaves.trail(await manager(), row.id)).fields, []);
  await readFile('manager@test.vn', fileId);
  await expectCode('FORBIDDEN', () => readFile('other@test.vn', fileId));
});

test('HR tạo hộ theo biểu mẫu; trợ lý và dữ liệu mẫu gửi bằng tham số, loại có trường bắt buộc khác thì báo ngay', async () => {
  const unpaid = await typeId('KL');
  const row = await lvo().leaves.create(await hr(), { typeId: unpaid, answers: { period: { from: '2026-11-09', to: '2026-11-09' }, reason: 'Nằm viện' } }, { employeeId: f.staff.id });
  assert.equal(row.employeeId, f.staff.id);

  const input = { typeId: await typeId('BG'), fromDate: '2026-11-10', toDate: '2026-11-10', firstSession: 'ALL' as const, lastSession: 'ALL' as const, reason: 'Việc nhà' };
  await expectCode('VALIDATION', async () => lvo().leaves.check(await staff(), input));
  await expectCode('VALIDATION', async () => lvo().leaves.createDefault(await staff(), input));
  const ok = await lvo().leaves.createDefault(await staff(), { ...input, typeId: unpaid });
  assert.equal(ok.days, 1);
});
