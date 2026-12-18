import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { eq } from 'drizzle-orm';
import { findUserByEmail } from '../src/modules/core/index.ts';
import * as leaveRepo from '../src/modules/lvo/models/leave.repo.ts';
import * as onsiteRepo from '../src/modules/lvo/models/onsite.repo.ts';
import * as scheduleRepo from '../src/modules/att/models/schedule.repo.ts';
import * as requestRepo from '../src/modules/att/models/request.repo.ts';
import { setClock } from '../src/shared/clock.ts';
import { db } from '../src/shared/db.ts';
import { notifications } from '../src/shared/schema.ts';
import { actorOf, boot, closeDb, employeeInput, expectCode, orgFixture, sendResignation, SYSTEM_HR } from './helpers.ts';

// Vòng đời nhân viên (chủ dự án chốt 19/11/2026): hậu quả khi nghỉ việc, hồ sơ cần hoàn tất, đơn xin nghỉ việc.
let c: Awaited<ReturnType<typeof boot>>;
let f: Awaited<ReturnType<typeof orgFixture>>;
const core = () => c.modules.core.services;
const lvo = () => c.modules.lvo.services;
const att = () => c.modules.att.services;

const MONDAY = '2026-11-02';
const hr = () => actorOf('hr@test.vn');
const manager = () => actorOf('manager@test.vn');

before(async () => {
  setClock(`${MONDAY} 09:00:00`);
  c = await boot();
  f = await orgFixture(c);
  await lvo().balance.runDailyJobs();
});
after(async () => {
  setClock(null);
  await closeDb();
});

const leaveInput = async (date: string) => ({
  typeId: (await lvo().leaves.types()).find((t) => t.code === 'P')!.id,
  fromDate: date,
  toDate: date,
  firstSession: 'ALL' as const,
  lastSession: 'ALL' as const,
  reason: 'Việc riêng',
});

const resign = (employeeId: number, date: string) =>
  core().employees.changeStatus(SYSTEM_HR, employeeId, { action: 'RESIGN', date, reason: 'Chuyển việc', headReplacementId: null, managerReplacementId: null });

