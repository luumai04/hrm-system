import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { approvalProgress, profileGaps, resolveChain, seniority } from '../src/modules/core/models/policy.ts';
import { setClock } from '../src/shared/clock.ts';
import { boot, closeDb, employeeInput, expectCode, actorOf, orgFixture, SYSTEM_HR } from './helpers.ts';

let c: Awaited<ReturnType<typeof boot>>;
let f: Awaited<ReturnType<typeof orgFixture>>;

before(async () => {
  setClock('2026-10-30 09:00:00');
  c = await boot();
  f = await orgFixture(c);
});
after(async () => {
  setClock(null);
  await closeDb();
});

const core = () => c.modules.core.services;

test('BR-CORE-01: trùng tên phòng ban trong cùng phòng cha bị chặn, không phân biệt hoa thường', async () => {
  await expectCode('MSG-CORE-01', () => core().org.createDepartment(SYSTEM_HR, { code: 'KT2', name: 'KỸ THUẬT', parentId: null, headEmployeeId: null, description: null }));
});

test('BR-CORE-03: không chọn phòng con làm cha, độ sâu tối đa theo cấu hình', async () => {
  const child = (await core().org.createDepartment(SYSTEM_HR, { code: 'BE', name: 'Backend', parentId: f.department.id, headEmployeeId: null, description: null }))!;
  await expectCode('VALIDATION', () => core().org.updateDepartment(SYSTEM_HR, f.department.id, { name: 'Kỹ thuật', parentId: child.id, headEmployeeId: null, description: null }));
  const grand = (await core().org.createDepartment(SYSTEM_HR, { code: 'API', name: 'API', parentId: child.id, headEmployeeId: null, description: null }))!;
  await expectCode('VALIDATION', () => core().org.createDepartment(SYSTEM_HR, { code: 'SUB', name: 'Quá sâu', parentId: grand.id, headEmployeeId: null, description: null }));
});

test('BR-CORE-04: phòng ban còn nhân viên không ngừng hoạt động được', async () => {
  await expectCode('MSG-CORE-02', () => core().org.setDepartmentStatus(SYSTEM_HR, f.department.id, 'INACTIVE'));
});

test('BR-CORE-07, 08: mã NV tự tăng, email trùng bị chặn', async () => {
  assert.equal(f.hr.code, 'NV00001');
  assert.equal(f.staff.code, 'NV00003');
  await expectCode('MSG-CORE-03', () => core().employees.create(SYSTEM_HR, employeeInput(f.department.id, f.position.id, { workEmail: 'staff@test.vn' })));
});

test('F04.3: thiếu 15 tuổi bị chặn', async () => {
  await expectCode('VALIDATION', () => core().employees.create(SYSTEM_HR, employeeInput(f.department.id, f.position.id, { birthDate: '2012-01-01' })));
});

test('BR-CORE-10: quản lý không tạo vòng lặp', async () => {
  await expectCode('MSG-CORE-04', () =>
    core().employees.createTransfer(SYSTEM_HR, f.manager.id, {
      departmentId: null,
      positionId: null,
      managerId: f.staff.id,
      changeManager: true,
      effectiveDate: '2026-10-30',
      reason: 'Thử vòng lặp',
    }),
  );
});

test('F05.1: điều chuyển tương lai chờ hiệu lực rồi System áp dụng đúng ngày', async () => {
  const other = (await core().org.createDepartment(SYSTEM_HR, { code: 'KD', name: 'Kinh doanh', parentId: null, headEmployeeId: null, description: null }))!;
  const transfer = (await core().employees.createTransfer(SYSTEM_HR, f.staff.id, {
    departmentId: other.id,
    positionId: null,
    managerId: null,
    changeManager: false,
    effectiveDate: '2026-11-01',
    reason: 'Điều chuyển',
  }))!;
  assert.equal(transfer.status, 'PENDING');
  setClock('2026-11-01 00:00:00');
  await core().employees.runDailyJobs();
  setClock('2026-10-30 09:00:00');
  const detail = await core().employees.detail(await actorOf('hr@test.vn'), f.staff.id);
  assert.equal(detail.departmentId, other.id);
  const history = await core().employees.history(await actorOf('hr@test.vn'), f.staff.id);
  assert.ok(history.some((h) => h.field === 'Phòng ban' && h.newValue === 'Kinh doanh'));
});

