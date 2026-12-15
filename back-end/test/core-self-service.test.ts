import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { eq } from 'drizzle-orm';
import ExcelJS from 'exceljs';
import { createApp } from '../src/app.ts';
import { findUserByEmail } from '../src/modules/core/index.ts';
import { personalSchema } from '../src/modules/core/models/employee.validation.ts';
import { buildCsv } from '../src/shared/adapters/spreadsheet.ts';
import { setClock } from '../src/shared/clock.ts';
import { db } from '../src/shared/db.ts';
import { parse } from '../src/shared/http.ts';
import { notifications } from '../src/shared/schema.ts';
import { actorOf, boot, closeDb, employeeInput, expectCode, orgFixture, SYSTEM_HR } from './helpers.ts';

// CORE-05 (nhân viên tự đề nghị cập nhật hồ sơ) và CORE-06 (import hồ sơ từ Excel): chủ dự án chốt ngày 17/11/2026,
// khác giả định ở CORE mục 10 câu 1 và câu 2.
let c: Awaited<ReturnType<typeof boot>>;
let f: Awaited<ReturnType<typeof orgFixture>>;
let server: Server;
let base: string;

const core = () => c.modules.core.services;
const staff = () => actorOf('staff@test.vn');
const hr = () => actorOf('hr@test.vn');
const profileOf = async (id: number) => (await core().employees.detail(await hr(), id)) as Record<string, unknown>;
const titlesFor = async (email: string) => {
  const user = (await findUserByEmail(email))!;
  return (await db().select().from(notifications).where(eq(notifications.userId, user.id))).map((n) => n.title);
};

// Form gửi đủ các trường cá nhân, đã điền sẵn giá trị hiện tại.
async function personalForm(employeeId: number, patch: Record<string, string | null>) {
  return { ...parse(personalSchema, await profileOf(employeeId)), ...patch };
}