test('Nghỉ việc có hiệu lực: hủy đơn đang chờ và đơn đã duyệt sau ngày nghỉ, chấm dứt hợp đồng; đơn trước ngày nghỉ giữ nguyên', async () => {
  const leaver = await f.person('leaver@test.vn', 'EMPLOYEE', { managerId: f.manager.id, joinDate: '2025-01-02' });
  const actor = await actorOf('leaver@test.vn');
  const balance = async () => lvo().balance.myBalance(await hr(), leaver.id, 2026);
  await lvo().balance.adjust(await hr(), { employeeId: leaver.id, year: 2026, delta: 5, reason: 'Số dư đầu kỳ' });

  // Nghỉ phép: một đơn chờ duyệt, một đã duyệt trước ngày nghỉ, một đã duyệt sau ngày nghỉ.
  const pending = await lvo().leaves.create(actor, await leaveInput('2026-11-10'), []);
  const before = await lvo().leaves.create(actor, await leaveInput('2026-11-05'), []);
  const after = await lvo().leaves.create(actor, await leaveInput('2026-11-17'), []);
  await lvo().leaves.approve(await manager(), before.id);
  await lvo().leaves.approve(await manager(), after.id);
  const start = await balance();

  // OT: một yêu cầu chờ duyệt, một đã duyệt sau ngày nghỉ.
  const [otPending] = await att().ot.create(actor, { date: '2026-11-04', startTime: '17:30', endTime: '19:30', reason: 'Phát hành' });
  const [otAfter] = await att().ot.create(actor, { date: '2026-11-16', startTime: '17:30', endTime: '19:30', reason: 'Phát hành' });
  await att().ot.approve(await manager(), otAfter.id);

  // Onsite: một đợt đi một mình, một đợt Manager phân công cả hai người.
  const location = await lvo().locations.create(await manager(), { name: 'Khách hàng A', address: '1 Tràng Tiền, Hà Nội', lat: 21.0285, lng: 105.8542, radius: 200 });
  const [solo] = await lvo().onsite.create(actor, { kind: 'CUSTOMER', title: 'Một mình', locationId: location.id, fromDate: '2026-11-18', toDate: '2026-11-18', purpose: 'Cài đặt', memberIds: [] });
  const [team] = await lvo().onsite.create(await manager(), { kind: 'TRAINING', title: 'Tập huấn', locationId: location.id, fromDate: '2026-11-19', toDate: '2026-11-19', purpose: 'Học', memberIds: [leaver.id, f.staff.id] });
  assert.equal(team.status, 'APPROVED');

  // Hợp đồng không thời hạn đang hiệu lực.
  const contract = await core().contracts.create(await hr(), { employeeId: leaver.id, number: 'HD-LEAVER', type: 'INDEFINITE', signedDate: '2025-01-02', startDate: '2025-01-02', endDate: null, note: null });

  // Có ngày nghỉ ở tương lai thì chưa có gì đổi: người này vẫn làm đến hết ngày đó.
  await resign(leaver.id, '2026-11-12');
  assert.equal((await leaveRepo.findRequest(pending.id))?.status, 'PENDING');

  setClock('2026-11-13 00:30:00');
  await core().employees.runDailyJobs();

  const statusOf = async (id: number) => (await leaveRepo.findRequest(id))?.status;
  assert.deepEqual([await statusOf(pending.id), await statusOf(before.id), await statusOf(after.id)], ['CANCELLED', 'APPROVED', 'CANCELLED']);
  assert.equal((await leaveRepo.findRequest(pending.id))?.decisionReason, 'Nhân viên đã nghỉ việc');
  // Phép của đơn đã duyệt sau ngày nghỉ được hoàn, đơn chờ không còn tạm giữ.
  const end = await balance();
  assert.equal(end.available, start.available + 2);
  assert.equal(end.held, 0);

  assert.deepEqual([(await requestRepo.findOt(otPending.id))?.status, (await requestRepo.findOt(otAfter.id))?.status], ['CANCELLED', 'CANCELLED']);

  assert.equal((await onsiteRepo.findOnsite(solo.id))?.status, 'CANCELLED');
  assert.equal((await onsiteRepo.findOnsite(team.id))?.status, 'APPROVED');
  assert.deepEqual(await onsiteRepo.memberIds(team.id), [f.staff.id]);

  const [ended] = (await core().contracts.ofEmployee(await hr(), leaver.id)).filter((x) => x.id === contract.id);
  assert.deepEqual([ended.terminatedDate, ended.status], ['2026-11-12', 'TERMINATED']);
  setClock(`${MONDAY} 09:00:00`);
});

async function titlesFor(email: string) {
  const user = (await findUserByEmail(email))!;
  return (await db().select().from(notifications).where(eq(notifications.userId, user.id))).map((n) => n.title);
}

const mine = async (employeeId: number) => (await core().resignations.list(await hr(), { employeeId })).map((r) => r.request);

