import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { eq } from 'drizzle-orm';
import { contractsOverlap, contractStatus } from '../src/modules/core/models/policy.ts';
import { findUserByEmail } from '../src/modules/core/index.ts';
import type { ContractInput } from '../src/modules/core/services/contract.service.ts';
import { setClock } from '../src/shared/clock.ts';
import { db } from '../src/shared/db.ts';
import { notifications } from '../src/shared/schema.ts';
import { saveSetting } from '../src/shared/settings.ts';
import { actorOf, boot, closeDb, expectCode, orgFixture } from './helpers.ts';

// Quản lý hợp đồng: yêu cầu của chủ dự án, thay CORE mục 1.3. Ngày hết hạn không cấu hình nhắc thì mặc định 30 ngày.
let c: Awaited<ReturnType<typeof boot>>;
let f: Awaited<ReturnType<typeof orgFixture>>;
const contracts = () => c.modules.core.services.contracts;

const NOW = '2026-11-02';
const staff = () => actorOf('staff@test.vn');
const hr = () => actorOf('hr@test.vn');
const manager = () => actorOf('manager@test.vn');

let serial = 0;
const fixed = (employeeId: number, startDate: string, endDate: string | null, overrides: Partial<ContractInput> = {}): ContractInput => ({
  employeeId,
  number: `HD-${(serial += 1)}`,
  type: endDate ? 'FIXED_TERM' : 'INDEFINITE',
  signedDate: startDate,
  startDate,
  endDate,
  note: null,
  ...overrides,
});

async function titlesFor(email: string) {
  const user = (await findUserByEmail(email))!;
  return (await db().select().from(notifications).where(eq(notifications.userId, user.id))).map((n) => n.title);
}

const contractNotices = async (email = 'hr@test.vn') => (await titlesFor(email)).filter((t) => t.includes('hợp đồng'));
const employeeOf = async (id: number) => (await c.modules.core.api.employee(id))!;

before(async () => {
  setClock(`${NOW} 09:00:00`);
  c = await boot();
  f = await orgFixture(c);
});
after(async () => {
  setClock(null);
  await closeDb();
});

test('Trạng thái hợp đồng tính từ ngày tháng; đã có hợp đồng nối tiếp thì không còn cần xử lý', () => {
  const contract = (startDate: string, endDate: string | null, terminatedDate: string | null = null) => ({ startDate, endDate, terminatedDate });
  const status = (x: ReturnType<typeof contract>, settled = false) => contractStatus(x, NOW, 30, settled);
  assert.equal(status(contract('2026-12-01', '2027-12-01')), 'UPCOMING');
  assert.equal(status(contract('2026-01-01', null)), 'ACTIVE');
  assert.equal(status(contract('2026-01-01', '2026-12-03')), 'ACTIVE');
  assert.equal(status(contract('2026-01-01', '2026-12-02')), 'EXPIRING');
  assert.equal(status(contract('2026-01-01', NOW)), 'EXPIRING');
  assert.equal(status(contract('2026-01-01', '2026-11-01')), 'EXPIRED');
  assert.equal(status(contract('2026-01-01', '2026-11-01'), true), 'ENDED');
  assert.equal(status(contract('2026-01-01', '2026-11-20'), true), 'ACTIVE');
  assert.equal(status(contract('2026-01-01', '2026-12-01', '2026-10-01')), 'TERMINATED');
  assert.equal(status(contract('2026-01-01', '2026-11-20', '2026-11-10')), 'ACTIVE');
});

test('Trùng thời gian: chấm dứt sớm giải phóng phần còn lại; không thời hạn thì mở đến vô cùng', () => {
  const contract = (startDate: string, endDate: string | null, terminatedDate: string | null = null) => ({ startDate, endDate, terminatedDate });
  assert.equal(contractsOverlap(contract('2026-01-01', '2026-06-30'), contract('2026-07-01', '2026-12-31')), false);
  assert.equal(contractsOverlap(contract('2026-01-01', '2026-06-30'), contract('2026-06-30', '2026-12-31')), true);
  assert.equal(contractsOverlap(contract('2026-01-01', null), contract('2030-01-01', '2030-12-31')), true);
  assert.equal(contractsOverlap(contract('2026-01-01', '2026-12-31', '2026-03-31'), contract('2026-04-01', '2026-12-31')), false);
});

