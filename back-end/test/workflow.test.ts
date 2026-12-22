import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { setClock } from '../src/shared/clock.ts';
import { personalSchema } from '../src/modules/core/models/employee.validation.ts';
import { parse } from '../src/shared/http.ts';
import { actorOf, boot, closeDb, expectCode, level, orgFixture, roleIdOf, setDefaultLevels, sendOt, sendOnsite } from './helpers.ts';

// Danh mục quy trình duyệt và loại đơn (chủ dự án chốt 13/12/2026).
let c: Awaited<ReturnType<typeof boot>>;
let f: Awaited<ReturnType<typeof orgFixture>>;
let lead: { id: number };
let junior: { id: number };
let locationId: number;

const core = () => c.modules.core.services;
const lvo = () => c.modules.lvo.services;
const hr = () => actorOf('hr@test.vn');
const manager = () => actorOf('manager@test.vn');

before(async () => {
  setClock('2026-12-14 09:00:00');
  c = await boot();
  f = await orgFixture(c);
  // junior → lead (quản lý trực tiếp) → manager (quản lý cấp trên).
  lead = await f.person('lead@test.vn', 'EMPLOYEE', { managerId: f.manager.id });
  junior = await f.person('junior@test.vn', 'EMPLOYEE', { managerId: lead.id });
  locationId = (await lvo().locations.create(await manager(), { name: 'Chi nhánh Đà Nẵng', address: 'Đà Nẵng', lat: 16.05, lng: 108.2, radius: 200 })).id;
});

after(async () => {
  setClock(null);
  await closeDb();
});

const onsite = async (requestTypeId: number | null, date: string) =>
  (await sendOnsite(c, await actorOf('junior@test.vn'), { kind: 'CUSTOMER', title: 'Công tác', locationId, fromDate: date, toDate: date, purpose: 'Triển khai' }, requestTypeId ?? undefined))[0];

async function farTrip() {
  const workflow = await core().workflows.saveWorkflow(await hr(), null, {
    name: 'Công tác xa',
    description: null,
    levels: [level('ALL', { kind: 'MANAGER' }, { kind: 'UPPER_MANAGER' }), level('ANY', { kind: 'ROLE', roleId: await roleIdOf('HR') })],
  });
  const type = await core().workflows.saveType(await hr(), null, { code: 'CTX', name: 'Công tác xa', base: 'onsite', workflowId: workflow.id, description: null, status: 'ACTIVE' });
  return { workflow, type };
}

test('Loại đơn có quy trình riêng: cấp 1 cần cả quản lý trực tiếp và quản lý cấp trên, rồi mới tới HR', async () => {
  const { workflow, type } = await farTrip();
  assert.deepEqual((await core().workflows.listWorkflows()).find((w) => w.id === workflow.id)!.summary, ['Quản lý trực tiếp và Quản lý cấp trên', 'HR']);
  assert.ok((await core().workflows.activeTypes('onsite')).some((t) => t.code === 'CTX'));

  const request = await onsite(type.id, '2026-12-21');
  await lvo().onsite.approve(await actorOf('lead@test.vn'), request.id);
  let trail = await lvo().onsite.trail(await hr(), request.id);
  assert.equal(trail.level, 1);
  assert.deepEqual(trail.steps[0].approvers.map((a) => a.status), ['APPROVED', 'CURRENT']);
  assert.equal(trail.steps[0].modeLabel, 'Tất cả cùng duyệt');
  // HR chưa tới lượt; người đã duyệt phần mình không duyệt lại được.
  await expectCode('FORBIDDEN', async () => lvo().onsite.approve(await hr(), request.id));
  await expectCode('FORBIDDEN', async () => lvo().onsite.approve(await actorOf('lead@test.vn'), request.id));

  await lvo().onsite.approve(await manager(), request.id);
  trail = await lvo().onsite.trail(await hr(), request.id);
  assert.deepEqual([trail.level, trail.steps[0].status, trail.steps[1].approverName], [2, 'APPROVED', 'Bất kỳ ai có vai trò HR']);
  await lvo().onsite.approve(await hr(), request.id);
  assert.equal((await lvo().onsite.trail(await hr(), request.id)).steps[1].status, 'APPROVED');

  // Cấp "tất cả cùng duyệt": một người từ chối là đơn bị từ chối ngay.
  const second = await onsite(type.id, '2026-12-22');
  await lvo().onsite.approve(await actorOf('lead@test.vn'), second.id);
  await lvo().onsite.reject(await manager(), second.id, 'Chưa cần đi');
  trail = await lvo().onsite.trail(await hr(), second.id);
  assert.deepEqual(trail.steps[0].approvers.map((a) => a.status), ['APPROVED', 'REJECTED']);
  assert.equal(trail.steps[1].status, 'WAITING');
});

