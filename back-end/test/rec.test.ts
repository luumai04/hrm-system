import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { criteriaProblem, interviewScore, scorecardCoverage, scorecardProblem, scorecardScore } from '../src/modules/rec/models/policy.ts';
import { has } from '../src/modules/core/index.ts';
import { setClock } from '../src/shared/clock.ts';
import { actorOf, boot, closeDb, employeeInput, expectCode, orgFixture, SYSTEM_HR, sendOt } from './helpers.ts';

let c: Awaited<ReturnType<typeof boot>>;
let f: Awaited<ReturnType<typeof orgFixture>>;
let interviewer: { id: number; fullName: string };
let jobId: number;
let applicationId: number;
let interviewId: number;

const rec = () => c.modules.rec.services;
const hr = () => actorOf('hr@test.vn');
const manager = () => actorOf('manager@test.vn');
const cv = () => ({ buffer: Buffer.from('%PDF'), originalname: 'cv.pdf', mimetype: 'application/pdf', size: 4 }) as Express.Multer.File;

const candidate = (overrides = {}) => ({ fullName: 'Phạm Gia Hân', email: 'han@ungvien.vn', phone: '0912345678', source: 'LinkedIn', referrerId: null, consent: true, note: 'Ghi chú nội bộ', birthDate: '1998-04-12', expectedSalary: 25_000_000, currentCompany: 'Công ty ABC', ...overrides });

const requestInput = (overrides = {}) => ({ departmentId: f.department.id, positionId: f.position.id, quantity: 1, reason: 'NEW' as const, replacedEmployeeId: null, neededBy: '2026-12-31', summary: 'Cần 1 lập trình viên', description: null, requirements: null, benefits: null, ...overrides });

before(async () => {
  setClock('2026-11-02 09:00:00');
  c = await boot();
  f = await orgFixture(c);
  interviewer = await f.person('pv@test.vn', 'EMPLOYEE');
});
after(async () => {
  setClock(null);
  await closeDb();
});

test('BR-REC-01: Manager chỉ tạo yêu cầu tuyển dụng phòng ban mình; HR tạo thì duyệt ngay (luồng đủ bước ở rec-request-flow)', async () => {
  const other = (await c.modules.core.services.org.createDepartment(SYSTEM_HR, { code: 'KD', name: 'Kinh doanh', parentId: null, headEmployeeId: null, description: null }))!;
  await expectCode('VALIDATION', async () => rec().hiring.createRequest(await manager(), requestInput({ departmentId: other.id })));
  const row = await rec().hiring.createRequest(await manager(), requestInput());
  assert.deepEqual([row.status, row.subStatus], ['PENDING', 'DRAFTING']);
  await expectCode('INVALID_STATE', async () => rec().hiring.approveRequest(await hr(), row.id));
  assert.equal((await rec().hiring.createRequest(await hr(), requestInput()))?.status, 'APPROVED');
});

