import assert from 'node:assert/strict';
import { eq } from 'drizzle-orm';
import { after, before, test } from 'node:test';
import { findUserByEmail } from '../src/modules/core/index.ts';
import { db } from '../src/shared/db.ts';
import { setClock } from '../src/shared/clock.ts';
import { notifications } from '../src/shared/schema.ts';
import { actorOf, boot, closeDb, expectCode, level, orgFixture, roleIdOf, setDefaultLevels } from './helpers.ts';

// Luồng nhu cầu có JD (chốt 22/12/2026): Trưởng phòng tạo, HR làm rõ JD và tiêu chí, người tạo xác nhận, rồi duyệt.
let c: Awaited<ReturnType<typeof boot>>;
let f: Awaited<ReturnType<typeof orgFixture>>;

const hiring = () => c.modules.rec.services.hiring;
const hr = () => actorOf('hr@test.vn');
const manager = () => actorOf('manager@test.vn');
const board = () => actorOf('board@test.vn');
const titlesFor = async (email: string) => (await db().select().from(notifications).where(eq(notifications.userId, (await findUserByEmail(email))!.id))).map((n) => n.title);

const jd = { description: 'Viết API cho hệ thống nhân sự', requirements: 'Biết Node.js từ 2 năm', benefits: 'Thưởng quý, bảo hiểm đầy đủ' };
const input = (overrides = {}) => ({ departmentId: f.department.id, positionId: f.position.id, quantity: 2, reason: 'NEW' as const, replacedEmployeeId: null, neededBy: '2026-12-31', summary: 'Cần 2 lập trình viên', description: null, requirements: null, benefits: null, ...overrides });
const criteria = [
  { name: 'Node.js', groupName: 'Kỹ năng chuyên môn', level: 'Từ 2 năm', weight: 60, kind: 'REQUIRED' as const, interviewOnly: false },
  { name: 'Giao tiếp', groupName: 'Kỹ năng mềm', level: 'Trao đổi rõ ràng', weight: 40, kind: 'PREFERRED' as const, interviewOnly: true },
];

// Dựng một nhu cầu do Trưởng phòng tạo và đưa tới bước đã chọn.
async function request(upTo: 'DRAFTING' | 'CONFIRMING' | 'PENDING' | 'APPROVED') {
  const row = await hiring().createRequest(await manager(), input(jd));
  if (upTo === 'DRAFTING') return row;
  await hiring().saveRequestCriteria(await hr(), row.id, criteria);
  await hiring().submitRequest(await hr(), row.id);
  if (upTo === 'CONFIRMING') return (await hiring().requestDetail(await hr(), row.id))!;
  await hiring().confirmRequest(await manager(), row.id);
  if (upTo === 'PENDING') return (await hiring().requestDetail(await hr(), row.id))!;
  await hiring().approveRequest(await board(), row.id);
  return (await hiring().requestDetail(await hr(), row.id))!;
}

before(async () => {
  setClock('2026-11-02 09:00:00');
  c = await boot();
  f = await orgFixture(c);
  await f.person('board@test.vn', 'BOARD');
  await c.modules.core.services.org.updateDepartment(await hr(), f.department.id, { name: 'Kỹ thuật', parentId: null, headEmployeeId: f.manager.id, description: null });
});
after(async () => {
  setClock(null);
  await closeDb();
});

test('Trưởng phòng tạo yêu cầu tuyển dụng kèm JD nháp: chờ HR soạn, HR nhận thông báo; HR tạo thì duyệt ngay', async () => {
  const row = await hiring().createRequest(await manager(), input(jd));
  assert.deepEqual([row.status, row.subStatus], ['PENDING', 'DRAFTING']);
  // Chưa xác nhận thì chưa vào hộp duyệt của Ban giám đốc.
  assert.equal((await c.modules.home.services.home.inbox(await board())).filter((i) => i.type === 'hiring-request').length, 0);
  assert.equal(row.description, jd.description);
  assert.ok((await titlesFor('hr@test.vn')).some((t) => t.includes('soạn JD')));
  assert.equal((await hiring().createRequest(await hr(), input(jd))).status, 'APPROVED');
});