test('Không chọn loại đơn thì dùng loại hệ thống và quy trình mặc định (quản lý trực tiếp)', async () => {
  const request = await onsite(null, '2026-12-23');
  const trail = await lvo().onsite.trail(await hr(), request.id);
  assert.deepEqual(trail.steps.map((s) => s.approverName), [(await core().employees.detail(await hr(), lead.id)).fullName]);
  assert.equal(request.requestTypeId, (await core().workflows.listTypes()).find((t) => t.code === 'OS')!.id);
});

test('Danh mục: chặn quy trình sai, xóa quy trình đang dùng, loại đơn ngừng dùng, loại nghỉ tạo ở LVO', async () => {
  const actor = await hr();
  const manager = { kind: 'MANAGER' } as const;
  await expectCode('VALIDATION', () => core().workflows.saveWorkflow(actor, null, { name: 'Sáu cấp', description: null, levels: Array.from({ length: 6 }, () => level('ANY', manager)) }));
  await expectCode('VALIDATION', () => core().workflows.saveWorkflow(actor, null, { name: 'Cấp rỗng', description: null, levels: [level('ANY')] }));
  await expectCode('VALIDATION', () => core().workflows.saveWorkflow(actor, null, { name: 'Vai trò lạ', description: null, levels: [level('ANY', { kind: 'ROLE', roleId: 9999 })] }));

  const workflows = await core().workflows.listWorkflows();
  const used = workflows.find((w) => w.name === 'Công tác xa')!;
  assert.deepEqual(used.usedBy, ['Công tác xa']);
  await expectCode('VALIDATION', () => core().workflows.deleteWorkflow(actor, used.id));
  await expectCode('VALIDATION', () => core().workflows.deleteWorkflow(actor, workflows.find((w) => w.defaultFor === 'onsite')!.id));
  const spare = await core().workflows.saveWorkflow(actor, null, { name: 'Dự phòng', description: null, levels: [level('ANY', manager)] });
  await core().workflows.deleteWorkflow(actor, spare.id);

  const types = await core().workflows.listTypes();
  const far = types.find((t) => t.code === 'CTX')!;
  assert.deepEqual([far.groupLabel, far.workflowName], ['Địa điểm làm việc', 'Công tác xa']);
  await core().workflows.saveType(actor, far.id, { ...far, status: 'INACTIVE' });
  await expectCode('VALIDATION', () => onsite(far.id, '2026-12-24'));
  await expectCode('VALIDATION', () => onsite(types.find((t) => t.code === 'OT')!.id, '2026-12-24'));
  const system = types.find((t) => t.code === 'OS')!;
  await expectCode('VALIDATION', () => core().workflows.saveType(actor, system.id, { ...system, status: 'INACTIVE' }));
  await expectCode('VALIDATION', () => core().workflows.saveType(actor, null, { code: 'XN', name: 'Nghỉ riêng', base: 'leave', workflowId: far.workflowId, description: null, status: 'ACTIVE' }));
  await expectCode('VALIDATION', () => core().workflows.saveType(actor, null, { code: 'CTX', name: 'Trùng mã', base: 'onsite', workflowId: far.workflowId, description: null, status: 'ACTIVE' }));
});

