import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { interviewScore } from '../src/modules/rec/models/policy.ts';
import { setClock } from '../src/shared/clock.ts';
import { actorOf, boot, closeDb, employeeInput, expectCode, orgFixture, SYSTEM_HR } from './helpers.ts';

let c: Awaited<ReturnType<typeof boot>>;
let f: Awaited<ReturnType<typeof orgFixture>>;
let interviewer: { id: number };
let jobId: number;
let applicationId: number;
let interviewId: number;

const rec = () => c.modules.rec.services;
const hr = () => actorOf('hr@test.vn');
const manager = () => actorOf('manager@test.vn');
const cv = () => ({ buffer: Buffer.from('%PDF'), originalname: 'cv.pdf', mimetype: 'application/pdf', size: 4 }) as Express.Multer.File;

const candidate = (overrides = {}) => ({ fullName: 'Phạm Gia Hân', email: 'han@ungvien.vn', phone: '0912345678', source: 'LinkedIn', referrerId: null, consent: true, note: 'Ghi chú nội bộ', birthDate: '1998-04-12', expectedSalary: 25_000_000, currentCompany: 'Công ty ABC', ...overrides });

const requestInput = (overrides = {}) => ({ departmentId: f.department.id, positionId: f.position.id, quantity: 1, reason: 'NEW' as const, replacedEmployeeId: null, neededBy: '2026-12-31', summary: 'Cần 1 lập trình viên', ...overrides });

before(async () => {
  setClock('2026-11-02 09:00:00');
  c = await boot();
  f = await orgFixture(c);
  interviewer = await f.person('pv@test.vn', 'INTERVIEWER');
});
after(async () => {
  setClock(null);
  await closeDb();
});

test('BR-REC-01: Manager chỉ tạo nhu cầu phòng ban mình, chờ HR duyệt; HR tạo thì duyệt ngay', async () => {
  const other = (await c.modules.core.services.org.createDepartment(SYSTEM_HR, { code: 'KD', name: 'Kinh doanh', parentId: null, headEmployeeId: null, description: null }))!;
  await expectCode('VALIDATION', async () => rec().hiring.createRequest(await manager(), requestInput({ departmentId: other.id })));
  const row = await rec().hiring.createRequest(await manager(), requestInput());
  assert.equal(row.status, 'PENDING');
  await expectCode('VALIDATION', async () => rec().hiring.decideRequest(await hr(), row.id, 'REJECT'));
  assert.equal((await rec().hiring.decideRequest(await hr(), row.id, 'APPROVE'))?.status, 'APPROVED');
  assert.equal((await rec().hiring.createRequest(await hr(), requestInput()))?.status, 'APPROVED');
});

test('BR-REC-02, 03: số lượng không vượt nhu cầu; mở tuyển cần đủ JD và tổng trọng số 100', async () => {
  const [request] = (await rec().hiring.listRequests(await hr())).filter((r) => r.status === 'APPROVED').slice(-1);
  const job = { title: 'Lập trình viên Backend', departmentId: f.department.id, positionId: f.position.id, quantity: 1, description: null, requirements: null, benefits: null, deadline: null, ownerId: f.hr.id, requestId: request.id };
  await expectCode('VALIDATION', async () => rec().hiring.createJob(await hr(), { ...job, quantity: 2 }));
  const row = await rec().hiring.createJob(await hr(), job);
  jobId = row.id;
  await expectCode('VALIDATION', async () => rec().hiring.changeJobStatus(await hr(), jobId, 'OPEN'));
  await rec().hiring.updateJob(await hr(), jobId, { ...job, description: 'Xây API', requirements: 'Node.js', benefits: 'Lương tốt' });
  await expectCode('MSG-REC-01', async () => rec().hiring.saveCriteria(await hr(), jobId, [{ name: 'Backend', groupName: 'Kỹ năng', level: 'Khá', weight: 70, kind: 'REQUIRED' }]));
  await rec().hiring.saveCriteria(await hr(), jobId, [
    { name: 'Backend', groupName: 'Kỹ năng chuyên môn', level: 'Khá', weight: 70, kind: 'REQUIRED' },
    { name: 'SQL', groupName: 'Kỹ năng chuyên môn', level: 'Khá', weight: 30, kind: 'PREFERRED' },
  ]);
  assert.equal((await rec().hiring.changeJobStatus(await hr(), jobId, 'OPEN'))?.status, 'OPEN');
});