test('Chỉ gửi xác nhận khi đủ 3 phần JD và bộ tiêu chí hợp lệ; Trưởng phòng không tự gửi', async () => {
  const row = await hiring().createRequest(await manager(), input({ benefits: null, description: jd.description, requirements: jd.requirements }));
  await expectCode('FORBIDDEN', async () => hiring().submitRequest(await manager(), row.id));
  await expectCode('VALIDATION', async () => hiring().submitRequest(await hr(), row.id));
  await hiring().updateRequest(await hr(), row.id, input({ ...jd }));
  await expectCode('MSG-REC-01', async () => hiring().submitRequest(await hr(), row.id));
  await expectCode('MSG-REC-01', async () => hiring().saveRequestCriteria(await hr(), row.id, [{ ...criteria[0], weight: 50 }]));
  await hiring().saveRequestCriteria(await hr(), row.id, criteria);
  assert.equal((await hiring().submitRequest(await hr(), row.id))?.subStatus, 'CONFIRMING');
  assert.ok((await titlesFor('manager@test.vn')).some((t) => t.includes('xác nhận')));
});

test('Trả lại: chỉ người tạo, bắt buộc lý do, yêu cầu tuyển dụng quay về HR soạn và HR nhận thông báo', async () => {
  const row = await request('CONFIRMING');
  await expectCode('FORBIDDEN', async () => hiring().returnRequest(await hr(), row.id, 'Thiếu kỹ năng'));
  await expectCode('VALIDATION', async () => hiring().returnRequest(await manager(), row.id, ''));
  const back = await hiring().returnRequest(await manager(), row.id, 'Cần thêm kỹ năng Docker');
  assert.deepEqual([back?.status, back?.subStatus], ['PENDING', 'DRAFTING']);
  assert.equal(back?.decisionReason, 'Cần thêm kỹ năng Docker');
  assert.ok((await titlesFor('hr@test.vn')).some((t) => t.includes('trả lại')));
  // Sau khi trả lại HR sửa được tiêu chí rồi gửi lại.
  await hiring().saveRequestCriteria(await hr(), row.id, criteria);
  assert.equal((await hiring().submitRequest(await hr(), row.id))?.subStatus, 'CONFIRMING');
});

test('Xác nhận: chỉ người tạo; xác nhận xong yêu cầu tuyển dụng chờ duyệt và người duyệt nhận thông báo, chưa phải đã duyệt', async () => {
  const row = await request('CONFIRMING');
  await expectCode('FORBIDDEN', async () => hiring().confirmRequest(await hr(), row.id));
  const done = await hiring().confirmRequest(await manager(), row.id);
  assert.deepEqual([done?.status, done?.subStatus], ['PENDING', null]);
  assert.ok(done?.confirmedAt);
  assert.ok((await titlesFor('board@test.vn')).some((t) => t.includes('chờ bạn duyệt')));
  await expectCode('INVALID_STATE', async () => hiring().confirmRequest(await manager(), row.id));
});

test('Duyệt theo quy trình cấu hình được: mặc định HR hoặc Ban giám đốc; đổi sang chỉ Ban giám đốc thì HR không duyệt được', async () => {
  const first = await request('PENDING');
  assert.equal((await hiring().approveRequest(await hr(), first.id))?.status, 'APPROVED');

  await setDefaultLevels('hiring-request', [level('ANY', { kind: 'ROLE', roleId: await roleIdOf('BOARD') })]);
  const second = await request('PENDING');
  await expectCode('FORBIDDEN', async () => hiring().approveRequest(await hr(), second.id));
  await expectCode('FORBIDDEN', async () => hiring().approveRequest(await manager(), second.id));
  assert.equal((await hiring().approveRequest(await board(), second.id))?.status, 'APPROVED');
  await setDefaultLevels('hiring-request', [level('ANY', { kind: 'ROLE', roleId: await roleIdOf('HR') }, { kind: 'ROLE', roleId: await roleIdOf('BOARD') })]);
});

test('Từ chối bắt buộc lý do, người tạo nhận thông báo; chỉ duyệt được khi đã xác nhận', async () => {
  const drafting = await request('DRAFTING');
  await expectCode('INVALID_STATE', async () => hiring().approveRequest(await board(), drafting.id));
  const row = await request('PENDING');
  await expectCode('VALIDATION', async () => hiring().rejectRequest(await board(), row.id, ''));
  assert.equal((await hiring().rejectRequest(await board(), row.id, 'Chưa có ngân sách'))?.status, 'REJECTED');
  assert.ok((await titlesFor('manager@test.vn')).some((t) => t.includes('bị từ chối')));
});

