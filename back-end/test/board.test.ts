import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { eq } from 'drizzle-orm';
import { createApp } from '../src/app.ts';
import { findUserByEmail } from '../src/modules/core/index.ts';
import { resolveLevels } from '../src/modules/core/models/policy.ts';
import { setClock } from '../src/shared/clock.ts';
import { db } from '../src/shared/db.ts';
import { notifications } from '../src/shared/schema.ts';
import { actorOf, boot, closeDb, expectCode, level, orgFixture, roleIdOf, setDefaultLevels, SYSTEM_HR } from './helpers.ts';

// Vai trò Ban giám đốc: quyết định của chủ dự án, thêm vào 5 vai trò của BR-CORE-19.
let c: Awaited<ReturnType<typeof boot>>;
let f: Awaited<ReturnType<typeof orgFixture>>;
let boardMember: { id: number };
let server: Server;
let base: string;

const MONDAY = '2026-11-02';
const core = () => c.modules.core.services;
const att = () => c.modules.att.services;
const lvo = () => c.modules.lvo.services;
const rec = () => c.modules.rec.services;

const staff = () => actorOf('staff@test.vn');
const hr = () => actorOf('hr@test.vn');
const manager = () => actorOf('manager@test.vn');
const board = () => actorOf('board@test.vn');

const period = { from: '2026-11-01', to: '2026-11-30' };
const leaveInput = (typeId: number, date: string) => ({ typeId, fromDate: date, toDate: date, firstSession: 'ALL' as const, lastSession: 'ALL' as const, reason: 'Việc gia đình riêng tư' });
const unpaidId = async () => (await lvo().leaves.types()).find((t) => t.code === 'KL')!.id;

async function titlesFor(email: string) {
  const user = (await findUserByEmail(email))!;
  return (await db().select().from(notifications).where(eq(notifications.userId, user.id))).map((n) => n.title);
}

async function call(path: string, cookie: string, options: { method?: string; body?: unknown } = {}) {
  return fetch(`${base}/api${path}`, {
    method: options.method ?? 'GET',
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
}

async function login(email: string) {
  const response = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'Test@123' }) });
  return response.headers.get('set-cookie')!.split(';')[0];
}

before(async () => {
  setClock('2026-10-05 09:00:00');
  c = await boot();
  f = await orgFixture(c);
  boardMember = await f.person('board@test.vn', 'BOARD', { nationalId: '012345678901' });
  const { hashPassword } = await import('../src/modules/core/services/auth.service.ts');
  const accounts = await import('../src/modules/core/models/account.repo.ts');
  for (const email of ['board@test.vn', 'hr@test.vn', 'manager@test.vn', 'staff@test.vn']) {
    await accounts.setPassword((await accounts.findUserByEmail(email))!.id, hashPassword('Test@123'), false);
  }
  await new Promise<void>((resolve) => {
    server = createApp(c).listen(0, () => resolve());
  });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  setClock(`${MONDAY} 09:00:00`);
});

after(async () => {
  setClock(null);
  server.close();
  await closeDb();
});

test('Là vai trò hệ thống, có sẵn khi cài đặt, chỉ Admin gán được', async () => {
  const roles = await core().accounts.listRoles();
  const role = roles.find((r) => r.code === 'BOARD')!;
  assert.deepEqual([role.name, role.isSystem], ['Ban giám đốc', true]);
  const person = await core().employees.create(SYSTEM_HR, { ...(await import('./helpers.ts')).employeeInput(f.department.id, f.position.id) });
  await expectCode('FORBIDDEN', async () => core().accounts.create(await hr(), { employeeId: person.id, roleIds: [role.id] }));
  const admin = await actorOf('admin@hrm.local');
  const { id } = await core().accounts.create(admin, { employeeId: person.id, roleIds: [role.id] });
  await core().accounts.setRoles(admin, id, [f.roleId('EMPLOYEE')]);
});