test('Đơn xin nghỉ việc: qua Quản lý rồi HR, duyệt xong HR cho nghỉ việc ở hồ sơ thì đơn Hoàn thành', async () => {
  const quitter = await f.person('quit@test.vn', 'EMPLOYEE', { managerId: f.manager.id });
  const actor = await actorOf('quit@test.vn');
  const home = c.modules.home.services.home;

  await expectCode('VALIDATION', () => sendResignation(core(), actor, '2026-11-01', 'Chuyển việc'));
  const request = await sendResignation(core(), actor, '2026-12-15', 'Chuyển việc');
  assert.equal(request.status, 'PENDING');
  await expectCode('VALIDATION', () => sendResignation(core(), actor, '2026-12-20', 'Gửi lại'));

  // Mặc định hai cấp: Quản lý trực tiếp, sau đó HR.
  assert.deepEqual((await core().resignations.trail(actor, request.id)).steps.map((s) => s.kindLabel), ['Quản lý trực tiếp', 'HR']);
  assert.ok((await home.inbox(await manager())).some((i) => i.type === 'resignation' && i.id === request.id));
  assert.ok(!(await home.inbox(await hr())).some((i) => i.type === 'resignation'));
  await expectCode('FORBIDDEN', async () => core().resignations.approve(await hr(), request.id));
  await expectCode('FORBIDDEN', () => core().resignations.approve(actor, request.id));

  await core().resignations.approve(await manager(), request.id);
  assert.ok((await home.inbox(await hr())).some((i) => i.type === 'resignation' && i.id === request.id));
  assert.equal((await core().resignations.approve(await hr(), request.id)).status, 'APPROVED');
  assert.ok((await titlesFor('quit@test.vn')).includes('Đơn xin nghỉ việc của bạn đã được duyệt'));
  assert.ok((await titlesFor('hr@test.vn')).some((t) => t.includes('đã duyệt xong') && t.includes(quitter.fullName)));
  assert.equal(await core().resignations.waitingForHr(), 1);

  // Duyệt xong vẫn chưa nghỉ việc, nhân viên không tự hủy được; đơn chờ HR cho nghỉ.
  await expectCode('FORBIDDEN', () => core().resignations.cancel(actor, request.id, null));
  assert.equal((await core().employees.detail(await hr(), quitter.id)).status, 'ACTIVE');

  await resign(quitter.id, '2026-12-15');
  assert.equal((await mine(quitter.id))[0].status, 'COMPLETED');
  assert.equal(await core().resignations.waitingForHr(), 0);
});

test('Đơn xin nghỉ việc: từ chối bắt buộc lý do, người gửi tự hủy khi còn chờ, HR cho nghỉ thẳng thì đơn đang chờ bị hủy', async () => {
  const a = await f.person('quit2@test.vn', 'EMPLOYEE', { managerId: f.manager.id });
  const b = await f.person('quit3@test.vn', 'EMPLOYEE', { managerId: f.manager.id });
  const first = await sendResignation(core(), await actorOf('quit2@test.vn'), '2026-12-31', 'Học tiếp');
  await expectCode('VALIDATION', async () => core().resignations.reject(await manager(), first.id, ''));
  assert.equal((await core().resignations.reject(await manager(), first.id, 'Đang cần người cho dự án')).status, 'REJECTED');
  assert.ok((await titlesFor('quit2@test.vn')).includes('Đơn xin nghỉ việc của bạn bị từ chối'));

  // Bị từ chối thì gửi lại được; tự hủy khi còn chờ.
  const again = await sendResignation(core(), await actorOf('quit2@test.vn'), '2026-12-31', 'Học tiếp');
  assert.equal((await core().resignations.cancel(await actorOf('quit2@test.vn'), again.id, null)).status, 'CANCELLED');

  // HR cho nghỉ thẳng khi đơn còn chờ duyệt: đơn không còn cần duyệt.
  const waiting = await sendResignation(core(), await actorOf('quit3@test.vn'), '2026-12-31', 'Gia đình');
  await resign(b.id, '2026-12-31');
  assert.deepEqual([(await mine(b.id))[0].id, (await mine(b.id))[0].status], [waiting.id, 'CANCELLED']);
  assert.equal(a.status, 'ACTIVE');
});