before(async () => {
  setClock('2026-11-17 09:00:00');
  c = await boot();
  f = await orgFixture(c);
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

test('CORE-05: chỉ nhận trường Cá nhân, Liên hệ, Học vấn; trường Công việc bị bỏ qua ở biên', () => {
  const parsed = parse(personalSchema, { fullName: 'Lê Văn A', gender: 'Nam', birthDate: '1995-05-20', phone: '0901234567', workEmail: 'khac@test.vn', joinDate: '2020-01-01', employeeType: 'OFFICIAL' });
  assert.equal(parsed.fullName, 'Lê Văn A');
  assert.equal('workEmail' in parsed, false);
  assert.equal('joinDate' in parsed, false);
  assert.equal('employeeType' in parsed, false);
});

test('CORE-05: lưu đúng các trường thay đổi, báo HR; chưa đổi gì hoặc đang có đề nghị chờ thì chặn', async () => {
  const actor = await staff();
  await assert.rejects(async () => core().profileRequests.create(actor, await personalForm(f.staff.id, {}), null, []), /chưa thay đổi/);

  const request = await core().profileRequests.create(actor, await personalForm(f.staff.id, { phone: '0912345678', address: '12 Lê Lợi, Huế' }), 'Chuyển nhà', []);
  assert.equal(request.status, 'PENDING');
  assert.deepEqual(
    request.changes.map((ch) => [ch.label, ch.oldValue, ch.newValue]),
    [
      ['Số điện thoại', '0901234567', '0912345678'],
      ['Địa chỉ hiện tại', null, '12 Lê Lợi, Huế'],
    ],
  );
  assert.ok((await titlesFor('hr@test.vn')).some((t) => t.includes('đề nghị cập nhật hồ sơ')));
  // Hồ sơ chưa đổi cho tới khi HR duyệt.
  assert.equal((await profileOf(f.staff.id)).phone, '0901234567');
  await assert.rejects(async () => core().profileRequests.create(actor, await personalForm(f.staff.id, { major: 'CNTT' }), null, []), /đang có một đề nghị/);

  // Hộp việc cần duyệt: HR thấy, chính nhân viên thì không.
  const hrInbox = await c.modules.home.services.home.inbox(await hr());
  assert.ok(hrInbox.some((i) => i.type === 'profile' && i.id === request.id && i.link === `/nhan-vien/${f.staff.id}`));
  assert.equal((await c.modules.home.services.home.inbox(actor)).some((i) => i.type === 'profile'), false);
});

test('CORE-05: HR duyệt thì ghi vào hồ sơ và lịch sử, báo nhân viên; không ai tự duyệt của mình', async () => {
  const [request] = await core().profileRequests.list(await hr(), { employeeId: f.staff.id, status: 'PENDING' });
  await expectCode('FORBIDDEN', async () => core().profileRequests.approve(await staff(), request.id));
  const approved = await core().profileRequests.approve(await hr(), request.id);
  assert.equal(approved.status, 'APPROVED');
  assert.equal(approved.decidedBy, f.hr.fullName);
  const profile = await profileOf(f.staff.id);
  assert.equal(profile.phone, '0912345678');
  assert.equal(profile.address, '12 Lê Lợi, Huế');
  const history = await core().employees.history(await hr(), f.staff.id);
  assert.ok(history.some((h) => h.field === 'Số điện thoại' && h.newValue === '0912345678' && h.note === 'Theo đề nghị của nhân viên'));
  assert.ok((await titlesFor('staff@test.vn')).includes('Đề nghị cập nhật hồ sơ đã được duyệt'));
  await expectCode('INVALID_STATE', async () => core().profileRequests.approve(SYSTEM_HR, request.id));

  const own = await core().profileRequests.create(await hr(), await personalForm(f.hr.id, { school: 'ĐH Huế' }), null, []);
  await expectCode('FORBIDDEN', async () => core().profileRequests.approve(await hr(), own.id));
  await core().profileRequests.cancel(await hr(), own.id);
});

test('CORE-05: CCCD trùng người khác bị chặn ngay khi gửi; từ chối phải có lý do; chỉ người gửi được hủy', async () => {
  await core().employees.update(SYSTEM_HR, f.manager.id, { ...employeeInput(f.department.id, f.position.id, { workEmail: 'manager@test.vn', fullName: f.manager.fullName }), nationalId: '001095000123' });
  await expectCode('MSG-CORE-03', async () => core().profileRequests.create(await staff(), await personalForm(f.staff.id, { nationalId: '001095000123' }), null, []));

  const request = await core().profileRequests.create(await staff(), await personalForm(f.staff.id, { educationLevel: 'MASTER' }), null, []);
  await expectCode('VALIDATION', async () => core().profileRequests.reject(await hr(), request.id, '  '));
  const rejected = await core().profileRequests.reject(await hr(), request.id, 'Thiếu bằng thạc sĩ');
  assert.equal(rejected.status, 'REJECTED');
  assert.equal(rejected.decisionReason, 'Thiếu bằng thạc sĩ');
  assert.equal((await profileOf(f.staff.id)).educationLevel, null);
  assert.ok((await titlesFor('staff@test.vn')).includes('Đề nghị cập nhật hồ sơ bị từ chối'));

  const next = await core().profileRequests.create(await staff(), await personalForm(f.staff.id, { educationLevel: 'MASTER' }), null, []);
  await expectCode('FORBIDDEN', async () => core().profileRequests.cancel(await hr(), next.id));
  assert.equal((await core().profileRequests.cancel(await staff(), next.id)).status, 'CANCELLED');
  // Nhân viên chỉ thấy đề nghị của mình.
  assert.ok((await core().profileRequests.list(await staff(), {})).every((r) => r.employeeId === f.staff.id));
});

const HEADER = Array.from({ length: 29 }, (_, i) => `Cột ${i + 1}`);
// Thứ tự cột theo file mẫu: họ tên, giới tính, ngày sinh, SĐT, email, ngày vào làm, mã phòng ban, chức danh, mã NV quản lý, loại NV, ..., CCCD ở cột 13.
const line = (name: string, email: string, patch: Partial<Record<number, string>> = {}) => {
  const cells = [name, 'Nữ', '20/05/1996', '0987654321', email, '01/11/2026', 'KT', 'Lập trình viên', '', 'Thử việc', '', 'Full-time', ''];
  for (const [index, value] of Object.entries(patch)) cells[Number(index)] = value!;
  return cells;
};
const csvFile = (rows: string[][]) => ({ buffer: buildCsv(HEADER, rows), name: 'nhan-vien.csv' });

test('CORE-06: xem trước báo lỗi từng dòng; dòng hợp lệ vẫn nhập; bù số 0 đầu của SĐT và CCCD', async () => {
  const file = csvFile([
    line('Trần Thị Hoa', 'hoa.tran@test.vn', { 2: '1996-05-20', 3: '987654321', 12: '1096001234' }),
    line('', 'trong@test.vn'),
    line('Ngày Sai', 'ngaysai@test.vn', { 2: '31/02/1996' }),
    line('Phòng Lạ', 'phongla@test.vn', { 6: 'XYZ' }),
    line('Trùng Email', 'HOA.TRAN@test.vn'),
    line('Email Cũ', 'staff@test.vn'),
    line('Loại Lạ', 'loaila@test.vn', { 9: 'Học việc' }),
    line('Lê Minh Quân', 'quan.le@test.vn', { 1: 'nam', 8: f.manager.code }),
  ]);
  const preview = await core().imports.preview(file);
  assert.equal(preview.total, 8);
  assert.deepEqual(
    preview.valid.map((r) => r.workEmail),
    ['hoa.tran@test.vn', 'quan.le@test.vn'],
  );
  const errorOf = (n: number) => preview.errors.find((e) => e.line === n)?.error ?? '';
  assert.match(errorOf(3), /Thiếu Họ và tên/);
  assert.match(errorOf(4), /Ngày sinh sai định dạng/);
  assert.match(errorOf(5), /Mã phòng ban không tồn tại/);
  assert.match(errorOf(6), /trùng với một dòng phía trên/);
  assert.match(errorOf(7), /Email công ty đã được dùng/);
  assert.match(errorOf(8), /Loại nhân viên không hợp lệ/);

  const result = await core().imports.commit(await hr(), file, true);
  assert.equal(result.created.length, 2);
  assert.equal(result.errors.length, 6);
  const hoa = result.created.find((r) => r.workEmail === 'hoa.tran@test.vn')!;
  assert.ok(hoa.code.startsWith('NV'));
  // Chưa cấu hình email thì trả mật khẩu tạm để HR chuyển tay.
  assert.ok(hoa.tempPassword);
  const hoaEmployee = (await c.modules.core.api.employeeByCode(hoa.code))!;
  const profile = await profileOf(hoaEmployee.id);
  assert.equal(profile.phone, '0987654321');
  assert.equal(profile.nationalId, '001096001234');
  assert.equal(profile.birthDate, '1996-05-20');
  assert.equal(profile.employeeType, 'PROBATION');
  assert.ok(await findUserByEmail('hoa.tran@test.vn'));
  const quan = (await profileOf((await c.modules.core.api.employeeByCode(result.created[1].code))!.id)) as Record<string, unknown>;
  assert.equal(quan.gender, 'Nam');
  assert.equal(quan.managerName, f.manager.fullName);

  // Nhập lại cùng file: các dòng đã nhập giờ bị trùng email, không tạo thêm ai.
  const again = await core().imports.commit(await hr(), file, false);
  assert.equal(again.created.length, 0);
});

test('CORE-06: không tạo tài khoản khi HR bỏ chọn; file rỗng hoặc quá dài bị chặn', async () => {
  const result = await core().imports.commit(await hr(), csvFile([line('Không Tài Khoản', 'ko.tk@test.vn')]), false);
  assert.equal(result.created.length, 1);
  assert.equal(result.created[0].tempPassword, undefined);
  assert.equal(await findUserByEmail('ko.tk@test.vn'), undefined);
  await expectCode('FILE', () => core().imports.preview(csvFile([])));
  await expectCode('FILE', () => core().imports.preview(csvFile(Array.from({ length: 1001 }, (_, i) => line(`Người ${i}`, `n${i}@test.vn`)))));
});

test('CORE-06: file mẫu có sheet Danh mục với mã phòng ban; route import không bị nhầm thành mã nhân viên', async () => {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load((await core().imports.template()) as never);
  assert.deepEqual(
    workbook.worksheets.map((s) => s.name),
    ['Nhân viên', 'Danh mục'],
  );
  assert.equal(workbook.worksheets[0].getRow(1).cellCount, 29);
  assert.equal(workbook.worksheets[1].getCell('A2').value, 'KT');

  const { hashPassword } = await import('../src/modules/core/services/auth.service.ts');
  const accounts = await import('../src/modules/core/models/account.repo.ts');
  for (const email of ['hr@test.vn', 'manager@test.vn']) await accounts.setPassword((await accounts.findUserByEmail(email))!.id, hashPassword('Test@123'), false);
  const login = async (email: string) =>
    (await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'Test@123' }) })).headers.get('set-cookie')!.split(';')[0];
  const template = await fetch(`${base}/api/employees/import/template`, { headers: { Cookie: await login('hr@test.vn') } });
  assert.equal(template.status, 200);
  assert.match(template.headers.get('content-type') ?? '', /spreadsheetml/);
  // Quy trình mặc định của cập nhật hồ sơ chỉ có cấp HR: Manager không duyệt được.
  const pending = (await core().profileRequests.list(await hr(), { status: 'PENDING' }))[0] ?? (await core().profileRequests.create(await staff(), await personalForm(f.staff.id, { school: 'ĐH Vinh' }), null, []));
  const denied = await fetch(`${base}/api/profile-requests/${pending.id}/approve`, { method: 'POST', headers: { Cookie: await login('manager@test.vn') } });
  assert.equal(denied.status, 403);
});