test('Xem được toàn công ty nhưng không sửa được gì, không vào được cấu hình', async () => {
  const cookie = await login('board@test.vn');
  const range = `from=${period.from}&to=${period.to}`;
  for (const path of ['/employees', `/att/timesheet?${range}`, `/att/timesheet/matrix?${range}`, `/att/punches?${range}`, '/contracts', '/lvo/leave', '/lvo/balances?year=2026', '/rec/requests', '/rec/candidates']) {
    assert.equal((await call(path, cookie)).status, 200, path);
  }
  const edit = { employeeId: f.staff.id, date: MONDAY, field: 'WORK', value: 1, reason: 'Thử' };
  assert.equal((await call('/att/timesheet/cell', cookie, { method: 'PUT', body: edit })).status, 403);
  assert.equal((await call('/lvo/balance/adjust', cookie, { method: 'POST', body: { employeeId: f.staff.id, year: 2026, delta: 1, reason: 'Thử' } })).status, 403);
  assert.equal((await call(`/employees/${f.staff.id}`, cookie, { method: 'PUT', body: {} })).status, 403);
  assert.equal((await call('/contracts/1', cookie, { method: 'DELETE' })).status, 403);
  assert.equal((await call('/att/periods/1/close', cookie, { method: 'POST' })).status, 403);
  // Chính sách phép ai cũng đọc được (LVO mục 2.2), nhưng không ai ngoài HR sửa được.
  for (const module of ['att', 'core', 'contract', 'rec']) assert.equal((await call(`/settings/${module}`, cookie)).status, 403, module);
  assert.equal((await call('/settings/lvo', cookie, { method: 'PUT', body: {} })).status, 403);
  assert.equal((await call('/roles/1/permissions', cookie)).status, 403);
});

test('Trang số liệu chỉ Ban giám đốc mở được', async () => {
  const path = `/home/board?from=${period.from}&to=${period.to}`;
  assert.equal((await call(path, await login('board@test.vn'))).status, 200);
  for (const email of ['hr@test.vn', 'manager@test.vn', 'staff@test.vn']) assert.equal((await call(path, await login(email))).status, 403, email);
});

test('Đọc đủ dữ liệu nhạy cảm: hồ sơ, lý do nghỉ, ghi chú hợp đồng, liên hệ và điểm AI ứng viên', async () => {
  const detail = await core().employees.detail(await board(), boardMember.id);
  assert.equal(detail.nationalId, '012345678901');
  assert.ok('birthDate' in (await core().employees.detail(await board(), f.staff.id)));

  const leave = await lvo().leaves.createDefault(await staff(), leaveInput(await unpaidId(), '2026-11-04'));
  assert.equal((await lvo().leaves.detail(await board(), leave.id)).request.reason, 'Việc gia đình riêng tư');
  await lvo().leaves.cancel(await staff(), leave.id);

  await core().contracts.create(await hr(), { employeeId: f.staff.id, number: 'HD-BGD', type: 'FIXED_TERM', signedDate: '2026-01-01', startDate: '2026-01-01', endDate: '2027-12-31', note: 'Ghi chú nội bộ' });
  assert.equal((await core().contracts.ofEmployee(await board(), f.staff.id))[0].note, 'Ghi chú nội bộ');

  const row = { email: 'a@b.vn', phone: '0901', source: 'LinkedIn', note: 'n', aiScore: 80, aiConfirmed: false };
  assert.deepEqual(rec().candidates.visible(await board(), row), { ...row, aiHidden: false });
});

test('Chuỗi duyệt: cấp Ban giám đốc là cả nhóm; thành viên duy nhất gửi đơn thì bỏ qua; chưa ai giữ vai trò thì HR duyệt', () => {
  const [HR, BOARD] = [2, 3];
  const facts = (board: number[]) => ({ employeeId: 1, managerId: 7, upperManagerId: null, headId: null, hrRoleId: HR, roles: new Map([[HR, [20]], [BOARD, board]]) });
  const keys = (levels: ReturnType<typeof resolveLevels>) => levels.map((l) => l.slots.map((s) => s.key));
  const steps = [level('ANY', { kind: 'MANAGER' }), level('ANY', { kind: 'ROLE', roleId: BOARD })];
  assert.deepEqual(keys(resolveLevels(steps, facts([9, 10]))), [['E:7'], ['R:3']]);
  assert.deepEqual(resolveLevels(steps, facts([1, 9]))[1].slots[0].employeeIds, [9]);
  assert.deepEqual(keys(resolveLevels(steps, facts([1]))), [['E:7']]);
  assert.deepEqual(keys(resolveLevels(steps, facts([]))), [['E:7'], ['R:2']]);
  assert.deepEqual(keys(resolveLevels([level('ANY', { kind: 'ROLE', roleId: HR }), level('ANY', { kind: 'ROLE', roleId: BOARD })], facts([9]))), [['R:2'], ['R:3']]);
  assert.deepEqual(keys(resolveLevels([level('ANY', { kind: 'ROLE', roleId: BOARD })], facts([1]))), [['R:2']]);
  // Người gửi là HR duy nhất nên không còn ai để duyệt: chuyển Ban giám đốc.
  const soleHr = { ...facts([9]), employeeId: 20, boardRoleId: BOARD };
  assert.deepEqual(keys(resolveLevels([level('ANY', { kind: 'ROLE', roleId: HR })], soleHr)), [['R:3']]);
});

