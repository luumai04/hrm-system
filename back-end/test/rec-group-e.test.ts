import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { eq } from 'drizzle-orm';
import { findUserByEmail } from '../src/modules/core/index.ts';
import { findTypeByCode } from '../src/modules/lvo/models/leave.repo.ts';
import { applicationSubStatus, buildIcs, fillTemplate, freeSlots, recruitmentReport } from '../src/modules/rec/models/policy.ts';
import { setClock } from '../src/shared/clock.ts';
import { db } from '../src/shared/db.ts';
import { runInLanguage } from '../src/shared/language.ts';
import { notifications } from '../src/shared/schema.ts';
import { actorOf, boot, closeDb, expectCode, orgFixture } from './helpers.ts';

// REC-04 gợi ý lịch phỏng vấn, REC-06 thư mời và offer, REC-07 báo cáo hiệu quả tuyển dụng (chủ dự án chốt 17/11/2026:
// thư mời chỉ gửi khi HR bấm, ứng viên từ chối offer thì hồ sơ vẫn ở Mời nhận việc, đơn nghỉ đang chờ tính là bận).
let c: Awaited<ReturnType<typeof boot>>;
let f: Awaited<ReturnType<typeof orgFixture>>;
let interviewer: { id: number };
let jobId = 0;
let applicationId = 0;
let interviewId = 0;
const rec = () => c.modules.rec.services;
const hr = () => actorOf('hr@test.vn');
const cv = () => ({ buffer: Buffer.from('%PDF'), originalname: 'cv.pdf', mimetype: 'application/pdf', size: 4 }) as Express.Multer.File;
const titlesFor = async (email: string) => (await db().select().from(notifications).where(eq(notifications.userId, (await findUserByEmail(email))!.id))).map((n) => n.title);
const offerInput = (overrides = {}) => ({ startDate: '2026-11-16', contractType: 'PROBATION' as const, workplace: 'Văn phòng Hà Nội', deadline: '2026-11-09', salary: 20_000_000, probationSalary: 17_000_000, note: null, ...overrides });

// Chốt 17/12/2026: soạn, trưởng phòng duyệt rồi HR mới gửi.
async function sendApproved(applicationId: number, input = offerInput()) {
  const actor = await hr();
  const draft = await rec().offers.submitOffer(actor, applicationId, { ...input, ...(await rec().offers.previewOffer(actor, applicationId, input)) });
  await rec().offers.approve(await actorOf('manager@test.vn'), draft.id);
  return rec().offers.sendOffer(actor, draft.id);
}
const offersOf = async (applicationId: number) => rec().offers.offersOf(await hr(), applicationId);

before(async () => {
  setClock('2026-11-02 09:00:00');
  c = await boot();
  f = await orgFixture(c);
  interviewer = await f.person('pv@test.vn', 'EMPLOYEE');
  const actor = await hr();
  await c.modules.core.services.org.updateDepartment(actor, f.department.id, { name: 'Kỹ thuật', parentId: null, headEmployeeId: f.manager.id, description: null });
  const request = await rec().hiring.createRequest(actor, { departmentId: f.department.id, positionId: f.position.id, quantity: 2, reason: 'NEW', replacedEmployeeId: null, neededBy: '2026-12-31', summary: 'Cần 2 lập trình viên' });
  const job = await rec().hiring.createJob(actor, { title: 'Lập trình viên Backend', departmentId: f.department.id, positionId: f.position.id, quantity: 2, description: 'Xây API', requirements: 'Node.js', benefits: 'Lương tốt', deadline: null, ownerId: f.hr.id, requestId: request!.id });
  jobId = job.id;
  await rec().hiring.saveCriteria(actor, jobId, [{ name: 'Backend', groupName: 'Kỹ năng chuyên môn', level: 'Khá', weight: 100, kind: 'REQUIRED' }]);
  await rec().hiring.changeJobStatus(actor, jobId, 'OPEN');
  const created = await rec().candidates.create(actor, jobId, { fullName: 'Phạm Gia Hân', email: 'han@ungvien.vn', phone: '0912345678', source: 'LinkedIn', referrerId: null, consent: true, note: null }, cv(), false);
  applicationId = created.id;
  for (const stage of ['SCREENING', 'INTERVIEW'] as const) await rec().pipeline.move(actor, applicationId, stage);
});
after(async () => {
  setClock(null);
  await closeDb();
});