test('Hồ sơ cần hoàn tất: thiếu tài khoản, hợp đồng, lịch, quản lý thì báo; đủ rồi, đã nghỉ việc hoặc thuộc Ban giám đốc thì không', async () => {
  const home = c.modules.home.services.home;
  const make = (email: string, overrides: Record<string, unknown> = {}) => core().employees.create(SYSTEM_HR, employeeInput(f.department.id, f.position.id, { workEmail: email, joinDate: '2026-11-02', ...overrides }));
  const missingOf = async (id: number) => (await home.incompleteProfiles()).find((p) => p.id === id)?.missing;

  const bare = await make('bare@test.vn');
  const ready = await make('ready@test.vn', { managerId: f.manager.id });
  const gone = await make('gone@test.vn', { joinDate: '2026-10-01' });
  const board = await f.person('board@test.vn', 'BOARD');

  const missing = (await missingOf(bare.id))!;
  assert.ok(['ACCOUNT', 'CONTRACT', 'MANAGER'].every((m) => missing.includes(m)));

  // Làm đủ từng việc cho `ready`: tài khoản, hợp đồng, lịch làm việc.
  const admin = { ...SYSTEM_HR, roles: ['ADMIN'] };
  await core().accounts.create(admin, { employeeId: ready.id, roleIds: [f.roleId('EMPLOYEE')] });
  assert.ok(!(await missingOf(ready.id))!.includes('ACCOUNT'));
  await core().contracts.create(await hr(), { employeeId: ready.id, number: 'HD-READY', type: 'INDEFINITE', signedDate: '2026-11-02', startDate: '2026-11-02', endDate: null, note: null });
  assert.ok(!(await missingOf(ready.id))?.includes('CONTRACT'));
  if ((await missingOf(ready.id))?.includes('SCHEDULE')) {
    const shift = await att().shiftService.createShift(SYSTEM_HR, { code: 'LCT', name: 'Ca kiểm thử', startTime: '08:00', endTime: '17:00', breakStart: null, breakEnd: null, workValue: 1, flexMinutes: 5, earlyWindow: 60, lateWindow: 60, color: null });
    await scheduleRepo.insertEntries([{ employeeId: ready.id, date: '2026-11-10', shiftId: shift.id, status: 'PUBLISHED', origin: 'MANUAL' }]);
  }
  assert.equal(await missingOf(ready.id), undefined);

  // Ban giám đốc không có cấp trên nên không bị tính thiếu quản lý; người đã nghỉ việc không còn trong danh sách.
  assert.ok(!(await missingOf(board.id))?.includes('MANAGER'));
  await resign(gone.id, '2026-11-01');
  assert.equal(await missingOf(gone.id), undefined);

  assert.ok((await home.hrTasks(await hr())).incompleteProfiles >= 1);
});

test('Đơn xin nghỉ việc tạo bằng câu trả lời: kiểm form trước, ngày quá khứ bị chặn, trường thêm hiện ở chi tiết, ngày và lý do không hiện lặp', async () => {
  await f.person('quit4@test.vn', 'EMPLOYEE', { managerId: f.manager.id });
  const actor = await actorOf('quit4@test.vn');
  const workflowId = (await core().workflows.listWorkflows()).find((w) => w.defaultFor === 'resignation')!.id;
  const template = core().formVersions.templateFor('resignation')!;
  const type = await core().workflows.saveType(await hr(), null, {
    code: 'NVX',
    name: 'Xin nghỉ việc (có bàn giao)',
    base: 'resignation',
    workflowId,
    description: null,
    status: 'ACTIVE',
    form: { form: { fields: [...template.form.fields, { key: 'handover', type: 'textarea', label: 'Kế hoạch bàn giao', required: true }] }, binding: template.binding },
  });
  const send = (answers: Record<string, unknown>) => core().resignations.create(actor, { requestTypeId: type.id, answers });
  await expectCode('VALIDATION', () => send({ lastDate: '2026-12-31', reason: 'Học tiếp' }));
  await expectCode('VALIDATION', () => send({ lastDate: '2026-11-01', reason: 'Học tiếp', handover: 'Bàn giao cho Bình' }));
  const request = await send({ lastDate: '2026-12-31', reason: 'Học tiếp', handover: 'Bàn giao cho Bình' });
  assert.equal(request.lastDate, '2026-12-31');
  assert.equal(request.reason, 'Học tiếp');
  assert.deepEqual((await core().resignations.trail(await manager(), request.id)).fields.map((v) => v.text), ['Bàn giao cho Bình']);
  // Còn đơn chưa xử lý thì không gửi thêm được, kể cả form hợp lệ.
  await expectCode('VALIDATION', () => send({ lastDate: '2026-12-31', reason: 'Gửi lại', handover: 'x' }));
});