test('BR-CORE-12: cho nghỉ việc người đang quản lý phải chọn người thay thế, xong khóa tài khoản', async () => {
  await expectCode('MSG-CORE-05', () =>
    core().employees.changeStatus(SYSTEM_HR, f.manager.id, { action: 'RESIGN', date: '2026-10-01', reason: 'Nghỉ', headReplacementId: null, managerReplacementId: null }),
  );
  const leaver = await f.person('leaver@test.vn', 'EMPLOYEE');
  await core().employees.changeStatus(SYSTEM_HR, leaver.id, { action: 'RESIGN', date: '2026-10-01', reason: 'Nghỉ', headReplacementId: null, managerReplacementId: null });
  await expectCode('INVALID_STATE', () => core().employees.changeStatus(SYSTEM_HR, leaver.id, { action: 'SUSPEND', from: '2026-11-01', to: '2026-11-02', reason: 'x' }));
  await expectCode('MSG-CORE-06', () => core().auth.login('leaver@test.vn', 'bất kỳ', null));
});

test('BR-CORE-17: sai mật khẩu đủ số lần thì khóa tạm, hết hạn tự mở', async () => {
  const email = 'lockme@test.vn';
  await f.person(email, 'EMPLOYEE');
  for (let i = 0; i < 4; i += 1) await expectCode('MSG-CORE-06', () => core().auth.login(email, 'sai', null));
  await expectCode('MSG-CORE-07', () => core().auth.login(email, 'sai', null));
  await expectCode('MSG-CORE-07', () => core().auth.login(email, 'sai', null));
  setClock('2026-10-30 09:31:00');
  await expectCode('MSG-CORE-06', () => core().auth.login(email, 'sai', null));
  setClock('2026-10-30 09:00:00');
});

test('Phạm vi dữ liệu: Employee chỉ thấy mình, Manager thấy Team, Admin chỉ thấy thông tin cơ bản', async () => {
  const staff = await actorOf('staff@test.vn');
  const manager = await actorOf('manager@test.vn');
  const hr = await actorOf('hr@test.vn');
  assert.equal((await core().employees.list(staff, { limit: 50, offset: 0 })).total, 1);
  await expectCode('FORBIDDEN', () => core().employees.detail(staff, f.manager.id));
  const team = await core().employees.list(manager, { limit: 50, offset: 0 });
  assert.deepEqual(team.rows.map((r) => r.id).sort(), [f.manager.id, f.staff.id].sort());
  assert.ok('birthDate' in (await core().employees.detail(hr, f.staff.id)));
  const admin = await actorOf('admin@hrm.local');
  const basic = await core().employees.detail(admin, f.staff.id);
  assert.equal('birthDate' in basic, false);
  assert.equal('phone' in basic, false);
  assert.equal('emergencyPhone' in basic, false);
  assert.equal('permanentAddress' in basic, false);
  assert.equal(basic.seniority, null);
  assert.equal(basic.profileGaps, null);
});

test('Hồ sơ bổ sung: ngày chính thức không trước ngày vào làm; thâm niên và trường còn thiếu', async () => {
  await expectCode('VALIDATION', () => core().employees.create(SYSTEM_HR, employeeInput(f.department.id, f.position.id, { joinDate: '2024-01-02', officialDate: '2023-12-31' })));
  const row = await core().employees.create(
    SYSTEM_HR,
    employeeInput(f.department.id, f.position.id, { joinDate: '2024-01-02', officialDate: '2024-03-02', nationalId: '012345678901', emergencyName: 'Nguyễn Văn Bố', emergencyPhone: '0911111111', educationLevel: 'BACHELOR' }),
  );
  const detail = await core().employees.detail(await actorOf('hr@test.vn'), row.id);
  assert.equal(detail.officialDate, '2024-03-02');
  assert.deepEqual(detail.seniority, { years: 2, months: 9 });
  assert.ok(detail.profileGaps?.includes('Nơi cấp CCCD'));
  assert.equal(detail.profileGaps?.includes('Số CCCD'), false);
});