test('REC-04: khung rảnh phải nằm trọn trong giờ làm của mọi người và không vướng vòng khác', () => {
  const windows = [
    { employeeId: 1, date: '2026-11-03', start: '08:00', end: '12:00' },
    { employeeId: 2, date: '2026-11-03', start: '09:00', end: '12:00' },
  ];
  const slots = freeSlots({
    dates: ['2026-11-03'],
    employeeIds: [1, 2],
    windows,
    busy: [{ employeeId: 2, startAt: '2026-11-03 10:00:00', durationMinutes: 60 }],
    durationMinutes: 60,
    stepMinutes: 30,
    notBefore: '2026-11-02 00:00:00',
    limit: 10,
  });
  assert.deepEqual(
    slots.map((s) => s.startAt.slice(11, 16)),
    ['09:00', '11:00'],
  );
});

test('REC-04: gợi ý theo ca làm của interviewer; đơn nghỉ đang chờ và vòng đã có đều tính là bận', async () => {
  const actor = await hr();
  const unpaid = (await findTypeByCode('KL'))!.id;
  await c.modules.lvo.services.leaves.createDefault(await actorOf('pv@test.vn'), { typeId: unpaid, fromDate: '2026-11-04', toDate: '2026-11-04', firstSession: 'AM', lastSession: 'AM', reason: 'Việc riêng' });
  interviewId = (await rec().interviews.create(actor, applicationId, { name: 'Vòng kỹ thuật', startAt: '2026-11-03 09:00:00', durationMinutes: 60, mode: 'ONSITE', location: 'Phòng họp 1', link: null, interviewerIds: [interviewer.id], force: false })).id;

  const { slots, unavailable } = await rec().interviews.suggest({ interviewerIds: [interviewer.id, f.hr.id], durationMinutes: 60, from: '2026-11-03', to: '2026-11-04' });
  const times = (date: string) => slots.filter((s) => s.startAt.startsWith(date)).map((s) => s.startAt.slice(11, 16));
  assert.deepEqual(times('2026-11-03'), ['08:00', '10:00', '10:30', '11:00', '13:00', '13:30', '14:00', '14:30', '15:00', '15:30', '16:00']);
  assert.deepEqual(times('2026-11-04'), ['13:00', '13:30', '14:00', '14:30', '15:00', '15:30', '16:00']);
  assert.deepEqual(unavailable, []);
  // Hôm nay chỉ gợi ý giờ chưa qua; quá 14 ngày thì chặn.
  assert.ok((await rec().interviews.suggest({ interviewerIds: [interviewer.id], durationMinutes: 60, from: '2026-11-02', to: '2026-11-02' })).slots.every((s) => s.startAt >= '2026-11-02 09:00:00'));
  await assert.rejects(async () => rec().interviews.suggest({ interviewerIds: [interviewer.id], durationMinutes: 60, from: '2026-11-03', to: '2026-11-30' }), /tối đa 14 ngày/);
});

test('REC-06: mẫu thư điền biến, lịch .ics theo giờ UTC; thư mời chỉ gửi khi HR bấm', async () => {
  assert.equal(fillTemplate('Chào {ung_vien}, {la}', { ung_vien: 'Hân' }), 'Chào Hân, {la}');
  const ics = buildIcs({ uid: 'x', startAt: '2026-11-03 09:00:00', endAt: '2026-11-03 10:00:00', summary: 'Phỏng vấn, vòng 1', location: 'Phòng 1', description: 'a\nb', stamp: '2026-11-02 09:00:00' });
  assert.match(ics, /DTSTART:20261103T020000Z/);
  assert.match(ics, /SUMMARY:Phỏng vấn\\, vòng 1/);
  assert.match(ics, /DESCRIPTION:a\\nb/);

  const actor = await hr();
  const preview = await rec().offers.previewInvite(actor, interviewId);
  assert.equal(preview.to, 'han@ungvien.vn');
  assert.match(preview.subject, /Lập trình viên Backend/);
  assert.match(preview.body, /Chào Phạm Gia Hân/);
  assert.match(preview.body, /09:00 ngày 03\/11\/2026/);
  // Chưa cấu hình email thì trả lịch .ics để HR gửi tay.
  const sent = await rec().offers.sendInvite(actor, interviewId, { subject: preview.subject, body: preview.body });
  assert.equal(sent.mailLive, false);
  assert.match(sent.ics!, /UID:rec-interview-/);

  setClock('2026-11-03 11:00:00');
  await assert.rejects(async () => rec().offers.previewInvite(actor, interviewId), /đã qua giờ bắt đầu/);
  await rec().interviews.recordResult(actor, interviewId, { result: 'PASS', note: null, force: true, forceReason: 'Phỏng vấn nhanh' });
});

