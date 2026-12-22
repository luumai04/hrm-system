import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Response } from 'express';
import { setClock } from '../src/shared/clock.ts';
import { sendFile } from '../src/shared/files.ts';
import type { Field } from '../src/shared/form/index.ts';
import { actorOf, boot, closeDb, expectCode, level, orgFixture, roleIdOf, sendLateEarly, sendOnsite, sendOt, sendResignation, SYSTEM_HR } from './helpers.ts';

// Trường HR thêm cho từng loại đơn (chủ dự án chốt 18/12/2026).
let c: Awaited<ReturnType<typeof boot>>;
let f: Awaited<ReturnType<typeof orgFixture>>;
let locationId: number;
let otherId: number;

const core = () => c.modules.core.services;
const lvo = () => c.modules.lvo.services;
const att = () => c.modules.att.services;
const hr = () => actorOf('hr@test.vn');
const manager = () => actorOf('manager@test.vn');
const staff = () => actorOf('staff@test.vn');

before(async () => {
  setClock('2026-12-14 09:00:00');
  c = await boot();
  f = await orgFixture(c);
  otherId = (await f.person('other@test.vn', 'EMPLOYEE', { managerId: f.manager.id })).id;
  locationId = (await lvo().locations.create(await manager(), { name: 'Chi nhánh Đà Nẵng', address: 'Đà Nẵng', lat: 16.05, lng: 108.2, radius: 200 })).id;
});

after(async () => {
  setClock(null);
  await closeDb();
});

const FIELDS: Field[] = [
  { key: 'contact', label: 'Số điện thoại liên hệ', type: 'text', required: true },
  { key: 'budget', label: 'Số tiền dự kiến', type: 'money', required: false },
  { key: 'vehicle', label: 'Phương tiện', type: 'select', required: false, options: [{ value: 'Máy bay', label: 'Máy bay' }, { value: 'Ô tô', label: 'Ô tô' }] },
  { key: 'handover', label: 'Người bàn giao', type: 'employee', required: false },
  { key: 'proof', label: 'Kế hoạch đính kèm', type: 'file', required: false },
];

// Form Onsite mặc định thêm các trường HR khai.
const formWith = (fields: Field[]) => {
  const template = core().formVersions.templateFor('onsite')!;
  return { form: { fields: [...template.form.fields, ...fields] }, binding: template.binding };
};
const typeInput = (code: string, name: string, workflowId: number, fields?: Field[]) => ({ code, name, base: 'onsite' as const, workflowId, description: null, status: 'ACTIVE' as const, ...(fields ? { form: formWith(fields) } : {}) });

async function onsiteType(code: string, name: string, fields: Field[] = FIELDS) {
  const workflowId = (await core().workflows.listWorkflows()).find((w) => w.defaultFor === 'onsite')!.id;
  return core().workflows.saveType(await hr(), null, typeInput(code, name, workflowId, fields));
}
const customCount = async (typeId: number) => (await core().formVersions.current(typeId))!.form.fields.length - core().formVersions.templateFor('onsite')!.form.fields.length;

const trip = async (requestTypeId: number, date: string, extra?: Record<string, unknown>) =>
  (await sendOnsite(c, await staff(), { kind: 'CUSTOMER', title: 'Công tác', locationId, fromDate: date, toDate: date, purpose: 'Triển khai' }, requestTypeId, extra))[0];

const upload = async (email: string) => {
  const file = { originalname: 'ke-hoach.pdf', mimetype: 'application/pdf', size: 3, buffer: Buffer.from('pdf') } as Express.Multer.File;
  return (await core().requestForms.upload(await actorOf(email), [file]))[0].id;
};

const readFile = async (email: string, fileId: number) => sendFile(await actorOf(email), fileId, { setHeader() {}, send() {} } as unknown as Response);

test('HR khai trường cho loại đơn; cấu hình sai bị chặn, đổi trạng thái không làm mất trường', async () => {
  const workflowId = (await core().workflows.listWorkflows()).find((w) => w.defaultFor === 'onsite')!.id;
  const save = async (fields: Field[]) => core().workflows.saveType(await hr(), null, typeInput('SAI', 'Loại sai', workflowId, fields));
  const text: Field = { key: 'a', label: 'Ghi chú', type: 'text', required: false };
  await expectCode('VALIDATION', () => save([text, { ...text, key: 'b' }]));
  await expectCode('VALIDATION', () => save([{ ...text, type: 'select', options: [] }]));
  await expectCode('VALIDATION', () => save([{ ...text, type: 'money' }, { key: 'b', label: 'Tiền 2', type: 'money', required: false }]));
  // Form sai thì không tạo loại đơn.
  assert.equal((await core().workflows.listTypes()).some((t) => t.code === 'SAI'), false);

  const type = await onsiteType('CTA', 'Công tác A');
  await core().workflows.saveType(await hr(), type.id, { ...typeInput('CTA', 'Công tác A', workflowId), status: 'INACTIVE' });
  const saved = (await core().workflows.listTypes()).find((t) => t.id === type.id)!;
  assert.equal(saved.status, 'INACTIVE');
  assert.equal(await customCount(type.id), FIELDS.length);
});