test('Cấp duyệt Ban giám đốc: Quản lý duyệt trước, thành viên Ban giám đốc duyệt sau; HR không duyệt thay được cấp này', async () => {
  await setDefaultLevels('leave', [level('ANY', { kind: 'MANAGER' }), level('ANY', { kind: 'ROLE', roleId: await roleIdOf('BOARD') })]);
  const leave = await lvo().leaves.createDefault(await staff(), leaveInput(await unpaidId(), '2026-11-05'));
  await expectCode('FORBIDDEN', async () => lvo().leaves.approve(await board(), leave.id));
  await lvo().leaves.approve(await manager(), leave.id);
  assert.ok((await titlesFor('board@test.vn')).some((t) => t.includes('chờ bạn duyệt (cấp 2/2)')));
  assert.ok((await c.modules.home.services.home.inbox(await board())).some((i) => i.code === leave.code));
  await expectCode('FORBIDDEN', async () => lvo().leaves.approve(await hr(), leave.id));
  const trail = await lvo().leaves.trail(await board(), leave.id);
  assert.equal(trail.steps[1].approverName, 'Bất kỳ ai có vai trò Ban giám đốc');
  assert.equal((await lvo().leaves.approve(await board(), leave.id))?.status, 'APPROVED');
});

test('Thành viên duy nhất của Ban giám đốc gửi đơn: bỏ qua cấp của mình, không ai bị kẹt', async () => {
  const leave = await lvo().leaves.createDefault(await board(), leaveInput(await unpaidId(), '2026-11-06'));
  assert.deepEqual((await lvo().leaves.preview(await board(), leaveInput(await unpaidId(), '2026-11-09'))).approvers, ['HR']);
  assert.equal((await lvo().leaves.approve(await hr(), leave.id))?.status, 'APPROVED');
});

test('Duyệt đơn của người mình quản lý trực tiếp như một Manager', async () => {
  await setDefaultLevels('leave', [level('ANY', { kind: 'MANAGER' })]);
  const report = await f.person('report@test.vn', 'EMPLOYEE', { managerId: boardMember.id });
  const leave = await lvo().leaves.createDefault(await actorOf('report@test.vn'), leaveInput(await unpaidId(), '2026-11-10'));
  assert.equal(leave.employeeId, report.id);
  assert.equal((await lvo().leaves.approve(await board(), leave.id))?.status, 'APPROVED');
});

test('Yêu cầu tuyển dụng: sau khi người tạo xác nhận, HR và Ban giám đốc cùng được báo, ai duyệt trước cũng được', async () => {
  const input = { departmentId: f.department.id, positionId: f.position.id, quantity: 2, reason: 'NEW' as const, replacedEmployeeId: null, neededBy: '2027-01-15', summary: 'Tuyển thêm lập trình viên', description: 'Viết API', requirements: 'Biết Node.js', benefits: 'Thưởng quý' };
  const criteria = [{ name: 'Node.js', groupName: 'Kỹ năng chuyên môn', level: 'Từ 2 năm', weight: 100, kind: 'REQUIRED' as const, interviewOnly: false }];
  const confirmed = async () => {
    const row = await rec().hiring.createRequest(await manager(), input);
    assert.deepEqual([row.status, row.subStatus], ['PENDING', 'DRAFTING']);
    await rec().hiring.saveRequestCriteria(await hr(), row.id, criteria);
    await rec().hiring.submitRequest(await hr(), row.id);
    return rec().hiring.confirmRequest(await manager(), row.id);
  };
  const first = (await confirmed())!;
  assert.deepEqual([first.status, first.subStatus], ['PENDING', null]);
  assert.ok((await titlesFor('board@test.vn')).includes(`Yêu cầu tuyển dụng ${first.code} chờ bạn duyệt`));
  assert.ok((await titlesFor('hr@test.vn')).includes(`Yêu cầu tuyển dụng ${first.code} chờ bạn duyệt`));
  assert.ok((await c.modules.home.services.home.inbox(await board())).some((i) => i.type === 'hiring-request'));
  assert.equal((await rec().hiring.approveRequest(await board(), first.id))?.status, 'APPROVED');
  const second = (await confirmed())!;
  assert.equal((await rec().hiring.approveRequest(await hr(), second.id))?.status, 'APPROVED');
});

