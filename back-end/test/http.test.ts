import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { createApp } from '../src/app.ts';
import { setClock } from '../src/shared/clock.ts';
import { saveSetting } from '../src/shared/settings.ts';
import { actorOf, boot, closeDb, orgFixture } from './helpers.ts';

let c: Awaited<ReturnType<typeof boot>>;
let server: Server;
let base: string;

async function call(path: string, options: { method?: string; body?: unknown; cookie?: string } = {}) {
  const response = await fetch(`${base}/api${path}`, {
    method: options.method ?? (options.body ? 'POST' : 'GET'),
    headers: { 'Content-Type': 'application/json', ...(options.cookie ? { Cookie: options.cookie } : {}) },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const body = (await response.json().catch(() => null)) as { error: { message: string } } | null;
  return { status: response.status, body, cookie: response.headers.get('set-cookie')?.split(';')[0] };
}

const loginAs = async (email: string, password: string) => (await call('/auth/login', { body: { email, password } })).cookie!;

before(async () => {
  setClock('2026-11-02 09:00:00');
  c = await boot();
  const f = await orgFixture(c);
  // Tài khoản kiểm thử có mật khẩu đã biết và không bị buộc đổi.
  const { hashPassword } = await import('../src/modules/core/services/auth.service.ts');
  const accounts = await import('../src/modules/core/models/account.repo.ts');
  for (const email of ['staff@test.vn', 'hr@test.vn', 'manager@test.vn']) {
    const user = (await accounts.findUserByEmail(email))!;
    await accounts.setPassword(user.id, hashPassword('Test@123'), false);
  }
  assert.ok(f.staff);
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

test('Chưa đăng nhập bị chặn ở mọi API nghiệp vụ của 5 module', async () => {
  for (const path of ['/employees', '/att/timesheet', '/lvo/leave', '/rec/jobs', '/home']) {
    assert.equal((await call(path)).status, 401, path);
  }
  assert.equal((await call('/auth/me')).body, null);
});

test('Chấm công phải gửi vị trí hợp lệ của thiết bị', async () => {
  const cookie = await loginAs('staff@test.vn', 'Test@123');
  const missing = await call('/att/punch', { method: 'POST', cookie });
  assert.equal(missing.status, 422);
  assert.equal(missing.body?.error.message, 'Không nhận được vị trí của thiết bị.');
  assert.equal((await call('/att/punch', { body: { lat: 200, lng: 105, accuracy: 10 }, cookie })).status, 422);
});

test('Chấm công kèm ảnh qua multipart; ảnh chỉ người trong phạm vi xem lượt chấm mới mở được', async () => {
  const position = { lat: 21.0285, lng: 105.8542, accuracy: 20 };
  const site = { name: 'Văn phòng', address: '1 Tràng Tiền, Hà Nội', lat: position.lat, lng: position.lng, radius: 150, forAttendance: true };
  await c.modules.lvo.services.locations.create(await actorOf('hr@test.vn'), site);
  await saveSetting('att.punch_camera', true);
  const form = new FormData();
  for (const [key, value] of Object.entries(position)) form.set(key, String(value));
  form.set('photo', new Blob(['anh'], { type: 'image/jpeg' }), 'cham-cong.jpg');
  const punch = async (email: string) => {
    const response = await fetch(`${base}/api/att/punch`, { method: 'POST', headers: { Cookie: await loginAs(email, 'Test@123') }, body: form });
    assert.equal(response.status, 201);
    return ((await response.json()) as { photoFileId: number }).photoFileId;
  };
  const statusFor = async (email: string, fileId: number) => (await fetch(`${base}/api/files/${fileId}`, { headers: { Cookie: await loginAs(email, 'Test@123') } })).status;

  const staffPhoto = await punch('staff@test.vn');
  assert.equal(await statusFor('staff@test.vn', staffPhoto), 200);
  assert.equal(await statusFor('manager@test.vn', staffPhoto), 200);
  assert.equal(await statusFor('hr@test.vn', staffPhoto), 200);
  assert.equal(await statusFor('staff@test.vn', await punch('manager@test.vn')), 403);
  await saveSetting('att.punch_camera', false);
});

test('HR tạo hộ đơn nghỉ qua API và duyệt luôn; Employee gửi kèm mã người khác bị chặn', async () => {
  const hrCookie = await loginAs('hr@test.vn', 'Test@123');
  const staffCookie = await loginAs('staff@test.vn', 'Test@123');
  const staff = await actorOf('staff@test.vn');
  const manager = await actorOf('manager@test.vn');
  const types = (await call('/lvo/types', { cookie: staffCookie })).body as unknown as { id: number; code: string }[];
  // Đơn nghỉ gửi câu trả lời theo form của loại nghỉ.
  const leaveBody = (extra: Record<string, unknown>) => ({ typeId: types.find((t) => t.code === 'KL')!.id, answers: { period: { from: '2026-11-05', to: '2026-11-05' }, reason: 'Nằm viện' }, ...extra });
  assert.equal((await call('/lvo/leave', { cookie: staffCookie, body: leaveBody({ employeeId: manager.employeeId }) })).status, 403);
  const created = await call('/lvo/leave', { cookie: hrCookie, body: leaveBody({ employeeId: staff.employeeId, autoApprove: true }) });
  assert.equal(created.status, 201);
  const leave = created.body as unknown as { employeeId: number; status: string };
  assert.deepEqual([leave.employeeId, leave.status], [staff.employeeId, 'APPROVED']);
});

test('Hợp đồng kèm tệp qua multipart: nhân viên mở được tệp của mình, Manager thì không, chỉ HR được sửa', async () => {
  const hrCookie = await loginAs('hr@test.vn', 'Test@123');
  const staffCookie = await loginAs('staff@test.vn', 'Test@123');
  const managerCookie = await loginAs('manager@test.vn', 'Test@123');
  const staff = await actorOf('staff@test.vn');
  const form = new FormData();
  const fields = { employeeId: String(staff.employeeId), number: 'HD-HTTP', type: 'INDEFINITE', signedDate: '2026-01-01', startDate: '2026-01-01', endDate: '' };
  for (const [key, value] of Object.entries(fields)) form.set(key, value);
  form.set('file', new Blob(['pdf'], { type: 'application/pdf' }), 'hop-dong.pdf');
  const send = (cookie: string) => fetch(`${base}/api/contracts`, { method: 'POST', headers: { Cookie: cookie }, body: form });

  assert.equal((await send(staffCookie)).status, 403);
  const created = await send(hrCookie);
  assert.equal(created.status, 201);
  const { id: contractId, fileId } = (await created.json()) as { id: number; fileId: number };
  const openFile = async (cookie: string) => (await fetch(`${base}/api/files/${fileId}`, { headers: { Cookie: cookie } })).status;
  assert.equal(await openFile(staffCookie), 200);
  assert.equal(await openFile(hrCookie), 200);
  assert.equal(await openFile(managerCookie), 403);
  assert.equal((await call(`/employees/${staff.employeeId}/contracts`, { cookie: managerCookie })).status, 403);
  assert.equal((await call(`/contracts/${contractId}/terminate`, { body: { date: '2026-02-01', reason: 'Thử' }, cookie: staffCookie })).status, 403);
  assert.equal((await call(`/contracts/${contractId}`, { method: 'DELETE', cookie: staffCookie })).status, 403);
  assert.equal((await call('/settings/contract', { cookie: hrCookie })).status, 200);
  assert.equal((await call('/settings/contract', { cookie: staffCookie })).status, 403);
  assert.equal((await call(`/contracts/${contractId}`, { method: 'DELETE', cookie: hrCookie })).status, 200);
  assert.equal(await openFile(hrCookie), 404);
});

test('Đăng nhập sai không tiết lộ email có tồn tại hay không', async () => {
  const wrongPassword = await call('/auth/login', { body: { email: 'staff@test.vn', password: 'sai' } });
  const noSuchEmail = await call('/auth/login', { body: { email: 'khong-co@test.vn', password: 'sai' } });
  assert.equal(wrongPassword.body?.error.message, noSuchEmail.body?.error.message);
  assert.equal(wrongPassword.body?.error.message, 'Email hoặc mật khẩu không đúng.');
});

test('BR-CORE-16: tài khoản mật khẩu tạm chỉ được đổi mật khẩu', async () => {
  const cookie = await loginAs('admin@hrm.local', 'Admin@123');
  assert.equal((await call('/roles', { cookie })).status, 403);
  assert.equal((await call('/auth/change-password', { body: { oldPassword: 'Admin@123', newPassword: 'Moi@12345' }, cookie })).status, 200);
  assert.equal((await call('/roles', { cookie })).status, 200);
});

// Chủ dự án chốt 13/12/2026: System Admin toàn quyền hệ thống, gọi được cả API của HR.
test('Admin toàn quyền: gọi được API của HR; không chấm công khi tài khoản không gắn nhân viên', async () => {
  const cookie = await loginAs('admin@hrm.local', 'Moi@12345');
  const range = 'from=2026-11-01&to=2026-11-30';
  for (const path of [`/att/timesheet/matrix?${range}`, `/att/timesheet/export?${range}`, '/att/periods', `/att/punches?${range}`, '/att/imports', '/contracts', '/rec/candidates', '/audit', '/accounts']) {
    assert.equal((await call(path, { cookie })).status, 200, path);
  }
  const punch = await call('/att/punch', { body: { lat: 21, lng: 105, accuracy: 10 }, cookie });
  assert.equal(punch.body?.error.message, 'Tài khoản này không gắn với nhân viên.');
});

test('Số dư phép: Admin không gắn nhân viên thì 403 có lời nhắn; HR hỏi mã nhân viên không có thì 404', async () => {
  const admin = await loginAs('admin@hrm.local', 'Moi@12345');
  const mine = await call('/lvo/balance?year=2026', { cookie: admin });
  assert.equal(mine.status, 403);
  assert.equal(mine.body?.error.message, 'Tài khoản này không gắn với nhân viên.');
  const hr = await loginAs('hr@test.vn', 'Test@123');
  assert.equal((await call('/lvo/balance?year=2026&employeeId=999999', { cookie: hr })).status, 404);
});

test('Employee không gọi được API của HR dù biết đường dẫn', async () => {
  const cookie = await loginAs('staff@test.vn', 'Test@123');
  for (const path of ['/accounts', '/audit', '/att/imports', '/rec/candidates', '/lvo/balances?year=2026']) {
    const { status } = await call(path, { cookie });
    if (path.startsWith('/lvo/balances')) assert.equal(status, 200, 'Số dư của mình vẫn xem được');
    else assert.equal(status, 403, path);
  }
  assert.equal((await call('/settings/att', { cookie })).status, 403);
  assert.equal((await call('/employees', { method: 'POST', body: {}, cookie })).status, 403);
});

test('Sơ đồ nhân sự theo đúng phạm vi dữ liệu và không lộ thông tin cá nhân', async () => {
  const lines = async (email: string) => (await call('/employees/reporting-lines', { cookie: await loginAs(email, 'Test@123') })).body as unknown as Record<string, unknown>[];
  const everyone = await lines('hr@test.vn');
  const own = await lines('staff@test.vn');
  assert.equal(everyone.length, 3);
  assert.equal(own.length, 1);
  assert.equal(own[0].fullName, everyone.find((row) => row.id === own[0].id)?.fullName);
  for (const field of ['nationalId', 'phone', 'personalEmail', 'address', 'birthDate']) assert.ok(!(field in everyone[0]), `Lộ trường ${field}`);
});

test('Đăng xuất làm phiên hết hiệu lực; API không có thì trả 404 JSON', async () => {
  const cookie = await loginAs('hr@test.vn', 'Test@123');
  assert.equal((await call('/home', { cookie })).status, 200);
  assert.equal((await call('/khong-co', { cookie })).status, 404);
  await call('/auth/logout', { method: 'POST', cookie });
  assert.equal((await call('/home', { cookie })).status, 401);
});

test('Trường thêm của loại nghỉ thành trường của biểu mẫu; tải tệp cho trường cần đăng nhập', async () => {
  const hrCookie = await loginAs('hr@test.vn', 'Test@123');
  const staffCookie = await loginAs('staff@test.vn', 'Test@123');
  const template = (await call('/lvo/types/form-template', { cookie: hrCookie })).body as unknown as { form: { fields: unknown[] }; binding: Record<string, string> };
  const created = await call('/lvo/types', {
    cookie: hrCookie,
    body: { code: 'NR', name: 'Nghỉ có bàn giao', paid: false, deductAnnual: false, form: { form: { fields: [...template.form.fields, { key: 'note', label: 'Công việc bàn giao', type: 'text', required: true }] }, binding: template.binding } },
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const typeId = (created.body as unknown as { id: number }).id;

  const form = (await call(`/lvo/types/${typeId}/form`, { cookie: hrCookie })).body as unknown as { form: { fields: { key: string }[] } };
  assert.ok(form.form.fields.some((f) => f.key === 'note'));
  const leave = await call('/lvo/leave', { cookie: staffCookie, body: { typeId, answers: { period: { from: '2026-11-16', to: '2026-11-16' }, reason: 'Việc nhà', note: 'Giao cho Bình' } } });
  assert.equal(leave.status, 201, JSON.stringify(leave.body));

  const resignation = await call('/resignations', { cookie: staffCookie, body: { requestTypeId: (await c.modules.core.services.workflows.listTypes()).find((t) => t.base === 'resignation' && t.isSystem)!.id, answers: { lastDate: '2027-02-01', reason: 'Chuyển nhà' } } });
  assert.equal(resignation.status, 201, JSON.stringify(resignation.body));
  const trail = await call(`/resignations/${(resignation.body as unknown as { id: number }).id}/approval`, { cookie: staffCookie });
  assert.deepEqual((trail.body as unknown as { fields: unknown[] }).fields, []);

  const file = new FormData();
  file.set('files', new Blob(['pdf'], { type: 'application/pdf' }), 'ke-hoach.pdf');
  assert.equal((await fetch(`${base}/api/request-files`, { method: 'POST', body: file })).status, 401);
  const uploaded = await fetch(`${base}/api/request-files`, { method: 'POST', headers: { Cookie: staffCookie }, body: file });
  assert.equal(uploaded.status, 201);
});

// Gọi qua API vì controller lọc bỏ khóa không khai báo, gọi thẳng service thì không thấy.
test('Đơn làm thêm giờ, điều chỉnh công: HR thêm trường vào biểu mẫu loại đơn, nhân viên gửi câu trả lời qua API, người duyệt thấy trường thêm', async () => {
  const hrCookie = await loginAs('hr@test.vn', 'Test@123');
  const staffCookie = await loginAs('staff@test.vn', 'Test@123');
  const cases = [
    { base: 'adjustment', path: '/att/adjustments', answers: { date: '2026-11-02', shiftId: 1, kind: 'IN', checkIn: '08:00', reason: 'Quên chấm' } },
    { base: 'ot', path: '/att/ot', answers: { date: '2026-11-03', startTime: '18:00', endTime: '19:00', reason: 'Kịp tiến độ' } },
  ];
  for (const { base: root, path, answers } of cases) {
    const template = (await call(`/request-types/form-template/${root}`, { cookie: hrCookie })).body as unknown as { form: { fields: unknown[] }; binding: Record<string, string> };
    const type = await call('/request-types', {
      cookie: hrCookie,
      body: { code: `HT-${root}`, name: `Có mã dự án ${root}`, base: root, form: { form: { fields: [...template.form.fields, { key: 'project', type: 'text', label: 'Mã dự án', required: true }] }, binding: template.binding } },
    });
    assert.equal(type.status, 201, JSON.stringify(type.body));
    const requestTypeId = (type.body as unknown as { id: number }).id;

    const missing = await call(path, { cookie: staffCookie, body: { requestTypeId, answers } });
    assert.equal(missing.status, 422, root);
    const sent = await call(path, { cookie: staffCookie, body: { requestTypeId, answers: { ...answers, project: 'DA01' } } });
    assert.equal(sent.status, 201, `${root}: ${JSON.stringify(sent.body)}`);
    const row = ([sent.body].flat() as unknown as { id: number }[])[0]!;
    const trail = await call(`${path}/${row.id}/approval`, { cookie: staffCookie });
    assert.equal((trail.body as unknown as { fields: { text: string }[] }).fields[0]?.text, 'DA01', root);
    // Gửi kiểu cũ (từng giá trị rời) không còn được nhận.
    assert.equal((await call(path, { cookie: staffCookie, body: { requestTypeId, ...answers } })).status, 422, root);
  }
});

test('Ngày không có thật hoặc ký tự lạ trên đường dẫn: báo 422 có lời nhắn, không phải lỗi hệ thống', async () => {
  const cookie = await loginAs('hr@test.vn', 'Test@123');
  for (const range of ['from=2026-13-45&to=2026-99-99', 'from=2026-02-31&to=2026-03-01', 'from=abc&to=2026-03-01']) {
    for (const path of ['/att/schedule', '/att/punches', '/att/adjustments', '/att/timesheet/matrix', '/att/report/period', '/reports/workforce', '/lvo/leave', '/lvo/absence-calendar', '/rec/candidates', '/rec/interviews']) {
      const response = await call(`${path}?${range}`, { cookie });
      assert.deepEqual([response.status, response.body?.error.message], [422, 'Ngày không hợp lệ.'], `${path}?${range}`);
    }
  }
  for (const path of ['/employees', '/employees/pick', '/lvo/locations', '/rec/candidates']) assert.equal((await call(`${path}?q=%00`, { cookie })).status, 422, path);
  assert.equal((await call('/att/schedule?from=2028-02-29&to=2028-02-29', { cookie })).status, 200);
});

test('Tải ảnh, logo, tệp chấm công mà không kèm tệp: báo 422 nhắc chọn tệp', async () => {
  const cookie = await loginAs('hr@test.vn', 'Test@123');
  const staff = await actorOf('staff@test.vn');
  // Chỉ nhập được file khi công ty dùng máy chấm công.
  await saveSetting('core.attendance_mode', 'DEVICE');
  for (const path of ['/org/company/logo', `/employees/${staff.employeeId}/avatar`, '/att/imports']) {
    const response = await call(path, { method: 'POST', cookie });
    assert.deepEqual([response.status, response.body?.error.message], [422, 'Vui lòng chọn tệp.'], path);
  }
  await saveSetting('core.attendance_mode', 'SYSTEM');
});
