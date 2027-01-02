import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { eq } from 'drizzle-orm';
import { approvalProgress, approvedSlots, resolveLevels, type ActionLike } from '../src/modules/core/models/policy.ts';
import type { StatusChange } from '../src/modules/core/services/employee.service.ts';
import { findUserByEmail } from '../src/modules/core/index.ts';
import { setClock } from '../src/shared/clock.ts';
import { db } from '../src/shared/db.ts';
import { notifications } from '../src/shared/schema.ts';
import { actorOf, boot, closeDb, expectCode, level, orgFixture, roleIdOf, sendOt, sendResignation, setDefaultLevels, SYSTEM_HR } from './helpers.ts';

// Người duyệt tạm nghỉ thì HR duyệt thay; HR hủy được đơn đã duyệt của nhân viên (chủ dự án chốt 02/01/2027).
let c: Awaited<ReturnType<typeof boot>>;
let f: Awaited<ReturnType<typeof orgFixture>>;
const lvo = () => c.modules.lvo.services;
const att = () => c.modules.att.services;
const core = () => c.modules.core.services;
const hr = () => actorOf('hr@test.vn');
const manager = () => actorOf('manager@test.vn');
const staff = () => actorOf('staff@test.vn');
const status = (id: number, change: StatusChange) => core().employees.changeStatus(SYSTEM_HR, id, change);
const suspend = (id: number) => status(id, { action: 'SUSPEND', from: '2026-11-02', to: '2026-12-31', reason: 'Nghỉ ốm' });
const resume = (id: number) => status(id, { action: 'RESUME', reason: 'Đi làm lại' });

async function leaveOn(date: string) {
  const typeId = (await lvo().leaves.types()).find((t) => t.code === 'P')!.id;
  return lvo().leaves.createDefault(await staff(), { typeId, fromDate: date, toDate: date, firstSession: 'ALL', lastSession: 'ALL', reason: 'Việc riêng' });
}

before(async () => {
  setClock('2026-11-02 09:00:00');
  c = await boot();
  f = await orgFixture(c);
  await lvo().balance.runDailyJobs();
  await lvo().balance.adjust(await hr(), { employeeId: f.staff.id, year: 2026, delta: 10, reason: 'Số dư đầu kỳ' });
});
after(async () => {
  setClock(null);
  await closeDb();
});

test('Chuỗi duyệt: quản lý, quản lý cấp trên, trưởng phòng vắng thì HR; HR vắng hết thì Ban giám đốc; không còn ai thì giữ nguyên', () => {
  const [HR, BOARD] = [2, 3];
  const who = { employeeId: 5, managerId: 7, upperManagerId: 11, headId: 9, hrRoleId: HR, boardRoleId: BOARD, roles: new Map([[HR, [20, 21]], [BOARD, [30]]]) };
  const keys = (levels: ReturnType<typeof resolveLevels>) => levels.map((l) => l.slots.map((s) => s.key));
  for (const [kind, id] of [['MANAGER', 7], ['UPPER_MANAGER', 11], ['HEAD', 9]] as const) {
    assert.deepEqual(keys(resolveLevels([level('ANY', { kind })], { ...who, inactiveIds: [id] })), [['R:2']]);
  }
  const hrLevel = [level('ANY', { kind: 'MANAGER' }), level('ANY', { kind: 'ROLE', roleId: HR })];
  assert.deepEqual(resolveLevels(hrLevel, { ...who, inactiveIds: [20] })[1].slots[0].employeeIds, [21]);
  assert.deepEqual(keys(resolveLevels(hrLevel, { ...who, inactiveIds: [20, 21] })), [['E:7'], ['R:3']]);
  assert.deepEqual(keys(resolveLevels(hrLevel, { ...who, inactiveIds: [20, 21, 30] })), [['E:7'], ['R:2']]);
});