test('Nhân viên tự đổi ảnh đại diện của mình, lưu ngay không qua duyệt; không đổi được ảnh của người khác', async () => {
  const { hashPassword } = await import('../src/modules/core/services/auth.service.ts');
  const accounts = await import('../src/modules/core/models/account.repo.ts');
  await accounts.setPassword((await accounts.findUserByEmail('staff@test.vn'))!.id, hashPassword('Test@123'), false);
  const cookie = (await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'staff@test.vn', password: 'Test@123' }) })).headers.get('set-cookie')!.split(';')[0];
  const photo = (type = 'image/png') => {
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array([137, 80, 78, 71])], { type }), 'anh.png');
    return form;
  };

  const pendingBefore = (await core().profileRequests.list(await hr(), { status: 'PENDING', employeeId: f.staff.id })).length;
  const saved = await fetch(`${base}/api/me/avatar`, { method: 'POST', headers: { Cookie: cookie }, body: photo() });
  assert.equal(saved.status, 200);
  const avatarFileId = (await profileOf(f.staff.id)).avatarFileId;
  assert.ok(avatarFileId);
  assert.equal(((await saved.json()) as { avatarFileId: number }).avatarFileId, avatarFileId);
  // Không tạo đề nghị chờ HR duyệt.
  assert.equal((await core().profileRequests.list(await hr(), { status: 'PENDING', employeeId: f.staff.id })).length, pendingBefore);

  const wrongType = await fetch(`${base}/api/me/avatar`, { method: 'POST', headers: { Cookie: cookie }, body: photo('application/pdf') });
  assert.equal(wrongType.status, 422);
  const noFile = await fetch(`${base}/api/me/avatar`, { method: 'POST', headers: { Cookie: cookie }, body: new FormData() });
  assert.equal(noFile.status, 422);
  const other = await fetch(`${base}/api/employees/${f.manager.id}/avatar`, { method: 'POST', headers: { Cookie: cookie }, body: photo() });
  assert.equal(other.status, 403);
});