test('Hủy yêu cầu tuyển dụng ở mọi bước trước khi hoàn thành: người tạo hủy khi chưa duyệt, đã duyệt thì HR hủy kèm lý do', async () => {
  const row = await request('CONFIRMING');
  assert.equal((await hiring().cancelRequest(await manager(), row.id))?.status, 'CANCELLED');
  const approved = await request('APPROVED');
  await expectCode('FORBIDDEN', async () => hiring().cancelRequest(await manager(), approved.id, 'Đổi kế hoạch'));
  await expectCode('VALIDATION', async () => hiring().cancelRequest(await hr(), approved.id));
  assert.equal((await hiring().cancelRequest(await hr(), approved.id, 'Đổi kế hoạch'))?.status, 'CANCELLED');
});

test('Chốt 02/01/2027: còn vị trí chưa đóng thì không hủy được yêu cầu tuyển dụng, thông báo nêu tên vị trí; đóng hết thì hủy được', async () => {
  const row = await request('APPROVED');
  const job = await hiring().createJob(await hr(), { title: 'Kỹ sư hệ thống', departmentId: f.department.id, positionId: f.position.id, quantity: 1, description: null, requirements: null, benefits: null, deadline: null, ownerId: f.hr.id, requestId: row.id });
  await assert.rejects(async () => hiring().cancelRequest(await hr(), row.id, 'Đổi kế hoạch'), /Kỹ sư hệ thống/);
  await hiring().changeJobStatus(await hr(), job.id, 'OPEN');
  await expectCode('VALIDATION', async () => hiring().cancelRequest(await hr(), row.id, 'Đổi kế hoạch'));
  await hiring().changeJobStatus(await hr(), job.id, 'CLOSE');
  assert.equal((await hiring().cancelRequest(await hr(), row.id, 'Đổi kế hoạch'))?.status, 'CANCELLED');
});

test('Mở vị trí từ yêu cầu tuyển dụng đã duyệt: JD và tiêu chí chép sang sẵn; yêu cầu tuyển dụng cũ chưa có JD vẫn mở như trước', async () => {
  const row = await request('APPROVED');
  const job = { title: 'Lập trình viên Backend', departmentId: f.department.id, positionId: f.position.id, quantity: 1, description: null, requirements: null, benefits: null, deadline: null, ownerId: f.hr.id, requestId: row.id };
  const created = await hiring().createJob(await hr(), job);
  assert.equal(created.description, jd.description);
  assert.equal(created.requirements, jd.requirements);
  const detail = await hiring().detail(await hr(), created.id);
  assert.deepEqual(detail.criteria.map((x) => [x.name, x.weight]), [['Node.js', 60], ['Giao tiếp', 40]]);
  assert.equal(detail.criteriaVersion, 2);
  // HR nhập JD riêng ở vị trí thì giữ phần HR nhập.
  const own = await hiring().createJob(await hr(), { ...job, description: 'JD riêng của vị trí' });
  assert.equal(own.description, 'JD riêng của vị trí');
  assert.equal(own.requirements, jd.requirements);

  const legacy = await hiring().createRequest(await hr(), input());
  const old = await hiring().createJob(await hr(), { ...job, requestId: legacy.id });
  assert.equal(old.description, null);
  assert.equal((await hiring().detail(await hr(), old.id)).criteria.length, 0);
});

test('Yêu cầu tuyển dụng cho biết các vị trí đã mở từ nó và trạng thái từng vị trí, để nhìn yêu cầu tuyển dụng là biết đang tuyển tới đâu', async () => {
  const row = await request('APPROVED');
  assert.deepEqual((await hiring().requestDetail(await hr(), row.id)).jobs, []);
  const job = { departmentId: f.department.id, positionId: f.position.id, quantity: 1, description: null, requirements: null, benefits: null, deadline: null, ownerId: f.hr.id, requestId: row.id };
  const a = await hiring().createJob(await hr(), { ...job, title: 'Backend A' });
  const b = await hiring().createJob(await hr(), { ...job, title: 'Backend B' });
  await hiring().changeJobStatus(await hr(), a.id, 'OPEN');
  const detail = await hiring().requestDetail(await hr(), row.id);
  assert.deepEqual(detail.jobs, [{ id: a.id, title: 'Backend A', status: 'OPEN', quantity: 1 }, { id: b.id, title: 'Backend B', status: 'DRAFT', quantity: 1 }]);
  const listed = (await hiring().listRequests(await hr())).find((r) => r.id === row.id)!;
  assert.deepEqual(listed.jobs.map((j) => j.status), ['OPEN', 'DRAFT']);
});