test('REC-06: thư mời nhận việc chỉ ở giai đoạn Mời nhận việc; từ chối thì vẫn ở Mời nhận việc và báo HR; hết hạn tự đóng', async () => {
  const actor = await hr();
  await assert.rejects(async () => rec().offers.previewOffer(actor, applicationId, offerInput()), /giai đoạn Mời nhận việc/);
  await rec().pipeline.move(actor, applicationId, 'OFFER');
  await assert.rejects(async () => rec().offers.previewOffer(actor, applicationId, offerInput({ startDate: '2026-11-05' })), /sau hạn phản hồi/);

  const letter = await rec().offers.previewOffer(actor, applicationId, offerInput());
  assert.match(letter.body, /Ngày vào làm: 16\/11\/2026/);
  assert.match(letter.body, /\{link_phan_hoi\}/);
  const sent = await sendApproved(applicationId);
  assert.equal('tokenHash' in sent.offer, false);
  const token = sent.link!.split('/').at(-1)!;
  await assert.rejects(async () => rec().offers.submitOffer(actor, applicationId, { ...offerInput(), ...letter }), /chờ phản hồi/);

  const view = await rec().offers.publicView(token);
  assert.deepEqual([view.candidate, view.jobTitle, view.status, view.contractType], ['Phạm Gia Hân', 'Lập trình viên Backend', 'SENT', 'Thử việc']);
  const declined = await rec().offers.respond(token, { accept: false, note: 'Em đã nhận nơi khác' });
  assert.equal(declined.status, 'DECLINED');
  assert.equal((await c.modules.rec.api.findApplication(applicationId))!.stage, 'OFFER');
  assert.ok((await titlesFor('hr@test.vn')).some((t) => t.includes('đã từ chối thư mời nhận việc')));
  await expectCode('INVALID_STATE', () => rec().offers.respond(token, { accept: true, note: null }));
  await expectCode('NOT_FOUND', () => rec().offers.publicView('khong-ton-tai-khong-ton-tai'));

  // Gửi lại, quá hạn không phản hồi thì hết hạn.
  const second = await sendApproved(applicationId, offerInput({ deadline: '2026-11-04' }));
  setClock('2026-11-05 08:00:00');
  await rec().offers.expireOverdue();
  assert.equal((await offersOf(applicationId)).find((o) => o.id === second.offer.id)?.status, 'EXPIRED');
  await assert.rejects(async () => rec().offers.respond(second.link!.split('/').at(-1)!, { accept: true, note: null }), /Hết hạn/);
});

test('REC-06: ứng viên nhận việc thì hồ sơ sang Đã tuyển, ngày vào làm theo thư mời nhận việc', async () => {
  const sent = await sendApproved(applicationId, offerInput({ deadline: '2026-11-08', startDate: '2026-11-16' }));
  const accepted = await rec().offers.respond(sent.link!.split('/').at(-1)!, { accept: true, note: null });
  assert.equal(accepted.status, 'ACCEPTED');
  assert.equal((await c.modules.rec.api.findApplication(applicationId))!.stage, 'HIRED');
  assert.equal(await rec().offers.acceptedStartDate(applicationId), '2026-11-16');
});