test('BR-REC-04, 05, 06: thiếu đồng ý, sai định dạng CV, ứng viên trùng đều bị chặn', async () => {
  const actor = await hr();
  await expectCode('VALIDATION', () => rec().candidates.create(actor, jobId, candidate({ consent: false }), cv(), false));
  await expectCode('FILE', () => rec().candidates.create(actor, jobId, candidate(), { ...cv(), mimetype: 'image/png' }, false));
  const created = await rec().candidates.create(actor, jobId, candidate(), cv(), false);
  applicationId = created.id;
  assert.equal(created.stage, 'NEW');
  await expectCode('MSG-REC-02', () => rec().candidates.create(actor, jobId, candidate({ phone: null }), cv(), false));
  await expectCode('MSG-REC-03', () => rec().candidates.attach(actor, created.candidateId, jobId, cv()));
});

test('BR-REC-11, 12: chỉ tiến 1 bước, lùi phải có lý do, vào Đề nghị cần vòng đạt', async () => {
  const actor = await hr();
  await expectCode('MSG-REC-05', () => rec().pipeline.move(actor, applicationId, 'INTERVIEW'));
  await rec().pipeline.move(actor, applicationId, 'SCREENING');
  await expectCode('MSG-REC-05', () => rec().pipeline.move(actor, applicationId, 'NEW'));
  await rec().pipeline.move(actor, applicationId, 'NEW', 'Xem lại');
  await rec().pipeline.move(actor, applicationId, 'SCREENING');
  await rec().pipeline.move(actor, applicationId, 'INTERVIEW');
  await expectCode('MSG-REC-05', () => rec().pipeline.move(actor, applicationId, 'OFFER'));
});

const interviewInput = (overrides = {}) => ({ name: 'Vòng kỹ thuật', startAt: '2026-11-03 09:00:00', durationMinutes: 60, mode: 'ONSITE' as const, location: 'Phòng họp 1', link: null, interviewerIds: [interviewer.id], force: false, ...overrides });

test('BR-REC-07, 09, 10: lịch trùng cảnh báo; phiếu chấm đủ mới nộp được, điểm theo trọng số', async () => {
  const actor = await hr();
  await expectCode('VALIDATION', () => rec().interviews.create(actor, applicationId, interviewInput({ location: null })));
  interviewId = (await rec().interviews.create(actor, applicationId, interviewInput())).id;
  await expectCode('MSG-REC-07', () => rec().interviews.create(actor, applicationId, interviewInput({ startAt: '2026-11-03 09:30:00' })));

  const person = await actorOf('pv@test.vn');
  const { criteria } = await rec().interviews.myScorecard(person, interviewId);
  const scores = criteria.map((x) => ({ criterionId: x.id, score: x.name === 'Backend' ? 5 : 2, note: null }));
  await expectCode('VALIDATION', () => rec().interviews.saveScorecard(person, interviewId, { comment: 'Tốt', recommendation: 'PASS', scores, submit: true }));

  setClock('2026-11-03 10:30:00');
  await expectCode('VALIDATION', () => rec().interviews.saveScorecard(person, interviewId, { comment: 'Tốt', recommendation: 'PASS', scores: scores.slice(0, 1), submit: true }));
  await expectCode('NEEDS_CONFIRM', () => rec().interviews.recordResult(actor, interviewId, { result: 'PASS', note: null, force: false }));
  const card = await rec().interviews.saveScorecard(person, interviewId, { comment: 'Tốt', recommendation: 'PASS', scores, submit: true });
  assert.equal(card.score, 82);
  await expectCode('VALIDATION', () => rec().interviews.saveScorecard(person, interviewId, { comment: 'Sửa', recommendation: 'FAIL', scores, submit: false }));
  await rec().interviews.recordResult(actor, interviewId, { result: 'PASS', note: 'Đạt', force: false });
  const summary = await rec().interviews.summary(actor, applicationId);
  assert.equal(summary.interviewScore, 82);
  assert.equal(summary.requiredWarning, false);
  const [listed] = await rec().candidates.search(actor, { jobId, q: 'han@ungvien.vn' });
  assert.equal(listed.interviewScore, 82);
  assert.equal((await rec().pipeline.board(actor, jobId)).applications.find((a) => a.id === applicationId)?.interviewScore, 82);
});

test('BR-REC-10: điểm phỏng vấn là trung bình phiếu đã nộp của vòng Hoàn thành gần nhất', () => {
  assert.equal(interviewScore([]), null);
  assert.equal(interviewScore([{ round: 1, score: 90 }, { round: 2, score: 60 }, { round: 2, score: 71 }]), 65.5);
  // Vòng gần nhất có kết quả nhưng chưa có phiếu nộp thì chưa có điểm, không lấy vòng cũ.
  assert.equal(interviewScore([{ round: 1, score: 90 }, { round: 2, score: null }]), null);
});