test('Gửi đơn: kiểm tra trường bắt buộc, giữ nguyên nội dung lúc gửi dù HR đổi trường sau đó', async () => {
  const type = await onsiteType('CTB', 'Công tác B');
  assert.equal((await core().workflows.activeTypes('onsite')).find((t) => t.id === type.id)!.form!.fields.length, core().formVersions.templateFor('onsite')!.form.fields.length + FIELDS.length);

  await expectCode('VALIDATION', () => trip(type.id, '2026-12-21'));
  await expectCode('VALIDATION', () => trip(type.id, '2026-12-21', { contact: '0901', vehicle: 'Xe đạp' }));
  await expectCode('VALIDATION', () => trip(type.id, '2026-12-21', { contact: '0901', budget: -5 }));

  const request = await trip(type.id, '2026-12-21', { contact: ' 0901234567 ', budget: 1500000, vehicle: 'Ô tô', handover: f.manager.id });
  const workflowId = (await core().workflows.listTypes()).find((t) => t.id === type.id)!.workflowId;
  await core().workflows.saveType(await hr(), type.id, typeInput('CTB', 'Công tác B', workflowId, [{ key: 'khac', label: 'Trường khác', type: 'text', required: false }]));

  const { fields } = await lvo().onsite.trail(await manager(), request.id);
  assert.deepEqual(
    fields.map((v) => [v.label, v.text]),
    [
      ['Số điện thoại liên hệ', '0901234567'],
      ['Số tiền dự kiến', '1.500.000 đ'],
      ['Phương tiện', 'Ô tô'],
      ['Người bàn giao', f.manager.fullName],
    ],
  );
});

test('Trường chọn nhân viên chỉ gồm đồng nghiệp cùng phòng và người trong phạm vi', async () => {
  const sales = (await core().org.createDepartment(SYSTEM_HR, { code: 'KD', name: 'Kinh doanh', parentId: null, headEmployeeId: null, description: null }))!;
  const outsider = await f.person('sales@test.vn', 'EMPLOYEE', { departmentId: sales.id });
  const people = async (email: string) => (await core().requestForms.people(await actorOf(email))).map((p) => p.id);
  assert.ok((await people('staff@test.vn')).includes(f.manager.id));
  assert.ok(!(await people('staff@test.vn')).includes(outsider.id));
  assert.ok((await people('hr@test.vn')).includes(outsider.id));
  // Trường chọn người trong Team (OT, Onsite) chỉ gồm bản thân và nhân viên trực tiếp.
  const team = async (email: string) => (await core().requestForms.people(await actorOf(email), true)).map((p) => p.id).sort();
  const reports = [f.manager.id, f.staff.id, otherId].sort();
  assert.deepEqual(await team('manager@test.vn'), reports);
  assert.deepEqual(await team('hr@test.vn'), [f.hr.id]);
  const type = await onsiteType('CTE', 'Công tác E');
  await expectCode('VALIDATION', () => trip(type.id, '2026-12-29', { contact: '0901', handover: outsider.id }));
});

test('Cấp duyệt theo số tiền lấy từ trường tiền của đơn', async () => {
  const workflow = await core().workflows.saveWorkflow(await hr(), null, {
    name: 'Công tác tốn kém',
    description: null,
    levels: [level('ANY', { kind: 'MANAGER' }), { ...level('ANY', { kind: 'ROLE', roleId: await roleIdOf('BOARD') }), when: { field: 'amount', min: 20_000_000 } }],
  });
  const type = await core().workflows.saveType(await hr(), null, typeInput('CTC', 'Công tác C', workflow.id, FIELDS));
  const levels = async (date: string, budget?: number) => (await lvo().onsite.trail(await hr(), (await trip(type.id, date, { contact: '0901', budget })).id)).levels;
  assert.equal(await levels('2026-12-22', 5_000_000), 1);
  assert.equal(await levels('2026-12-23', 30_000_000), 2);
  // Bỏ trống số tiền thì vẫn qua cấp có điều kiện, để không ai né cấp duyệt bằng cách không điền.
  assert.equal(await levels('2026-12-24'), 2);
});