test('Chuỗi duyệt: người đã duyệt phần mình rồi mới tạm nghỉ thì lượt duyệt đó vẫn tính', () => {
  const HR = 2;
  const who = { employeeId: 5, managerId: 7, upperManagerId: null, headId: 9, hrRoleId: HR, roles: new Map([[HR, [20]]]), inactiveIds: [7] };
  const actions: ActionLike[] = [{ action: 'APPROVE', level: 0, slots: ['E:7'] }];
  const levels = resolveLevels([level('ALL', { kind: 'MANAGER' }), level('ANY', { kind: 'ROLE', roleId: HR })], { ...who, approvedAt: (i) => approvedSlots(actions, i) });
  assert.deepEqual(levels.map((l) => l.slots.map((s) => s.key)), [['E:7'], ['R:2']]);
  assert.equal(approvalProgress(levels, actions).level, 1);
});

test('Quản lý tạm nghỉ: đơn đang chờ chuyển sang HR, quản lý không duyệt được; đi làm lại thì đơn quay về quản lý', async () => {
  const first = await leaveOn('2026-11-16');
  const second = await leaveOn('2026-11-17');
  await suspend(f.manager.id);
  await expectCode('FORBIDDEN', async () => lvo().leaves.approve(await manager(), first.id));
  const inbox = await c.modules.home.services.home.inbox(await hr());
  assert.ok(inbox.some((i) => i.type === 'leave' && i.id === first.id));
  assert.equal((await lvo().leaves.approve(await hr(), first.id))?.status, 'APPROVED');
  await resume(f.manager.id);
  await expectCode('FORBIDDEN', async () => lvo().leaves.approve(await hr(), second.id));
  assert.equal((await lvo().leaves.approve(await manager(), second.id))?.status, 'APPROVED');
});

test('Quản lý duyệt cấp 1 rồi tạm nghỉ: HR chỉ duyệt cấp của mình; quy trình của đơn đã duyệt không còn cấp nào chờ', async () => {
  await setDefaultLevels('leave', [level('ALL', { kind: 'MANAGER' }), level('ANY', { kind: 'ROLE', roleId: await roleIdOf('HR') })]);
  const row = await leaveOn('2026-11-18');
  await lvo().leaves.approve(await manager(), row.id);
  const replaced = await leaveOn('2026-11-19');
  await suspend(f.manager.id);
  assert.equal((await lvo().leaves.trail(await hr(), row.id)).level, 2);
  assert.equal((await lvo().leaves.approve(await hr(), row.id))?.status, 'APPROVED');
  // Cấp của quản lý chuyển sang HR nên gộp với cấp HR: HR duyệt một lần.
  assert.equal((await lvo().leaves.approve(await hr(), replaced.id))?.status, 'APPROVED');
  await resume(f.manager.id);
  assert.ok((await lvo().leaves.trail(await hr(), replaced.id)).steps.every((s) => s.status === 'APPROVED'));
  await setDefaultLevels('leave', [level('ANY', { kind: 'MANAGER' })]);
});

test('HR hủy đơn nghỉ đã duyệt của nhân viên: có nút, bắt buộc lý do, hoàn phép, báo nhân viên; quản lý không có nút', async () => {
  const row = await leaveOn('2026-11-23');
  assert.equal((await lvo().leaves.trail(await hr(), row.id)).canCancel, false);
  await lvo().leaves.approve(await manager(), row.id);
  const used = async () => (await lvo().balance.myBalance(await hr(), f.staff.id, 2026)).used;
  const before = await used();
  setClock('2026-11-24 09:00:00');
  assert.deepEqual([(await lvo().leaves.trail(await staff(), row.id)).canCancel, (await lvo().leaves.trail(await manager(), row.id)).canCancel], [false, false]);
  assert.equal((await lvo().leaves.trail(await hr(), row.id)).canCancel, true);
  await expectCode('VALIDATION', async () => lvo().leaves.cancel(await hr(), row.id));
  await expectCode('VALIDATION', async () => lvo().leaves.cancel(await hr(), row.id, '  '));
  assert.equal((await lvo().leaves.cancel(await hr(), row.id, 'Ngày đó vẫn đi làm'))?.status, 'CANCELLED');
  assert.equal(await used(), before - 1);
  const user = (await findUserByEmail('staff@test.vn'))!;
  const notes = await db().select().from(notifications).where(eq(notifications.userId, user.id));
  assert.ok(notes.some((n) => n.title === `Đơn nghỉ ${row.code} đã bị hủy` && n.body === 'Ngày đó vẫn đi làm'));
  setClock('2026-11-02 09:00:00');
});