test('Nhập liệu: bắt buộc ngày hết hạn theo loại, đúng thứ tự ngày, không trước ngày vào làm, không trùng số', async () => {
  const id = f.staff.id;
  const actor = await hr();
  await assert.rejects(async () => contracts().create(actor, fixed(id, '2026-01-01', null, { type: 'FIXED_TERM' })), /Vui lòng nhập ngày hết hạn/);
  await assert.rejects(async () => contracts().create(actor, fixed(id, '2026-01-01', '2026-12-31', { type: 'INDEFINITE' })), /không có ngày hết hạn/);
  await assert.rejects(async () => contracts().create(actor, fixed(id, '2026-06-01', '2026-01-01')), /Ngày hết hạn phải từ ngày hiệu lực/);
  await assert.rejects(async () => contracts().create(actor, fixed(id, '2023-01-01', '2023-12-31')), /Ngày hiệu lực phải từ ngày vào làm/);
  await expectCode('NOT_FOUND', async () => contracts().create(actor, fixed(999_999, '2026-01-01', '2026-12-31')));
  await contracts().create(actor, fixed(id, '2024-02-01', '2024-12-31', { number: 'TRUNG-SO' }));
  await assert.rejects(async () => contracts().create(actor, fixed(f.manager.id, '2025-01-01', '2025-12-31', { number: 'TRUNG-SO' })), /Số hợp đồng TRUNG-SO đã tồn tại/);
});

test('Ký tiếp: không trùng thời gian với hợp đồng cũ; chấm dứt sớm thì ký nối tiếp được', async () => {
  const id = f.manager.id;
  const actor = await hr();
  const first = await contracts().create(actor, fixed(id, '2025-01-01', '2026-12-31', { number: 'HD-CU' }));
  await assert.rejects(async () => contracts().create(actor, fixed(id, '2026-06-01', '2027-05-31')), /Trùng thời gian với hợp đồng HD-CU \(01\/01\/2025 đến 31\/12\/2026\)/);
  await contracts().terminate(actor, first.id, { date: '2026-05-31', reason: 'Đổi vị trí' });
  await assert.rejects(async () => contracts().terminate(actor, first.id, { date: '2026-05-31', reason: 'Lặp' }), /đã chấm dứt/);
  const next = await contracts().create(actor, fixed(id, '2026-06-01', '2027-05-31'));
  await assert.rejects(async () => contracts().terminate(actor, next.id, { date: '2030-01-01', reason: 'Ngoài hạn' }), /trong thời hạn hợp đồng/);
  const rows = await contracts().ofEmployee(actor, id);
  assert.deepEqual(rows.map((r) => r.status), ['TERMINATED', 'ACTIVE']);
});

test('Hồ sơ: hợp đồng thử việc giữ nguyên; hợp đồng khác có hiệu lực thì thành Chính thức, ghi lịch sử', async () => {
  const actor = await hr();
  const person = await f.person('probation@test.vn', 'EMPLOYEE', { employeeType: 'PROBATION', joinDate: '2026-09-01' });
  await contracts().create(actor, fixed(person.id, '2026-09-01', '2026-10-31', { type: 'PROBATION' }));
  assert.equal((await employeeOf(person.id)).employeeType, 'PROBATION');
  await contracts().create(actor, fixed(person.id, '2026-11-01', '2027-10-31'));
  const promoted = await c.modules.core.services.employees.detail(actor, person.id);
  assert.deepEqual([promoted.employeeType, promoted.officialDate], ['OFFICIAL', '2026-11-01']);
  const history = await c.modules.core.services.employees.history(actor, person.id);
  assert.ok(history.some((h) => h.field === 'Loại nhân viên' && h.newValue === 'Chính thức' && h.effectiveDate === '2026-11-01'));
});

test('Hồ sơ: hợp đồng chưa tới ngày hiệu lực thì chờ, tới ngày job hằng ngày mới đổi', async () => {
  const actor = await hr();
  const person = await f.person('future@test.vn', 'EMPLOYEE', { employeeType: 'PROBATION', joinDate: '2026-10-01' });
  await contracts().create(actor, fixed(person.id, '2026-12-01', '2027-11-30'));
  assert.equal((await employeeOf(person.id)).employeeType, 'PROBATION');
  setClock('2026-12-01 00:10:00');
  await contracts().runDailyJobs();
  assert.equal((await employeeOf(person.id)).employeeType, 'OFFICIAL');
  setClock(`${NOW} 09:00:00`);
});

test('Phân quyền: nhân viên chỉ xem của mình và không thấy ghi chú nội bộ; Manager không xem hợp đồng của nhân viên dưới quyền', async () => {
  const actor = await hr();
  const own = await contracts().create(actor, fixed(f.staff.id, '2025-01-01', '2025-12-31', { note: 'Không gia hạn nếu đánh giá thấp' }));
  const seen = (await contracts().ofEmployee(await staff(), f.staff.id)).find((r) => r.id === own.id)!;
  assert.equal(seen.note, null);
  assert.equal((await contracts().ofEmployee(actor, f.staff.id)).find((r) => r.id === own.id)!.note, 'Không gia hạn nếu đánh giá thấp');
  await expectCode('FORBIDDEN', async () => contracts().ofEmployee(await manager(), f.staff.id));
  await expectCode('FORBIDDEN', async () => contracts().ofEmployee(await staff(), f.manager.id));
  assert.ok((await contracts().list(await staff())).every((r) => r.employeeId === f.staff.id));
});