test('Sửa JD hoặc tiêu chí của vị trí đã mở từ yêu cầu tuyển dụng: người tạo yêu cầu tuyển dụng được báo, không cần duyệt lại', async () => {
  const row = await request('APPROVED');
  const created = await hiring().createJob(await hr(), { title: 'Backend', departmentId: f.department.id, positionId: f.position.id, quantity: 1, description: null, requirements: null, benefits: null, deadline: null, ownerId: f.hr.id, requestId: row.id });
  await hiring().changeJobStatus(await hr(), created.id, 'OPEN');
  const before = (await titlesFor('manager@test.vn')).length;
  await hiring().saveCriteria(await hr(), created.id, [{ ...criteria[0], weight: 100 }]);
  assert.equal((await titlesFor('manager@test.vn')).length, before + 1);
  await hiring().updateJob(await hr(), created.id, { title: 'Backend', departmentId: f.department.id, positionId: f.position.id, quantity: 1, description: 'JD sửa lại', requirements: jd.requirements, benefits: jd.benefits, deadline: null, ownerId: f.hr.id, requestId: row.id });
  assert.equal((await titlesFor('manager@test.vn')).length, before + 2);
  assert.ok((await titlesFor('manager@test.vn')).at(-1)!.includes('đã sửa'));
});

test('Chi tiết yêu cầu tuyển dụng cho biết từng người làm được gì ở bước hiện tại, kèm tên người tạo', async () => {
  const flags = async (id: number, who: () => ReturnType<typeof hr>) => (await hiring().requestDetail(await who(), id)).can;

  const drafting = await request('DRAFTING');
  assert.deepEqual(await flags(drafting.id, manager), { edit: true, editCriteria: false, clarify: false, submit: false, confirm: false, decide: false, cancel: true });
  assert.deepEqual(await flags(drafting.id, hr), { edit: true, editCriteria: true, clarify: true, submit: true, confirm: false, decide: false, cancel: true });
  assert.equal((await hiring().requestDetail(await hr(), drafting.id)).createdByName, f.manager.fullName);

  const confirming = await request('CONFIRMING');
  assert.deepEqual(await flags(confirming.id, manager), { edit: false, editCriteria: false, clarify: false, submit: false, confirm: true, decide: false, cancel: true });
  assert.equal((await flags(confirming.id, hr)).confirm, false);

  const pending = await request('PENDING');
  assert.equal((await flags(pending.id, board)).decide, true);
  assert.equal((await flags(pending.id, manager)).decide, false);

  const approved = await request('APPROVED');
  assert.equal((await flags(approved.id, hr)).cancel, true);
  assert.equal((await flags(approved.id, manager)).cancel, false);
  assert.equal((await flags(approved.id, hr)).edit, false);
});

test('Quy trình duyệt yêu cầu tuyển dụng nằm ở Cấu hình > Tuyển dụng, HR sửa được người duyệt', async () => {
  const { workflows } = c.modules.core.services;
  const listed = await workflows.recWorkflow('hiring-request');
  assert.deepEqual(listed.levels, [level('ANY', { kind: 'ROLE', roleId: await roleIdOf('HR') }, { kind: 'ROLE', roleId: await roleIdOf('BOARD') })]);
  const board = await roleIdOf('BOARD');
  await workflows.saveRecWorkflow(await hr(), 'hiring-request', [level('ANY', { kind: 'ROLE', roleId: board })]);
  const pending = await request('PENDING');
  await expectCode('FORBIDDEN', async () => hiring().approveRequest(await hr(), pending.id));
  await workflows.saveRecWorkflow(await hr(), 'hiring-request', listed.levels);
});