test('Duyệt luôn khi tạo đi qua quy trình duyệt; nút Hủy theo chính sách hủy của loại gốc', async () => {
  const att = c.modules.att.services;
  const [ot] = await sendOt(c, await manager(), { date: '2026-12-21', startTime: '18:00', endTime: '20:00', reason: 'Triển khai', employeeIds: [lead.id] });
  assert.equal(ot.status, 'APPROVED');
  const trail = await att.ot.trail(await manager(), ot.id);
  assert.deepEqual(trail.steps.map((s) => [s.status, s.note]), [['APPROVED', 'Quản lý tạo cho nhân viên, duyệt luôn']]);
  // Yêu cầu OT do quản lý tạo thì quản lý hủy, nhân viên được tạo hộ không hủy được.
  assert.equal(trail.canCancel, true);
  assert.equal((await att.ot.trail(await actorOf('lead@test.vn'), ot.id)).canCancel, false);

  // Hộp duyệt đọc từ bảng đăng ký loại gốc: đơn Onsite của junior nằm trong hộp của quản lý trực tiếp.
  const request = await onsite(null, '2026-12-28');
  const inbox = await c.modules.home.services.home.inbox(await actorOf('lead@test.vn'));
  assert.ok(inbox.some((i) => i.type === 'onsite' && i.id === request.id && i.title === 'Onsite: Công tác'));
});

test('Cập nhật hồ sơ là loại đơn nhóm Đơn nhân sự: mặc định HR duyệt; HR đổi quy trình thì quản lý duyệt trước, xong cấp cuối mới cập nhật hồ sơ', async () => {
  const profiles = c.modules.core.services.profileRequests;
  const detail = async () => (await core().employees.detail(await hr(), lead.id)) as Record<string, unknown>;
  const form = async (patch: Record<string, string>) => ({ ...parse(personalSchema, await detail()), ...patch });
  const leadActor = () => actorOf('lead@test.vn');

  const first = await profiles.create(await leadActor(), await form({ school: 'ĐH Huế' }), null, []);
  assert.match(first.code!, /^HS/);
  assert.deepEqual((await profiles.trail(await hr(), first.id)).steps.map((s) => s.approverName), ['Bất kỳ ai có vai trò HR']);
  await expectCode('FORBIDDEN', async () => profiles.approve(await manager(), first.id));
  await profiles.approve(await hr(), first.id);
  assert.equal((await detail()).school, 'ĐH Huế');

  await setDefaultLevels('profile', [level('ANY', { kind: 'MANAGER' }), level('ANY', { kind: 'ROLE', roleId: await roleIdOf('HR') })]);
  const second = await profiles.create(await leadActor(), await form({ school: 'ĐH Vinh' }), null, []);
  assert.equal((await profiles.list(await manager(), {})).length, 0, 'Manager không thấy hồ sơ của Team');
  assert.ok((await c.modules.home.services.home.inbox(await manager())).some((i) => i.type === 'profile' && i.id === second.id && i.link === `/nhan-vien/${lead.id}`));
  await profiles.approve(await manager(), second.id);
  assert.equal((await detail()).school, 'ĐH Huế', 'Chưa duyệt xong cấp HR thì chưa cập nhật');
  await profiles.approve(await hr(), second.id);
  assert.equal((await detail()).school, 'ĐH Vinh');
  assert.equal((await profiles.list(await hr(), { employeeId: lead.id }))[0].decidedBy, (await core().employees.detail(await hr(), f.hr.id)).fullName);
});

test('Không tạo thêm loại đơn dựa trên Cập nhật hồ sơ', async () => {
  const workflowId = (await core().workflows.listWorkflows())[0].id;
  await expectCode('VALIDATION', async () => core().workflows.saveType(await hr(), null, { code: 'HS2', name: 'Hồ sơ khác', base: 'profile', workflowId, description: null, status: 'ACTIVE' }));
});