test('Tổng quan điều hành: chỉ số khớp bảng công, số nhân sự và hợp đồng; so với kỳ trước; phòng ban cộng lại bằng toàn công ty', async () => {
  const newcomer = await f.person('newcomer@test.vn', 'EMPLOYEE', { joinDate: '2026-11-01', employeeType: 'PROBATION' });
  await core().contracts.create(await hr(), { employeeId: f.manager.id, number: 'HD-SAP-HET', type: 'FIXED_TERM', signedDate: '2026-01-01', startDate: '2026-01-01', endDate: '2026-11-20', note: null });
  await core().contracts.create(await hr(), { employeeId: newcomer.id, number: 'HD-90-NGAY', type: 'PROBATION', signedDate: '2026-11-01', startDate: '2026-11-01', endDate: '2026-12-20', note: null });
  const pending = await lvo().leaves.createDefault(await staff(), leaveInput(await unpaidId(), '2026-11-11'));

  // Kỳ 11/2026 đã kết thúc: số liệu tính cả kỳ và so với cả kỳ 10/2026.
  setClock('2026-12-01 09:00:00');
  const data = await c.modules.home.services.home.board(await board(), period.from, period.to);
  setClock(`${MONDAY} 09:00:00`);
  const sheet = await att().timesheet.list(await hr(), period);
  const sum = (pick: (r: (typeof sheet)[number]) => number) => sheet.reduce((total, r) => total + pick(r), 0);

  assert.equal(data.running, false);
  assert.deepEqual(data.previous, { from: '2026-10-01', to: '2026-10-31' });
  assert.equal(data.company.workRate, sum((r) => r.standard) ? Math.round((sum((r) => r.actual) / sum((r) => r.standard)) * 10000) / 100 : null);
  assert.equal(data.company.otPerPerson, Math.round((sum((r) => r.ot.WORKDAY + r.ot.WEEKEND + r.ot.HOLIDAY) / sheet.length) * 100) / 100);
  const heads = await core().workforceReport.headcount(period.from, period.to);
  assert.equal(data.company.headcount, heads.total.end);
  assert.equal(heads.total.joined, 1);
  assert.equal(data.company.before.headcount, (await core().workforceReport.headcount('2026-10-01', '2026-10-31')).total.end);
  // Hợp đồng hết hạn trong 90 ngày: tính cả hợp đồng còn 19 ngày; hợp đồng đã hết hạn chưa ký tiếp tách riêng.
  assert.equal(data.company.contractsExpiring, 1);
  assert.equal(data.expiredContracts, 1);
  assert.ok(data.pending >= 1);
  for (const key of ['headcount', 'openJobs', 'contractsExpiring', 'overdue'] as const) {
    assert.equal(data.departments.reduce((total, d) => total + d[key], 0), data.company[key], key);
  }
  await lvo().leaves.cancel(await staff(), pending.id);
});

test('Kỳ đang chạy: công tính đến hết hôm qua và so với cùng số ngày đầu kỳ trước', async () => {
  setClock('2026-11-11 09:00:00');
  const data = await c.modules.home.services.home.board(await board(), period.from, period.to);
  setClock(`${MONDAY} 09:00:00`);
  assert.equal(data.running, true);
  assert.equal(data.through, '2026-11-10');
  assert.deepEqual(data.previous, { from: '2026-10-01', to: '2026-10-10' });
});

test('Đơn chờ quá 2 ngày làm việc được đếm là quá hạn, ở đúng phòng ban của người gửi', async () => {
  const request = await lvo().leaves.createDefault(await staff(), leaveInput(await unpaidId(), '2026-11-12'));
  setClock('2026-11-06 09:00:00');
  const data = await c.modules.home.services.home.board(await board(), period.from, period.to);
  setClock(`${MONDAY} 09:00:00`);
  assert.equal(data.company.overdue, 1);
  assert.equal(data.departments.find((d) => d.name === f.department.name)?.overdue, 1);
  await lvo().leaves.cancel(await staff(), request.id);
});