test('HR không tự hủy đơn nghỉ đã duyệt của mình khi ngày nghỉ đã bắt đầu; chưa tới ngày thì hủy được, Admin hủy thay được', async () => {
  await f.person('admin2@test.vn', 'ADMIN');
  await setDefaultLevels('leave', [level('ANY', { kind: 'ROLE', roleId: await roleIdOf('MANAGER') })]);
  const typeId = (await lvo().leaves.types()).find((t) => t.code === 'KL')!.id;
  const own = async (date: string) => {
    const row = await lvo().leaves.createDefault(await hr(), { typeId, fromDate: date, toDate: date, firstSession: 'ALL', lastSession: 'ALL', reason: 'Việc riêng' });
    await lvo().leaves.approve(await manager(), row.id);
    return row;
  };
  const past = await own('2026-11-12');
  const future = await own('2026-11-20');
  setClock('2026-11-12 09:00:00');
  assert.equal((await lvo().leaves.trail(await hr(), past.id)).canCancel, false);
  await expectCode('FORBIDDEN', async () => lvo().leaves.cancel(await hr(), past.id, 'Vẫn đi làm'));
  assert.equal((await lvo().leaves.cancel(await hr(), future.id))?.status, 'CANCELLED');
  assert.equal((await lvo().leaves.cancel(await actorOf('admin2@test.vn'), past.id, 'Vẫn đi làm'))?.status, 'CANCELLED');
  setClock('2026-11-02 09:00:00');
  await setDefaultLevels('leave', [level('ANY', { kind: 'MANAGER' })]);
});

test('HR có nút hủy đơn xin nghỉ việc đã duyệt; đơn làm thêm giờ đã duyệt thì không', async () => {
  await setDefaultLevels('resignation', [level('ANY', { kind: 'MANAGER' })]);
  const resignation = await sendResignation(core(), await staff(), '2026-12-15', 'Chuyển chỗ ở');
  await core().resignations.approve(await manager(), resignation.id);
  assert.equal((await core().resignations.trail(await hr(), resignation.id)).canCancel, true);
  await expectCode('VALIDATION', async () => core().resignations.cancel(await hr(), resignation.id));
  assert.equal((await core().resignations.cancel(await hr(), resignation.id, 'Nhân viên đổi ý'))?.status, 'CANCELLED');

  const [ot] = await sendOt(c, await staff(), { date: '2026-11-25', startTime: '18:00', endTime: '20:00', reason: 'Gấp' });
  await att().ot.approve(await manager(), ot.id);
  assert.equal((await att().ot.trail(await hr(), ot.id)).canCancel, false);
});

test('Kỳ công đã chốt thì HR không hủy được đơn nghỉ trong kỳ', async () => {
  const row = await leaveOn('2026-11-26');
  await lvo().leaves.approve(await manager(), row.id);
  setClock('2026-12-02 09:00:00');
  await att().periods.close(await hr(), (await att().periods.ensurePeriod('2026-11-26')).id);
  await expectCode('MSG-ATT-01', async () => lvo().leaves.cancel(await hr(), row.id, 'Muộn rồi'));
  assert.equal((await lvo().leaves.trail(await hr(), row.id)).canCancel, false);
});