test('BR-REC-02, 03: số lượng không vượt yêu cầu tuyển dụng; mở tuyển cần đủ JD và tổng trọng số 100', async () => {
  const [request] = (await rec().hiring.listRequests(await hr())).filter((r) => r.status === 'APPROVED').slice(-1);
  const job = { title: 'Lập trình viên Backend', departmentId: f.department.id, positionId: f.position.id, quantity: 1, description: null, requirements: null, benefits: null, deadline: null, ownerId: f.hr.id, requestId: request.id };
  await expectCode('VALIDATION', async () => rec().hiring.createJob(await hr(), { ...job, quantity: 2 }));
  assert.equal(request.allocated, 0);
  const row = await rec().hiring.createJob(await hr(), job);
  jobId = row.id;
  // Trang Vị trí dùng allocated để biết nhu cầu đã duyệt còn chờ mở vị trí không.
  assert.equal((await rec().hiring.listRequests(await hr())).find((r) => r.id === request.id)?.allocated, 1);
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

test('BR-REC-11, 12: chỉ tiến 1 bước, lùi phải có lý do, vào Mời nhận việc cần vòng đạt', async () => {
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

type CardItem = { id: number; criterionName: string };
const rate = (items: CardItem[], values: Record<string, { score?: number; unrated?: boolean; note?: string }>) =>
  items.map((i) => ({ id: i.id, score: values[i.criterionName]?.score ?? null, unrated: values[i.criterionName]?.unrated ?? false, note: values[i.criterionName]?.note ?? null }));

test('BR-REC-07, 09, 10 và phiếu đánh giá phỏng vấn (chốt 13/12/2026): HR giao phiếu, chấm có dẫn chứng, nộp thì khóa, điểm theo trọng số', async () => {
  const actor = await hr();
  await expectCode('VALIDATION', () => rec().interviews.create(actor, applicationId, interviewInput({ location: null })));
  interviewId = (await rec().interviews.create(actor, applicationId, interviewInput())).id;
  await expectCode('MSG-REC-07', () => rec().interviews.create(actor, applicationId, interviewInput({ startAt: '2026-11-03 09:30:00' })));

  const person = await actorOf('pv@test.vn');
  // Người phỏng vấn không tự tạo phiếu: phải chờ HR giao.
  await expectCode('VALIDATION', () => rec().interviews.saveScorecard(person, interviewId, { comment: null, recommendation: null, items: [], submit: false }));
  await rec().hiring.saveQuestions(actor, jobId, [{ question: 'Kể về dự án gần nhất của bạn.', expected: null }]);
  assert.equal((await rec().interviews.assignScorecards(actor, interviewId)).assigned, 1);
  await expectCode('VALIDATION', () => rec().interviews.assignScorecards(actor, interviewId));

  const mine = await rec().interviews.myScorecard(person, interviewId);
  // Đầu phiếu dạng biểu mẫu (chốt 24/12/2026): ứng viên, vị trí, người phỏng vấn.
  assert.deepEqual([mine.interview.fullName, mine.interview.jobTitle, mine.interviewerName], ['Phạm Gia Hân', 'Lập trình viên Backend', interviewer.fullName]);
  assert.deepEqual(mine.items.map((i) => i.criterionName), ['Backend', 'SQL']);
  assert.deepEqual(mine.questions.map((q) => [q.section, q.source]), [['GENERAL', 'JOB']]);
  assert.deepEqual([mine.canEdit, mine.canScore], [true, false]);
  assert.equal(await rec().candidates.isBlind(person, applicationId), true);

  // Trước giờ phỏng vấn: sửa, thêm câu hỏi được; chấm điểm thì chưa.
  const questions = [...mine.questions.map(({ id, section, criterionName, question, expected }) => ({ id, section, criterionName, question, expected, answer: null })), { id: null, section: 'SPECIFIC' as const, criterionName: 'Backend', question: 'Bạn xử lý lỗi API thế nào?', expected: null, answer: null }];
  const edited = await rec().interviews.saveScorecard(person, interviewId, { comment: null, recommendation: null, items: [], questions, submit: false });
  assert.deepEqual(edited.questions.map((q) => q.source), ['JOB', 'INTERVIEWER']);
  await expectCode('VALIDATION', () => rec().interviews.saveScorecard(person, interviewId, { comment: null, recommendation: null, items: rate(mine.items, { Backend: { score: 5, note: 'Tốt' } }), submit: false }));

  setClock('2026-11-03 10:30:00');
  const submit = (items: ReturnType<typeof rate>) => rec().interviews.saveScorecard(person, interviewId, { comment: 'Tốt', recommendation: 'PASS', items, submit: true });
  await assert.rejects(submit(rate(mine.items, { Backend: { score: 5, note: 'Thiết kế API rõ' } })), /Chưa chấm tiêu chí "SQL"/);
  await assert.rejects(submit(rate(mine.items, { Backend: { score: 5 }, SQL: { unrated: true } })), /cần ghi chú dẫn chứng/);
  await expectCode('NEEDS_CONFIRM', () => rec().interviews.recordResult(actor, interviewId, { result: 'PASS', note: null, force: false }));
  await expectCode('VALIDATION', () => rec().interviews.recordResult(actor, interviewId, { result: 'PASS', note: null, force: true, forceReason: null }));

  // "Chưa đánh giá được" bỏ khỏi mẫu số: chỉ còn Backend 5/5.
  const first = await submit(rate(mine.items, { Backend: { score: 5, note: 'Thiết kế API rõ' }, SQL: { unrated: true } }));
  assert.equal(first.scorecard?.score, 100);
  assert.deepEqual(first.coverage, { rated: 1, total: 2, needsCheck: false });
  assert.equal(await rec().candidates.isBlind(person, applicationId), false);
  await expectCode('VALIDATION', () => rec().interviews.saveScorecard(person, interviewId, { comment: 'Sửa', recommendation: 'FAIL', items: [], submit: false }));

  // Vòng chưa có kết quả: người phỏng vấn tự mở lại phiếu của mình.
  await rec().interviews.reopenScorecard(person, first.scorecard!.id, 'Bổ sung điểm SQL');
  const card = await submit(rate(mine.items, { Backend: { score: 5, note: 'Thiết kế API rõ' }, SQL: { score: 2, note: 'Chưa viết được JOIN' } }));
  assert.equal(card.scorecard?.score, 82);
  await rec().interviews.recordResult(actor, interviewId, { result: 'PASS', note: 'Đạt', force: false });
  assert.equal((await rec().candidates.detail(actor, applicationId)).outcome, 'PASS');

  // Vòng đã chốt: chỉ HR mở lại, kết quả vòng và tag quay về chờ chốt.
  await expectCode('VALIDATION', () => rec().interviews.reopenScorecard(person, card.scorecard!.id, 'Muốn sửa'));
  await rec().interviews.reopenScorecard(actor, card.scorecard!.id, 'Người phỏng vấn nhập nhầm');
  const reopened = await rec().candidates.detail(actor, applicationId);
  assert.deepEqual([reopened.interviews[0].status, reopened.interviews[0].result, reopened.outcome], ['SCHEDULED', null, null]);
  await submit(rate(mine.items, { Backend: { score: 5, note: 'Thiết kế API rõ' }, SQL: { score: 2, note: 'Chưa viết được JOIN' } }));
  await rec().interviews.recordResult(actor, interviewId, { result: 'PASS', note: 'Đạt', force: false });

  const summary = await rec().interviews.summary(actor, applicationId);
  assert.equal(summary.interviewScore, 82);
  assert.equal(summary.requiredWarning, false);
  assert.deepEqual(summary.rounds[0].cards.map((x) => x.status), ['SUBMITTED']);
  const [listed] = await rec().candidates.search(actor, { jobId, q: 'han@ungvien.vn' });
  assert.equal(listed.interviewScore, 82);
  assert.equal((await rec().pipeline.board(actor, jobId)).applications.find((a) => a.id === applicationId)?.interviewScore, 82);
});

test('Chốt 13/12/2026: HR chốt vòng khi thiếu phiếu phải ghi lý do, kết quả Cân nhắc thành tag của hồ sơ', async () => {
  const actor = await hr();
  const round = await rec().interviews.create(actor, applicationId, interviewInput({ name: 'Vòng quản lý', startAt: '2026-11-03 09:00:00', force: true }));
  await rec().interviews.assignScorecards(actor, round.id);
  await rec().interviews.recordResult(actor, round.id, { result: 'CONSIDER', note: null, force: true, forceReason: 'Người phỏng vấn nghỉ ốm' });
  assert.equal((await rec().candidates.detail(actor, applicationId)).outcome, 'CONSIDER');
  assert.equal((await rec().candidates.search(actor, { jobId, outcome: 'CONSIDER' })).length, 1);
  // Phiếu chưa nộp của vòng đã chốt bị khóa.
  await expectCode('VALIDATION', async () => rec().interviews.saveScorecard(await actorOf('pv@test.vn'), round.id, { comment: null, recommendation: null, items: [], submit: false }));
});

test('Chốt 13/12/2026: "Chưa đánh giá được" bỏ khỏi mẫu số; tiêu chí bắt buộc chưa đánh giá thì cần xác minh; điểm phải có dẫn chứng', () => {
  const item = (criterionName: string, kind: 'REQUIRED' | 'PREFERRED', weight: number, score: number | null, unrated = false, note: string | null = 'Có ví dụ') => ({ criterionName, kind, weight, score, unrated, note });
  const items = [item('A', 'REQUIRED', 50, 4), item('B', 'REQUIRED', 30, null, true, null), item('C', 'PREFERRED', 20, 2)];
  // (4/5×50 + 2/5×20) / 70 × 100
  assert.equal(scorecardScore(items), 68.57);
  assert.deepEqual(scorecardCoverage(items), { rated: 2, total: 3, needsCheck: true });
  assert.equal(scorecardScore([item('A', 'REQUIRED', 100, null, true)]), null);
  assert.equal(scorecardProblem(items, 'Ổn', 'PASS'), null);
  assert.match(scorecardProblem([item('A', 'REQUIRED', 100, null)], 'Ổn', 'PASS')!, /Chưa chấm tiêu chí "A"/);
  assert.match(scorecardProblem([item('A', 'REQUIRED', 100, 3, false, ' ')], 'Ổn', 'PASS')!, /dẫn chứng/);
  assert.match(scorecardProblem(items, null, 'PASS')!, /nhận xét chung/);
  assert.match(scorecardProblem(items, 'Ổn', null)!, /đề xuất/);
  // Bộ tiêu chí phải còn ít nhất một tiêu chí AI chấm được từ CV.
  assert.match(criteriaProblem([{ name: 'Giao tiếp', weight: 100, interviewOnly: true }])!, /Chỉ PV/);
});

test('Chốt 13/12/2026: kết quả sàng lọc ở Sàng lọc do HR đặt, chuyển giai đoạn thì xóa', async () => {
  const actor = await hr();
  const row = await rec().candidates.create(actor, jobId, candidate({ fullName: 'Lê Tag', email: 'tag@ungvien.vn', phone: '0900000111' }), cv(), false);
  await expectCode('VALIDATION', () => rec().candidates.setOutcome(actor, row.id, 'PASS'));
  await rec().pipeline.move(actor, row.id, 'SCREENING');
  assert.equal((await rec().candidates.setOutcome(actor, row.id, 'PASS'))?.outcome, 'PASS');
  assert.deepEqual((await rec().candidates.search(actor, { jobId, outcome: 'PASS' })).map((r) => r.id).includes(row.id), true);
  await rec().pipeline.move(actor, row.id, 'INTERVIEW');
  assert.equal((await rec().candidates.detail(actor, row.id)).outcome, null);
  await expectCode('VALIDATION', () => rec().candidates.setOutcome(actor, row.id, 'FAIL'));
});

test('BR-REC-10: điểm phỏng vấn là trung bình phiếu đã nộp của vòng Hoàn thành gần nhất', () => {
  assert.equal(interviewScore([]), null);
  assert.equal(interviewScore([{ round: 1, score: 90 }, { round: 2, score: 60 }, { round: 2, score: 71 }]), 65.5);
  // Vòng gần nhất có kết quả nhưng chưa có phiếu nộp thì chưa có điểm, không lấy vòng cũ.
  assert.equal(interviewScore([{ round: 1, score: 90 }, { round: 2, score: null }]), null);
});

test('Chốt 02/01/2027: không có vai trò Interviewer; nhân viên có quyền phỏng vấn khi được phân vào vòng, bỏ phân công thì mất', async () => {
  const roles = await c.modules.core.services.accounts.listRoles();
  assert.ok(!roles.some((r) => r.code === 'INTERVIEWER'));
  const RIGHTS = [['rec.job', 'view'], ['rec.candidate', 'view'], ['rec.interview', 'view'], ['rec.evaluation', 'create']] as const;
  const rights = async (email: string) => {
    const person = await actorOf(email);
    return RIGHTS.map(([fn, action]) => has(person, fn, action));
  };
  const other = await f.person('pv2@test.vn', 'EMPLOYEE');
  assert.deepEqual(await rights('pv@test.vn'), [true, true, true, true]);
  assert.deepEqual(await rights('pv2@test.vn'), [false, false, false, false]);

  const second = await rec().candidates.create(await hr(), jobId, candidate({ fullName: 'Người Phân Công', email: 'pc@ungvien.vn', phone: '0912345600' }), cv(), false);
  for (const stage of ['SCREENING', 'INTERVIEW'] as const) await rec().pipeline.move(await hr(), second.id, stage);
  const round = await rec().interviews.create(await hr(), second.id, interviewInput({ startAt: '2026-11-04 15:00:00', interviewerIds: [other.id], force: true }));
  assert.deepEqual(await rights('pv2@test.vn'), [true, true, true, true]);
  assert.equal((await rec().candidates.detail(await actorOf('pv2@test.vn'), second.id)).fullName, 'Người Phân Công');
  await expectCode('FORBIDDEN', async () => rec().candidates.detail(await actorOf('pv2@test.vn'), applicationId));

  // Chỉ vòng mình được phân mới có nút mở phiếu.
  const next = await rec().interviews.create(await hr(), second.id, interviewInput({ name: 'Vòng 2', startAt: '2026-11-04 16:30:00', interviewerIds: [f.hr.id], force: true }));
  assert.deepEqual((await rec().candidates.detail(await actorOf('pv2@test.vn'), second.id)).interviews.map((i) => i.mine), [true, false]);
  await rec().interviews.cancel(await hr(), next.id, 'Dọn dữ liệu kiểm thử');

  await rec().interviews.update(await hr(), round.id, interviewInput({ startAt: '2026-11-04 15:00:00', interviewerIds: [f.hr.id], force: true }));
  assert.deepEqual(await rights('pv2@test.vn'), [false, false, false, false]);
  await rec().interviews.cancel(await hr(), round.id, 'Dọn dữ liệu kiểm thử');
  await rec().pipeline.conclude(await hr(), second.id, { stage: 'REJECTED', reason: 'Dọn dữ liệu kiểm thử', note: null });
});

test('REC mục 2.3: người phỏng vấn chỉ thấy hồ sơ được phân công, không thấy liên hệ, điểm AI, đánh giá người khác', async () => {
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

test('BR-REC-13, 14: tuyển đủ thì chặn; yêu cầu tuyển dụng hoàn thành; chuyển thành nhân viên đúng một lần', async () => {
  const actor = await hr();
  await rec().pipeline.move(actor, applicationId, 'OFFER');
  // Chốt 02/01/2027: chưa có thư mời được nhận thì phải ghi lý do.
  await expectCode('MSG-REC-05', () => rec().pipeline.move(actor, applicationId, 'HIRED'));
  await rec().pipeline.move(actor, applicationId, 'HIRED', 'Nhận việc qua điện thoại');
  assert.ok((await rec().candidates.detail(actor, applicationId)).history.some((h) => h.toStage === 'HIRED' && h.reason === 'Nhận việc qua điện thoại'));

  const second = await rec().candidates.create(actor, jobId, candidate({ fullName: 'Người Thứ Hai', email: 'hai@ungvien.vn', phone: '0912345679' }), cv(), false);
  for (const stage of ['SCREENING', 'INTERVIEW'] as const) await rec().pipeline.move(actor, second.id, stage);
  const round = await rec().interviews.create(actor, second.id, interviewInput({ startAt: '2026-11-03 09:00:00', interviewerIds: [f.hr.id], force: true }));
  await rec().interviews.recordResult(actor, round.id, { result: 'PASS', note: null, force: true, forceReason: 'Phỏng vấn nhanh, không dùng phiếu' });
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
  // Đã thành nhân viên thì không đóng hồ sơ được nữa (chốt 17/12/2026: chỉ đóng được khi chưa chuyển thành nhân viên).
  await expectCode('MSG-REC-05', () => rec().pipeline.conclude(actor, applicationId, { stage: 'REJECTED', reason: 'x', note: null }));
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
  await leaves.createDefault(staff, { typeId, fromDate: '2026-11-11', toDate: '2026-11-11', firstSession: 'ALL', lastSession: 'ALL', reason: 'Việc riêng' });
  await sendOt(c, staff, { date: '2026-11-11', startTime: '18:00', endTime: '19:00', reason: 'Trực' });

  const inbox = await home.inbox(await manager());
  assert.deepEqual(inbox.map((i) => i.type).sort(), ['leave', 'ot']);
  assert.equal((await home.inbox(staff)).length, 0);
  const summary = await home.summary(staff);
  assert.equal(summary.attendance, null);
  assert.equal(summary.balance?.year, 2026);
  assert.ok((await home.summary(await hr())).attendance);
});