test('REC-07: phễu tuyển dụng, tỷ lệ nhận thư mời nhận việc, nguồn ứng viên, điểm AI theo kết quả', async () => {
  const report = await rec().pipeline.report({ from: '2026-11-01', to: '2026-11-30' });
  assert.equal(report.total, 1);
  assert.deepEqual(report.funnel.map((s) => s.count), [1, 1, 1, 1, 1]);
  assert.equal(report.hired, 1);
  assert.equal(report.avgDaysToHire, 3);
  assert.deepEqual([report.offers.sent, report.offers.accepted, report.offers.declined, report.offers.expired, report.offers.acceptRate], [3, 1, 1, 1, 33.33]);
  assert.deepEqual(report.sources, [{ source: 'LinkedIn', applications: 1, interviewed: 1, hired: 1, hireRate: 100 }]);
  assert.deepEqual(report.jobs.map((j) => [j.jobTitle, j.applications, j.hired]), [['Lập trình viên Backend', 1, 1]]);

  // Hàm thuần: hồ sơ bị loại sau phỏng vấn vẫn được tính đã qua Phỏng vấn; điểm AI chỉ tính lượt đã xác nhận.
  const apps = [
    { id: 1, jobId: 9, jobTitle: 'A', source: 'Web', stage: 'REJECTED' as const, endReason: 'Không đạt phỏng vấn', aiScore: 60, aiConfirmed: true, createdAt: '2026-11-01 08:00:00' },
    { id: 2, jobId: 9, jobTitle: 'A', source: 'Web', stage: 'HIRED' as const, endReason: null, aiScore: 90, aiConfirmed: true, createdAt: '2026-11-01 08:00:00' },
    { id: 3, jobId: 9, jobTitle: 'A', source: null, stage: 'NEW' as const, endReason: null, aiScore: 70, aiConfirmed: false, createdAt: '2026-11-02 08:00:00' },
  ];
  const history = [
    { applicationId: 1, toStage: 'INTERVIEW' as const, at: '2026-11-03 08:00:00' },
    { applicationId: 2, toStage: 'HIRED' as const, at: '2026-11-11 08:00:00' },
  ];
  const r = recruitmentReport(apps, history, []);
  assert.deepEqual(r.funnel.map((s) => s.count), [3, 2, 2, 1, 1]);
  assert.equal(r.avgDaysToHire, 10);
  assert.deepEqual(r.endReasons, [{ stage: 'REJECTED', reason: 'Không đạt phỏng vấn', count: 1 }]);
  assert.deepEqual(r.ai.map((a) => [a.outcome, a.count, a.avgScore]), [['HIRED', 1, 90], ['ENDED', 1, 60], ['OPEN', 0, null]]);
  assert.equal(r.offers.acceptRate, null);
});

// Chốt 17/12/2026: sang Mời nhận việc theo vòng mới nhất; thư mời đang chờ bị hủy khi hồ sơ rời Mời nhận việc.
async function atInterview(name: string, email: string, phone: string) {
  const actor = await hr();
  const { id } = await rec().candidates.create(actor, jobId, { fullName: name, email, phone, source: 'LinkedIn', referrerId: null, consent: true, note: null }, cv(), false);
  for (const stage of ['SCREENING', 'INTERVIEW'] as const) await rec().pipeline.move(actor, id, stage);
  return id;
}

async function round(id: number, date: string, result: 'PASS' | 'FAIL' | 'CONSIDER') {
  const actor = await hr();
  setClock(`${date} 08:00:00`);
  const interview = await rec().interviews.create(actor, id, { name: 'Phỏng vấn', startAt: `${date} 09:00:00`, durationMinutes: 60, mode: 'ONSITE', location: 'Phòng họp 1', link: null, interviewerIds: [interviewer.id], force: true });
  setClock(`${date} 11:00:00`);
  await rec().interviews.recordResult(actor, interview.id, { result, note: null, force: true, forceReason: 'Phỏng vấn nhanh' });
}

async function sendOfferTo(id: number) {
  const sent = await sendApproved(id, offerInput({ deadline: '2026-11-30', startDate: '2026-12-01' }));
  return { id: sent.offer.id, token: sent.link!.split('/').at(-1)! };
}

const offerStatus = async (applicationId: number, offerId: number) => (await offersOf(applicationId)).find((o) => o.id === offerId)?.status;

test('BR-REC-12: chỉ vòng gần nhất quyết định; Cân nhắc vẫn sang Mời nhận việc được', async () => {
  const actor = await hr();
  const id = await atInterview('Đỗ Minh Anh', 'anh@ungvien.vn', '0911000001');
  await round(id, '2026-11-10', 'PASS');
  await round(id, '2026-11-11', 'FAIL');
  await expectCode('MSG-REC-05', () => rec().pipeline.move(actor, id, 'OFFER'));
  await round(id, '2026-11-12', 'CONSIDER');
  assert.equal((await rec().pipeline.move(actor, id, 'OFFER'))!.stage, 'OFFER');
});