test('Quy trình duyệt: thiếu quản lý thì HR, bỏ cấp rơi vào người gửi, gộp cấp trùng người', () => {
  const who = { employeeId: 5, managerId: 7, headId: 9 };
  assert.deepEqual(resolveChain([{ kind: 'MANAGER' }, { kind: 'HR' }], who), [{ kind: 'MANAGER', employeeId: 7 }, { kind: 'HR', employeeId: null }]);
  assert.deepEqual(resolveChain([{ kind: 'MANAGER' }, { kind: 'HR' }], { ...who, managerId: null }), [{ kind: 'HR', employeeId: null }]);
  assert.deepEqual(resolveChain([{ kind: 'HEAD' }, { kind: 'EMPLOYEE', employeeId: 3 }], { ...who, headId: 5 }), [{ kind: 'EMPLOYEE', employeeId: 3 }]);
  assert.deepEqual(resolveChain([{ kind: 'MANAGER' }, { kind: 'EMPLOYEE', employeeId: 7 }], who), [{ kind: 'MANAGER', employeeId: 7 }]);
  assert.deepEqual(resolveChain([{ kind: 'EMPLOYEE', employeeId: 5 }], who), [{ kind: 'HR', employeeId: null }]);
  assert.deepEqual(approvalProgress(2, [{ action: 'APPROVE' }, { action: 'REQUEST_INFO' }]), { level: 1, isLast: true, needsInfo: true });
  assert.deepEqual(approvalProgress(2, [{ action: 'REQUEST_INFO' }, { action: 'SUPPLEMENT' }]), { level: 0, isLast: false, needsInfo: false });
});

test('Thâm niên chưa tròn tháng thì không tính; hồ sơ đủ trường thì không còn mục thiếu', () => {
  assert.deepEqual(seniority('2024-01-15', '2024-02-14'), { years: 0, months: 0 });
  assert.deepEqual(seniority('2020-05-10', '2026-10-30'), { years: 6, months: 5 });
  assert.deepEqual(profileGaps({ nationalId: '1', nationalIdDate: '2020-01-01', nationalIdPlace: 'Hà Nội', address: 'x', permanentAddress: 'y', emergencyName: 'z', emergencyPhone: '0911111111', educationLevel: 'BACHELOR', avatarFileId: 3 }), []);
});

test('BR-CORE-19, 20, 22: vai trò hệ thống, Admin cuối cùng, quyền Xem tự có', async () => {
  const admin = await actorOf('admin@hrm.local');
  const { accounts } = core();
  const hrRole = (await accounts.listRoles()).find((r) => r.code === 'HR')!;
  await expectCode('VALIDATION', () => accounts.deleteRole(admin, hrRole.id));
  await expectCode('VALIDATION', () => accounts.setRoles(admin, admin.id!, [hrRole.id]));

  const role = (await accounts.createRole(admin, { name: 'Kế toán', description: null, copyFromId: null }))!;
  const saved = await accounts.setPermissions(admin, role.id, [
    { key: 'att.timesheet', view: false, create: false, update: true, delete: false, approve: false, scope: 'ALL' },
  ]);
  assert.equal(saved.find((p) => p.key === 'att.timesheet')?.view, true);
  await accounts.deleteRole(admin, role.id);
});

test('BR-CORE-16: mật khẩu tạm phải đổi; mật khẩu yếu và trùng cũ bị chặn', async () => {
  const email = 'pwd@test.vn';
  const person = await f.person(email, 'EMPLOYEE');
  const hr = await actorOf('hr@test.vn');
  const user = (await core().accounts.list({ q: email, limit: 5, offset: 0 })).rows[0];
  assert.equal(user.employeeId, person.id);
  const link = (await core().accounts.resetPassword(hr, user.id)).resetLink!;
  const token = new URL(link, 'http://x').searchParams.get('token')!;
  await expectCode('VALIDATION', () => core().auth.resetPassword(token, 'yeu'));
  await core().auth.resetPassword(token, 'Moi12345');
  await expectCode('VALIDATION', () => core().auth.resetPassword(token, 'Khac12345'));
  const { actor } = await core().auth.login(email, 'Moi12345', null);
  assert.equal(actor.mustChangePassword, false);
  await expectCode('VALIDATION', () => core().auth.changePassword(actor, undefined, 'Moi12345', 'Moi12345'));
});