test('REC mục 2.3: Interviewer chỉ thấy hồ sơ được phân công, không thấy liên hệ, điểm AI, đánh giá người khác', async () => {
  const person = await actorOf('pv@test.vn');
  const detail = await rec().candidates.detail(person, applicationId);
  assert.deepEqual([detail.email, detail.phone, detail.note, detail.aiScore, detail.birthDate, detail.expectedSalary], [null, null, null, null, null, null]);
  assert.equal(detail.currentCompany, 'Công ty ABC');
  await expectCode('FORBIDDEN', () => rec().interviews.summary(person, applicationId));
  const staff = await actorOf('staff@test.vn');
  await expectCode('FORBIDDEN', () => rec().candidates.detail(staff, applicationId));
  const full = await rec().candidates.detail(await hr(), applicationId);
  assert.deepEqual([full.email, full.expectedSalary], ['han@ungvien.vn', 25_000_000]);
});

test('BR-REC-13, 14: tuyển đủ thì chặn; nhu cầu hoàn thành; chuyển thành nhân viên đúng một lần', async () => {
  const actor = await hr();
  await rec().pipeline.move(actor, applicationId, 'OFFER');
  await rec().pipeline.move(actor, applicationId, 'HIRED');
  await expectCode('MSG-REC-05', () => rec().pipeline.conclude(actor, applicationId, { stage: 'REJECTED', reason: 'x', note: null }));

  const second = await rec().candidates.create(actor, jobId, candidate({ fullName: 'Người Thứ Hai', email: 'hai@ungvien.vn', phone: '0912345679' }), cv(), false);
  for (const stage of ['SCREENING', 'INTERVIEW'] as const) await rec().pipeline.move(actor, second.id, stage);
  const round = await rec().interviews.create(actor, second.id, interviewInput({ startAt: '2026-11-03 09:00:00', interviewerIds: [f.hr.id], force: true }));
  await rec().interviews.recordResult(actor, round.id, { result: 'PASS', note: null, force: true });
  await rec().pipeline.move(actor, second.id, 'OFFER');
  await expectCode('MSG-REC-06', () => rec().pipeline.move(actor, second.id, 'HIRED'));

  const requests = await rec().hiring.listRequests(actor);
  assert.ok(requests.some((r) => r.status === 'COMPLETED'));

  const prefill = await rec().pipeline.prefill(applicationId);
  assert.equal(prefill.fullName, 'Phạm Gia Hân');
  const input = employeeInput(prefill.departmentId, prefill.positionId, { fullName: prefill.fullName, joinDate: '2026-11-10' });
  const employee = await rec().pipeline.convert(actor, applicationId, input);
  assert.match(employee.code, /^NV/);
  await expectCode('VALIDATION', () => rec().pipeline.convert(actor, applicationId, input));
});

test('BR-REC-16, 15: đóng vị trí loại hồ sơ còn mở; quá hạn lưu thì ẩn danh, mở lại đúng giai đoạn cũ', async () => {
  const actor = await hr();
  const board = await rec().pipeline.board(actor, jobId);
  const second = board.applications.find((a) => a.stage === 'OFFER')!;
  await rec().pipeline.conclude(actor, second.id, { stage: 'WITHDRAWN', reason: 'Từ chối đề nghị', note: null });
  assert.equal((await rec().pipeline.reopen(actor, second.id, 'Đổi ý'))?.stage, 'OFFER');
  await rec().hiring.changeJobStatus(actor, jobId, 'CLOSE');
  const after = await rec().candidates.detail(actor, second.id);
  assert.equal(after.stage, 'REJECTED');
  assert.equal(after.endReason, 'Vị trí đã đóng');

  setClock('2029-01-01 00:00:00');
  await rec().candidates.anonymizeExpired();
  const gone = await rec().candidates.detail(actor, second.id);
  assert.deepEqual([gone.stage, gone.fullName, gone.email, gone.cvs.length], ['ANONYMIZED', 'Đã ẩn danh', null, 0]);
  setClock('2026-11-03 10:30:00');
});

test('Trang đầu: hàng đợi duyệt gom đủ loại, đúng người duyệt, không có mục của chính mình', async () => {
  const { leaves, balance } = c.modules.lvo.services;
  const { home } = c.modules.home.services;
  const staff = await actorOf('staff@test.vn');
  await balance.runDailyJobs();
  const typeId = (await leaves.types()).find((t) => t.code === 'P')!.id;
  await leaves.create(staff, { typeId, fromDate: '2026-11-11', toDate: '2026-11-11', firstSession: 'ALL', lastSession: 'ALL', reason: 'Việc riêng' }, []);
  await c.modules.att.services.ot.create(staff, { date: '2026-11-11', startTime: '18:00', endTime: '19:00', reason: 'Trực' });

  const inbox = await home.inbox(await manager());
  assert.deepEqual(inbox.map((i) => i.type).sort(), ['leave', 'ot']);
  assert.equal((await home.inbox(staff)).length, 0);
  const summary = await home.summary(staff);
  assert.equal(summary.attendance, null);
  assert.equal(summary.balance?.year, 2026);
  assert.ok((await home.summary(await hr())).attendance);
});