test('REC-06: hồ sơ rời Mời nhận việc thì thư đang chờ bị hủy; sang Đã tuyển thì giữ để ứng viên xác nhận', async () => {
  const actor = await hr();
  const id = await atInterview('Vũ Thu Trang', 'trang@ungvien.vn', '0911000002');
  await round(id, '2026-11-13', 'PASS');
  await rec().pipeline.move(actor, id, 'OFFER');

  const first = await sendOfferTo(id);
  const back = await rec().pipeline.move(actor, id, 'INTERVIEW', 'Cần trao đổi thêm');
  assert.equal(back!.outcome, 'PASS');
  assert.equal(await offerStatus(id, first.id), 'CANCELLED');
  await expectCode('INVALID_STATE', () => rec().offers.respond(first.token, { accept: true, note: null }));

  await rec().pipeline.move(actor, id, 'OFFER');
  const second = await sendOfferTo(id);
  await rec().pipeline.conclude(actor, id, { stage: 'REJECTED', reason: 'Đổi kế hoạch', note: null });
  assert.equal(await offerStatus(id, second.id), 'CANCELLED');

  await rec().pipeline.reopen(actor, id, 'Tuyển lại');
  const third = await sendOfferTo(id);
  // Thư mới gửi, ứng viên chưa nhận: sang Đã tuyển phải có lý do.
  await expectCode('MSG-REC-05', () => rec().pipeline.move(actor, id, 'HIRED'));
  await rec().pipeline.move(actor, id, 'HIRED', 'Ứng viên đồng ý qua điện thoại');
  assert.equal((await rec().offers.respond(third.token, { accept: true, note: null })).status, 'ACCEPTED');
  const notices = await db().select().from(notifications).where(eq(notifications.userId, (await findUserByEmail('hr@test.vn'))!.id));
  assert.equal(notices.some((n) => n.body?.includes('Chưa chuyển được')), false);
});

test('REC-06: đóng vị trí thì thư mời đang chờ bị hủy', async () => {
  const actor = await hr();
  const id = await atInterview('Bùi Quốc Huy', 'huy@ungvien.vn', '0911000003');
  await round(id, '2026-11-16', 'PASS');
  await rec().pipeline.move(actor, id, 'OFFER');
  const offer = await sendOfferTo(id);
  await rec().hiring.changeJobStatus(actor, jobId, 'CLOSE');
  assert.equal(await offerStatus(id, offer.id), 'CANCELLED');
});

// Chốt 02/01/2027: trạng thái phụ suy ra từ dữ liệu có sẵn, giai đoạn Mới không có.
test('Trạng thái phụ: mỗi giai đoạn cho biết hồ sơ đang chờ việc gì', () => {
  const now = '2026-11-10 12:00:00';
  const base = { stage: 'NEW' as const, outcome: null, employeeId: null };
  const at = (app: Partial<Parameters<typeof applicationSubStatus>[0]>, rounds: { startAt: string; durationMinutes: number }[] = [], offer: Parameters<typeof applicationSubStatus>[2] = null) =>
    applicationSubStatus({ ...base, ...app }, rounds, offer, now);
  const past = { startAt: '2026-11-10 09:00:00', durationMinutes: 60 };
  const soon = { startAt: '2026-11-12 09:00:00', durationMinutes: 60 };
  const later = { startAt: '2026-11-15 09:00:00', durationMinutes: 60 };

  assert.equal(at({}), null);
  assert.equal(at({ stage: 'SCREENING' })?.code, 'WAIT_RESULT');
  assert.equal(at({ stage: 'SCREENING', outcome: 'PASS' })?.code, 'PASS');
  assert.equal(at({ stage: 'INTERVIEW' })?.code, 'NO_ROUND');
  // Đã đạt vòng trước nhưng còn vòng sắp tới thì hiện lịch gần nhất.
  assert.deepEqual(at({ stage: 'INTERVIEW', outcome: 'PASS' }, [later, soon]), { code: 'SCHEDULED', at: soon.startAt });
  assert.equal(at({ stage: 'INTERVIEW' }, [soon, past])?.code, 'WAIT_CLOSING');
  assert.equal(at({ stage: 'INTERVIEW', outcome: 'CONSIDER' })?.code, 'CONSIDER');
  assert.equal(at({ stage: 'OFFER' })?.code, 'NO_OFFER');
  assert.equal(at({ stage: 'OFFER' }, [], 'CANCELLED')?.code, 'NO_OFFER');
  assert.equal(at({ stage: 'OFFER' }, [], 'APPROVED')?.code, 'APPROVED');
  assert.equal(at({ stage: 'HIRED' })?.code, 'WAIT_EMPLOYEE');
  assert.equal(at({ stage: 'HIRED', employeeId: 1 })?.code, 'EMPLOYEE');
  assert.equal(at({ stage: 'REJECTED' }), null);
});