test('File đính kèm trong trường: chỉ người gửi và người xem được đơn mở được; không gắn được file của người khác', async () => {
  const type = await onsiteType('CTD', 'Công tác D');
  const fileId = await upload('staff@test.vn');
  await expectCode('FORBIDDEN', () => readFile('other@test.vn', fileId));
  await expectCode('VALIDATION', async () => trip(type.id, '2026-12-28', { contact: '0901', proof: [await upload('other@test.vn')] }));

  const request = await trip(type.id, '2026-12-28', { contact: '0901', proof: [fileId] });
  await readFile('staff@test.vn', fileId);
  await readFile('manager@test.vn', fileId);
  await expectCode('FORBIDDEN', () => readFile('other@test.vn', fileId));
  const [value] = (await lvo().onsite.trail(await staff(), request.id)).fields.filter((v) => v.type === 'file');
  assert.deepEqual([value.value, value.text], [[fileId], 'ke-hoach.pdf']);
});

test('Loại nghỉ cũng khai được trường riêng', async () => {
  const type = await lvo().types.create(await hr(), {
    code: 'NR',
    name: 'Nghỉ có bàn giao',
    paid: false,
    deductAnnual: false,
    countsAsWork: false,
    remoteWork: false,
    requirePunch: false,
    allowHalfDay: true,
    noticeDays: 1,
    backdateDays: 0,
    maxDays: null,
    requireAttachment: false,
    workflowId: null,
    description: null,
  });
  const template = core().formVersions.templateFor('leave')!;
  await lvo().leaveForms.save(await hr(), type.id, { form: { fields: [...template.form.fields, { key: 'note', label: 'Công việc bàn giao', type: 'textarea', required: true }] }, binding: template.binding });
  const input = { typeId: type.id, fromDate: '2027-01-05', toDate: '2027-01-05', firstSession: 'ALL' as const, lastSession: 'ALL' as const, reason: 'Việc nhà' };
  await expectCode('VALIDATION', async () => lvo().leaves.createDefault(await staff(), input));
  // Trợ lý AI không điền được trường riêng nên báo ngay khi kiểm tra.
  await expectCode('VALIDATION', async () => lvo().leaves.check(await staff(), input));

  const row = await lvo().leaves.create(await staff(), { typeId: type.id, answers: { period: { from: '2027-01-05', to: '2027-01-05' }, reason: 'Việc nhà', note: 'Giao cho Bình' } });
  assert.deepEqual((await lvo().leaves.trail(await manager(), row.id)).fields.map((v) => v.text), ['Giao cho Bình']);
});

test('Đơn sửa công và xin nghỉ việc dùng trường của loại hệ thống khi người gửi không chọn loại', async () => {
  const system = async (base: 'ot' | 'resignation') => (await core().workflows.listTypes()).find((t) => t.base === base && t.isSystem)!;
  // OT và xin nghỉ việc dùng form: thêm trường Mã dự án bắt buộc vào phiên bản mới.
  const withProject = async (base: 'ot' | 'resignation') => {
    const type = await system(base);
    const template = core().formVersions.templateFor(base)!;
    await core().formVersions.save(await hr(), type.id, { form: { fields: [...template.form.fields, { key: 'project', type: 'text', label: 'Mã dự án', required: true }] }, binding: template.binding });
    return type;
  };
  const ots = await withProject('ot');
  await withProject('resignation');
  const ot = { date: '2026-12-15', startTime: '18:00', endTime: '20:00', reason: 'Gấp tiến độ' };
  await expectCode('VALIDATION', async () => sendOt(c, await staff(), ot));
  await expectCode('VALIDATION', async () => att().ot.check(await staff(), ot));
  const [row] = await att().ot.create(await staff(), { requestTypeId: ots.id, answers: { ...ot, project: 'DA01' } });
  assert.equal((await att().ot.trail(await manager(), row.id)).fields[0].text, 'DA01');

  await expectCode('VALIDATION', async () => sendResignation(core(), await staff(), '2027-02-01', 'Chuyển nhà'));
  const resignation = await sendResignation(core(), await staff(), '2027-02-01', 'Chuyển nhà', { project: 'DA01' });
  assert.equal((await core().resignations.trail(await manager(), resignation.id)).fields[0].text, 'DA01');
});

test('Đơn thuộc loại HR tạo hiện đúng tên loại ở danh sách và hộp duyệt', async () => {
  const workflowId = (await core().workflows.listWorkflows()).find((w) => w.defaultFor === 'ot')!.id;
  const type = await core().workflows.saveType(await hr(), null, { code: 'OTDA', name: 'Làm thêm cho dự án', base: 'ot', workflowId, description: null, status: 'ACTIVE' });
  const [row] = await sendOt(c, await staff(), { date: '2026-12-16', startTime: '18:00', endTime: '19:00', reason: 'Kịp tiến độ' }, type.id);
  const listed = (await lvo().requestCenter.list(await hr())).find((r) => r.kind === 'ot' && r.id === row.id)!;
  assert.equal(listed.title, 'Làm thêm cho dự án');
  const waiting = (await c.modules.home.services.home.inbox(await manager())).find((r) => r.type === 'ot' && r.id === row.id)!;
  assert.equal(waiting.title, 'Làm thêm cho dự án');
});