test('Đơn của người HR duy nhất mà chỉ HR duyệt được thì chuyển Ban giám đốc, hiện trong việc chờ duyệt', async () => {
  const profiles = c.modules.core.services.profileRequests;
  await f.person('board@test.vn', 'BOARD');
  await setDefaultLevels('profile', [level('ANY', { kind: 'ROLE', roleId: await roleIdOf('HR') })]);
  const current = await core().employees.detail(await hr(), f.hr.id);
  const request = await profiles.create(await hr(), { ...parse(personalSchema, current), school: 'ĐH Huế' }, null, []);

  const board = await actorOf('board@test.vn');
  assert.deepEqual((await profiles.trail(board, request.id)).steps.map((s) => s.approverName), ['Bất kỳ ai có vai trò Ban giám đốc']);
  assert.ok((await c.modules.home.services.home.inbox(board)).some((i) => i.type === 'profile' && i.id === request.id));
  // Đến lượt duyệt thì xem được giá trị cũ và mới, không phải duyệt mù; người không liên quan vẫn không thấy.
  const seen = await profiles.list(board, { employeeId: f.hr.id });
  assert.deepEqual(seen.map((r) => [r.id, r.canDecide, r.changes[0].newValue]), [[request.id, true, 'ĐH Huế']]);
  assert.deepEqual(await profiles.list(await actorOf('junior@test.vn'), { employeeId: f.hr.id }), []);
  await expectCode('FORBIDDEN', async () => profiles.approve(await hr(), request.id));
  await profiles.approve(board, request.id);
  assert.equal(((await core().employees.detail(await hr(), f.hr.id)) as Record<string, unknown>).school, 'ĐH Huế');
});

test('Rẽ nhánh theo số ngày nghỉ: đơn ngắn chỉ quản lý duyệt, từ 3 ngày thêm HR; cấp 1 không được đặt điều kiện', async () => {
  const fromThreeDays = { field: 'days' as const, min: 3 };
  const byManager = level('ANY', { kind: 'MANAGER' });
  const byHr = { ...level('ANY', { kind: 'ROLE', roleId: await roleIdOf('HR') }), when: fromThreeDays };
  await expectCode('VALIDATION', async () => core().workflows.saveWorkflow(await hr(), null, { name: 'Sai điều kiện', description: null, levels: [{ ...byManager, when: fromThreeDays }] }));
  const workflow = await core().workflows.saveWorkflow(await hr(), null, { name: 'Nghỉ dài ngày', description: null, levels: [byManager, byHr] });
  assert.deepEqual((await core().workflows.listWorkflows()).find((w) => w.id === workflow.id)!.summary, ['Quản lý trực tiếp', 'HR (khi nghỉ từ 3 ngày)']);

  await setDefaultLevels('leave', [byManager, byHr]);
  const typeId = (await lvo().leaves.types()).find((type) => type.code === 'KL')!.id;
  const input = (fromDate: string, toDate: string) => ({ typeId, fromDate, toDate, firstSession: 'ALL' as const, lastSession: 'ALL' as const, reason: 'Việc gia đình' });
  const junior = () => actorOf('junior@test.vn');
  const boss = () => actorOf('lead@test.vn');
  assert.equal((await lvo().leaves.preview(await junior(), input('2027-01-11', '2027-01-11'))).approvers.length, 1);
  assert.equal((await lvo().leaves.preview(await junior(), input('2027-01-18', '2027-01-20'))).approvers.length, 2);

  const short = await lvo().leaves.createDefault(await junior(), input('2027-01-11', '2027-01-11'));
  assert.equal((await lvo().leaves.approve(await boss(), short.id))?.status, 'APPROVED');
  const long = await lvo().leaves.createDefault(await junior(), input('2027-01-18', '2027-01-20'));
  assert.equal((await lvo().leaves.approve(await boss(), long.id))?.status, 'PENDING');
  assert.equal((await lvo().leaves.trail(await hr(), long.id)).steps.length, 2);
  assert.equal((await lvo().leaves.approve(await hr(), long.id))?.status, 'APPROVED');
  await setDefaultLevels('leave', [byManager]);
});