// Vị trí mới gắn một nhu cầu riêng, vì test trên đã đóng vị trí đầu.
async function newJob(title: string, quantity: number) {
  const actor = await hr();
  const request = await rec().hiring.createRequest(actor, { departmentId: f.department.id, positionId: f.position.id, quantity, reason: 'NEW', replacedEmployeeId: null, neededBy: '2026-12-31', summary: title });
  const job = await rec().hiring.createJob(actor, { title, departmentId: f.department.id, positionId: f.position.id, quantity, description: 'Mô tả', requirements: 'Yêu cầu', benefits: 'Quyền lợi', deadline: null, ownerId: f.hr.id, requestId: request!.id });
  await rec().hiring.saveCriteria(actor, job.id, [{ name: 'Kiểm thử', groupName: 'Kỹ năng chuyên môn', level: 'Khá', weight: 100, kind: 'REQUIRED' }]);
  await rec().hiring.changeJobStatus(actor, job.id, 'OPEN');
  return { jobId: job.id, requestId: request!.id };
}
const requestStatus = async (id: number) => (await rec().hiring.listRequests(await hr())).find((r) => r.id === id)!.status;

test('REC-06: trưởng phòng duyệt thư rồi HR mới gửi được; trả lại thì soạn thư khác', async () => {
  const actor = await hr();
  const manager = await actorOf('manager@test.vn');
  ({ jobId } = await newJob('Nhân viên kiểm thử', 2));
  const id = await atInterview('Lý Thanh Tâm', 'tam@ungvien.vn', '0911000004');
  await round(id, '2026-11-17', 'PASS');
  await rec().pipeline.move(actor, id, 'OFFER');

  const input = offerInput({ deadline: '2026-11-30', startDate: '2026-12-01' });
  await expectCode('VALIDATION', () => rec().offers.previewOffer(actor, id, { ...input, probationSalary: null }));
  const letter = await rec().offers.previewOffer(actor, id, input);
  assert.match(letter.body, /Lương chính thức: 20\.000\.000 đồng/);
  assert.match(letter.body, /Lương thử việc: 17\.000\.000 đồng/);

  const offerTag = async (who = actor) => (await rec().candidates.search(who, { id }))[0]?.subStatus?.code;
  assert.equal(await offerTag(), 'NO_OFFER');
  const draft = await rec().offers.submitOffer(actor, id, { ...input, ...letter });
  assert.equal(await offerTag(), 'PENDING');
  assert.equal(await offerTag(await actorOf('manager@test.vn')), 'PENDING');
  assert.equal(await offerTag(await actorOf('pv@test.vn')), undefined);
  assert.equal(draft.status, 'PENDING');
  await expectCode('INVALID_STATE', () => rec().offers.sendOffer(actor, draft.id));
  await assert.rejects(async () => rec().offers.approve(actor, draft.id));
  // Thư có lương: người phỏng vấn không đọc được.
  await assert.rejects(async () => rec().offers.offersOf(await actorOf('pv@test.vn'), id));
  const [seen] = await rec().offers.offersOf(manager, id);
  assert.deepEqual([seen!.canDecide, seen!.salary], [true, 20_000_000]);

  await rec().offers.reject(manager, draft.id, 'Lương cao hơn khung');
  assert.equal(await offerTag(), 'REJECTED');
  const [returned] = await offersOf(id);
  assert.deepEqual([returned!.status, returned!.decisionReason], ['REJECTED', 'Lương cao hơn khung']);

  const sent = await sendApproved(id, offerInput({ deadline: '2026-11-30', startDate: '2026-12-01', salary: 18_000_000 }));
  assert.equal(sent.offer.status, 'SENT');
  assert.equal(await offerTag(), 'SENT');
  assert.equal((await rec().offers.publicView(sent.link!.split('/').at(-1)!)).salary, 18_000_000);
});