test('Loại đi muộn do HR tạo: tên loại làm tiêu đề, loại và số phút vẫn hiện ở dòng chi tiết', async () => {
  const workflowId = (await core().workflows.listWorkflows()).find((w) => w.defaultFor === 'late-early')!.id;
  const type = await core().workflows.saveType(await hr(), null, { code: 'MCT', name: 'Đi muộn do công tác', base: 'late-early', workflowId, description: null, status: 'ACTIVE' });
  const shiftId = 1;
  const own = await sendLateEarly(c, await staff(), { date: '2026-12-17', shiftId, kind: 'EARLY', minutes: 20, reason: 'Gặp khách' }, type.id);
  const system = await sendLateEarly(c, await staff(), { date: '2026-12-18', shiftId, kind: 'LATE', minutes: 15, reason: 'Kẹt xe' });
  const inbox = await c.modules.home.services.home.inbox(await manager());
  const center = await lvo().requestCenter.list(await hr());
  const pick = <T extends { id: number }>(list: T[], key: (r: T) => string, id: number) => list.find((r) => key(r) === 'late-early' && r.id === id)!;

  const waiting = pick(inbox, (r) => r.type, own.id);
  assert.equal(waiting.title, 'Đi muộn do công tác');
  assert.match(waiting.detail, /^Về sớm 20 phút, 17\/12\/2026, ca /);
  const listed = pick(center, (r) => r.kind, own.id);
  assert.equal(listed.title, 'Đi muộn do công tác');
  assert.match(listed.when, /^Về sớm 20 phút, 17\/12\/2026, ca /);

  // Loại hệ thống đã có số phút ở tiêu đề nên không lặp lại.
  assert.equal(pick(inbox, (r) => r.type, system.id).title, 'Đi muộn 15 phút');
  assert.match(pick(inbox, (r) => r.type, system.id).detail, /^18\/12\/2026, ca /);
  assert.match(pick(center, (r) => r.kind, system.id).when, /^18\/12\/2026, ca /);
});

test('Sửa yêu cầu Onsite đang chờ: form theo phiên bản lúc gửi, có giá trị cũ; sửa được cả trường HR thêm, kiểm tra như khi gửi', async () => {
  const type = await onsiteType('CTS', 'Công tác sửa');
  const request = await trip(type.id, '2027-01-06', { contact: '0901', vehicle: 'Ô tô' });
  // HR đổi form sau khi gửi: hộp sửa vẫn theo phiên bản lúc gửi.
  const workflowId = (await core().workflows.listTypes()).find((t) => t.id === type.id)!.workflowId;
  await core().workflows.saveType(await hr(), type.id, typeInput('CTS', 'Công tác sửa', workflowId, [{ key: 'khac', label: 'Trường khác', type: 'text', required: false }]));

  const editing = await lvo().onsite.editForm(await staff(), request.id);
  assert.ok(editing.form.fields.some((f) => f.key === 'contact'));
  assert.equal(editing.form.fields.some((f) => f.key === 'khac'), false);
  // Người đi cùng đổi ở Người tham gia nên không có trong hộp sửa.
  assert.equal(editing.form.fields.some((f) => f.key === editing.binding.memberIds), false);
  assert.equal(editing.answers.contact, '0901');
  assert.equal(editing.answers.title, 'Công tác');
  assert.deepEqual(editing.answers.period, { from: '2027-01-06', to: '2027-01-06' });

  const answers = { ...editing.answers, title: 'Công tác Đà Nẵng', contact: '0912', vehicle: 'Máy bay' };
  await expectCode('VALIDATION', async () => lvo().onsite.update(await staff(), request.id, { ...answers, contact: '' }));
  await expectCode('VALIDATION', async () => lvo().onsite.update(await staff(), request.id, { ...answers, vehicle: 'Xe đạp' }));
  await expectCode('FORBIDDEN', async () => lvo().onsite.update(await manager(), request.id, answers));
  const saved = await lvo().onsite.update(await staff(), request.id, answers);
  assert.equal(saved!.title, 'Công tác Đà Nẵng');
  const { fields } = await lvo().onsite.trail(await manager(), request.id);
  assert.deepEqual(fields.map((v) => [v.label, v.text]), [['Số điện thoại liên hệ', '0912'], ['Phương tiện', 'Máy bay']]);
});