test('Nhắc hạn: đúng 30 ngày trước, chỉ HR nhận, chỉ một lần, gộp nhiều hợp đồng vào một thông báo', async () => {
  const actor = await hr();
  const a = await f.person('hanA@test.vn', 'EMPLOYEE');
  const b = await f.person('hanB@test.vn', 'EMPLOYEE');
  const end = '2027-03-31';
  await contracts().create(actor, fixed(a.id, '2026-01-01', end));
  await contracts().create(actor, fixed(b.id, '2026-02-01', end));
  await contracts().create(actor, fixed(f.hr.id, '2026-01-01', null));

  const count = async () => (await contractNotices()).filter((t) => t === '2 hợp đồng sắp hết hạn').length;
  setClock('2027-02-28 00:10:00');
  await contracts().runDailyJobs();
  assert.equal(await count(), 0);
  setClock('2027-03-01 00:10:00');
  await contracts().runDailyJobs();
  assert.equal(await count(), 1);
  setClock('2027-03-02 00:10:00');
  await contracts().runDailyJobs();
  assert.equal(await count(), 1);
  assert.deepEqual(await contractNotices('hanA@test.vn'), []);
  assert.deepEqual(await contractNotices('manager@test.vn'), []);
});

test('Nhắc hạn: đổi số ngày trong cấu hình, ký tiếp, chấm dứt hoặc nghỉ việc thì đúng như mong đợi', async () => {
  const actor = await hr();
  setClock('2027-04-01 09:00:00');
  await saveSetting('contract.notice_days', 60);
  const renewed = await f.person('renew@test.vn', 'EMPLOYEE');
  const ended = await f.person('ended@test.vn', 'EMPLOYEE');
  const left = await f.person('left@test.vn', 'EMPLOYEE');
  const noticed = await f.person('notice@test.vn', 'EMPLOYEE');
  const end = '2027-05-20';
  await contracts().create(actor, fixed(renewed.id, '2026-01-01', end));
  await contracts().create(actor, fixed(renewed.id, '2027-05-21', '2028-05-20'));
  const stopped = await contracts().create(actor, fixed(ended.id, '2026-01-01', end));
  await contracts().terminate(actor, stopped.id, { date: '2027-04-15', reason: 'Thỏa thuận' });
  await contracts().create(actor, fixed(left.id, '2026-01-01', end));
  await c.modules.core.services.employees.changeStatus(actor, left.id, { action: 'RESIGN', date: '2027-04-01', reason: 'Xin nghỉ', headReplacementId: null, managerReplacementId: null });
  await contracts().create(actor, fixed(noticed.id, '2026-01-01', end));
  await contracts().runDailyJobs();
  const hrUser = (await findUserByEmail('hr@test.vn'))!;
  const bodies = (await db().select().from(notifications).where(eq(notifications.userId, hrUser.id))).filter((n) => n.title.includes('sắp hết hạn')).map((n) => n.body ?? '');
  const latest = bodies.at(-1)!;
  assert.ok(latest.includes(noticed.fullName));
  for (const person of [renewed, ended, left]) assert.ok(!latest.includes(person.fullName), person.fullName);
  await saveSetting('contract.notice_days', 30);
});

test('Hết hạn chưa ký mới: báo HR một lần, nhân viên vẫn làm việc bình thường; đổi ngày hết hạn thì nhắc lại', async () => {
  const actor = await hr();
  setClock('2027-06-01 09:00:00');
  const person = await f.person('expired@test.vn', 'EMPLOYEE');
  const row = await contracts().create(actor, fixed(person.id, '2026-01-01', '2027-06-02'));
  const count = async () => (await contractNotices()).filter((t) => t.includes('đã hết hạn, chưa ký mới')).length;
  const before = await count();
  setClock('2027-06-03 00:10:00');
  await contracts().runDailyJobs();
  await contracts().runDailyJobs();
  assert.equal(await count(), before + 1);
  assert.equal((await employeeOf(person.id)).status, 'ACTIVE');

  await contracts().update(actor, row.id, { ...fixed(person.id, '2026-01-01', '2027-06-10'), number: row.number });
  const notices = (await contractNotices()).length;
  await contracts().runDailyJobs();
  assert.equal((await contractNotices()).length, notices + 1);
});

test('Xóa hợp đồng nhập nhầm thì ký lại được đúng khoảng đó', async () => {
  const actor = await hr();
  const person = await f.person('wrong@test.vn', 'EMPLOYEE');
  const row = await contracts().create(actor, fixed(person.id, '2026-01-01', '2026-12-31'));
  await contracts().remove(actor, row.id);
  await contracts().create(actor, fixed(person.id, '2026-01-01', '2026-12-31', { number: row.number }));
  assert.equal((await contracts().ofEmployee(actor, person.id)).length, 1);
});