test('REC-04: trưởng phòng đang tuyển chốt được kết quả vòng, người phỏng vấn thì không', async () => {
  const actor = await hr();
  const id = await atInterview('Hồ Nhật Nam', 'nam@ungvien.vn', '0911000005');
  setClock('2026-11-18 08:00:00');
  const interview = await rec().interviews.create(actor, id, { name: 'Phỏng vấn', startAt: '2026-11-18 09:00:00', durationMinutes: 60, mode: 'ONSITE', location: 'Phòng họp 1', link: null, interviewerIds: [interviewer.id], force: true });
  setClock('2026-11-18 11:00:00');
  const input = { result: 'PASS' as const, note: null, force: true, forceReason: 'Phỏng vấn nhanh' };
  await expectCode('FORBIDDEN', async () => rec().interviews.recordResult(await actorOf('pv@test.vn'), interview.id, input));
  assert.equal((await rec().interviews.recordResult(await actorOf('manager@test.vn'), interview.id, input))!.result, 'PASS');
});

test('REC-05: nhận việc rồi không đến thì đóng được hồ sơ, yêu cầu tuyển dụng mở lại chỉ tiêu', async () => {
  const actor = await hr();
  const made = await newJob('Trợ lý dự án', 1);
  jobId = made.jobId;
  const id = await atInterview('Mai Đức Anh', 'ducanh@ungvien.vn', '0911000006');
  await round(id, '2026-11-19', 'PASS');
  await rec().pipeline.move(actor, id, 'OFFER');
  const offer = await sendOfferTo(id);
  await rec().offers.respond(offer.token, { accept: true, note: null });
  assert.equal(await requestStatus(made.requestId), 'COMPLETED');

  await rec().pipeline.conclude(actor, id, { stage: 'WITHDRAWN', reason: 'Ứng viên không đến nhận việc', note: null });
  assert.equal((await c.modules.rec.api.findApplication(id))!.stage, 'WITHDRAWN');
  assert.equal(await requestStatus(made.requestId), 'APPROVED');
  await rec().pipeline.reopen(actor, id, 'Ứng viên xin nhận lại');
  assert.equal((await c.modules.rec.api.findApplication(id))!.stage, 'OFFER');
});

test('REC-05: email từ chối chỉ gửi cho hồ sơ Không trúng tuyển và khi HR bấm', async () => {
  const actor = await hr();
  const id = await atInterview('Cao Bảo Ngọc', 'ngoc@ungvien.vn', '0911000007');
  await expectCode('VALIDATION', () => rec().offers.previewRejection(actor, id));
  await rec().pipeline.conclude(actor, id, { stage: 'REJECTED', reason: 'Không phù hợp', note: null });

  const letter = await rec().offers.previewRejection(actor, id);
  assert.match(letter.body, /Cao Bảo Ngọc/);
  assert.doesNotMatch(letter.body, /\{\w+\}/);
  assert.equal((await rec().candidates.detail(actor, id)).rejectionEmailedAt, null);
  await rec().offers.sendRejection(actor, id, { subject: letter.subject, body: letter.body });
  assert.notEqual((await rec().candidates.detail(actor, id)).rejectionEmailedAt, null);
  await rec().pipeline.reopen(actor, id, 'Xét lại');
  assert.equal((await rec().candidates.detail(actor, id)).rejectionEmailedAt, null);
});

// Chốt 29/12/2026: HR chọn ngôn ngữ cho từng thư, không theo ngôn ngữ tài khoản HR.
const VIETNAMESE = /[\u0102-\u01B0\u1EA0-\u1EF9]/;
const withoutData = (text: string, ...data: string[]) => data.reduce((rest, value) => rest.replaceAll(value, ''), text);

test('REC-06: thư mời phỏng vấn tiếng Anh dùng mẫu tiếng Anh; HR dùng tiếng Anh vẫn gửi được thư tiếng Việt', async () => {
  const actor = await hr();
  ({ jobId } = await newJob('Business Analyst', 2));
  const id = await atInterview('John Tran', 'john@ungvien.vn', '0911000008');
  setClock('2026-11-20 08:00:00');
  const interview = await rec().interviews.create(actor, id, { name: 'HR screening', startAt: '2026-12-03 09:00:00', durationMinutes: 60, mode: 'ONSITE', location: 'Room 1', link: null, interviewerIds: [interviewer.id], force: true });
  const company = await c.modules.core.api.companyName();

  const letter = await rec().offers.previewInvite(actor, interview.id, 'en');
  assert.match(letter.subject, /^Interview invitation: Business Analyst/);
  assert.match(letter.body, /Dear John Tran/);
  assert.match(letter.body, /round 1 \(HR screening\)/);
  // Ngày viết chữ tháng để người đọc không nhầm 03/12 thành 12 tháng 3.
  assert.match(letter.body, /09:00 on 3 December 2026, about 60 minutes/);
  assert.doesNotMatch(withoutData(letter.body, company, actor.name), VIETNAMESE);
  const { ics } = await rec().offers.sendInvite(actor, interview.id, { ...letter, language: 'en' });
  assert.match(ics!, /SUMMARY:Interview: Business Analyst/);

  const vietnamese = await runInLanguage('en', () => rec().offers.previewInvite(actor, interview.id, 'vi'));
  assert.match(vietnamese.body, /09:00 ngày 03\/12\/2026, khoảng 60 phút/);
  assert.match(vietnamese.body, /Hình thức: Trực tiếp/);
});

test('REC-06: thư mời nhận việc tiếng Anh nhớ ngôn ngữ đến lúc gửi, đường dẫn mở trang tiếng Anh; email từ chối có bản tiếng Anh', async () => {
  const actor = await hr();
  const company = await c.modules.core.api.companyName();
  const id = await atInterview('Anna Le', 'anna@ungvien.vn', '0911000009');
  await round(id, '2026-12-04', 'PASS');
  await rec().pipeline.move(actor, id, 'OFFER');
  const input = offerInput({ deadline: '2026-12-10', startDate: '2026-12-15', workplace: 'Hanoi office', language: 'en' });
  const letter = await rec().offers.previewOffer(actor, id, input);
  assert.match(letter.body, /Start date: 15 December 2026/);
  assert.match(letter.body, /First contract: Probation/);
  assert.match(letter.body, /Permanent salary: 20,000,000 VND\/month \(gross\)/);
  assert.match(letter.body, /Probation salary: 17,000,000 VND/);
  assert.doesNotMatch(withoutData(letter.subject + letter.body, company, actor.name), VIETNAMESE);

  const sent = await sendApproved(id, input);
  assert.match(sent.link!, /\?lang=en$/);
  await rec().offers.respond(sent.link!.split('/').at(-1)!.split('?')[0]!, { accept: false, note: null });

  await rec().pipeline.conclude(actor, id, { stage: 'REJECTED', reason: 'Khác', note: null });
  const rejection = await rec().offers.previewRejection(actor, id, 'en');
  assert.match(rejection.body, /Dear Anna Le/);
  assert.doesNotMatch(withoutData(rejection.subject + rejection.body, company, actor.name), VIETNAMESE);
});

test('Chốt 02/01/2027: thư đã nhận của lần mời trước không dùng lại khi hồ sơ mở lại; không đến rồi mời lại phải có thư mới hoặc lý do', async () => {
  const actor = await hr();
  setClock('2026-11-14 08:00:00');
  const { jobId: ownJob } = await newJob('Kỹ sư kiểm thử tự động', 1);
  const { id } = await rec().candidates.create(actor, ownJob, { fullName: 'Lý Thanh Sơn', email: 'son@ungvien.vn', phone: '0911000099', source: 'LinkedIn', referrerId: null, consent: true, note: null }, cv(), false);
  for (const stage of ['SCREENING', 'INTERVIEW'] as const) await rec().pipeline.move(actor, id, stage);
  await round(id, '2026-11-14', 'PASS');
  await rec().pipeline.move(actor, id, 'OFFER');
  const offer = await sendOfferTo(id);
  await rec().offers.respond(offer.token, { accept: true, note: null });
  assert.equal((await rec().candidates.detail(actor, id)).stage, 'HIRED');
  await rec().pipeline.conclude(actor, id, { stage: 'WITHDRAWN', reason: 'Không đến nhận việc', note: null });
  setClock('2026-11-15 09:00:00');
  await rec().pipeline.reopen(actor, id, 'Ứng viên xin quay lại');
  assert.equal((await rec().candidates.detail(actor, id)).offerAccepted, false);
  await expectCode('MSG-REC-05', () => rec().pipeline.move(actor, id, 'HIRED'));
  assert.equal((await rec().pipeline.move(actor, id, 'HIRED', 'Đã nhận lại qua điện thoại'))!.stage, 'HIRED');
});
