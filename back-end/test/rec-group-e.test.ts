import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { eq } from 'drizzle-orm';
import { findUserByEmail } from '../src/modules/core/index.ts';
import { findTypeByCode } from '../src/modules/lvo/models/leave.repo.ts';
import { buildIcs, fillTemplate, freeSlots, recruitmentReport } from '../src/modules/rec/models/policy.ts';
import { setClock } from '../src/shared/clock.ts';
import { db } from '../src/shared/db.ts';
import { notifications } from '../src/shared/schema.ts';
import { actorOf, boot, closeDb, expectCode, orgFixture } from './helpers.ts';

// REC-04 gợi ý lịch phỏng vấn, REC-06 thư mời và offer, REC-07 báo cáo hiệu quả tuyển dụng (chủ dự án chốt 17/11/2026:
// thư mời chỉ gửi khi HR bấm, ứng viên từ chối offer thì hồ sơ vẫn ở Đề nghị, đơn nghỉ đang chờ tính là bận).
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
const offerInput = (overrides = {}) => ({ startDate: '2026-11-16', contractType: 'PROBATION' as const, workplace: 'Văn phòng Hà Nội', deadline: '2026-11-09', note: null, ...overrides });

before(async () => {
  setClock('2026-11-02 09:00:00');
  c = await boot();
  f = await orgFixture(c);
  interviewer = await f.person('pv@test.vn', 'INTERVIEWER');
  const actor = await hr();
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
  await c.modules.lvo.services.leaves.create(await actorOf('pv@test.vn'), { typeId: unpaid, fromDate: '2026-11-04', toDate: '2026-11-04', firstSession: 'AM', lastSession: 'AM', reason: 'Việc riêng' }, []);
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

test('REC-06: offer chỉ ở giai đoạn Đề nghị; từ chối thì vẫn ở Đề nghị và báo HR; hết hạn tự đóng', async () => {
  const actor = await hr();
  await assert.rejects(async () => rec().offers.previewOffer(actor, applicationId, offerInput()), /giai đoạn Đề nghị/);
  await rec().pipeline.move(actor, applicationId, 'OFFER');
  await assert.rejects(async () => rec().offers.previewOffer(actor, applicationId, offerInput({ startDate: '2026-11-05' })), /sau hạn phản hồi/);

  const letter = await rec().offers.previewOffer(actor, applicationId, offerInput());
  assert.match(letter.body, /Ngày nhận việc: 16\/11\/2026/);
  assert.match(letter.body, /\{link_phan_hoi\}/);
  const sent = await rec().offers.sendOffer(actor, applicationId, { ...offerInput(), ...letter });
  assert.equal('tokenHash' in sent.offer, false);
  const token = sent.link!.split('/').at(-1)!;
  await assert.rejects(async () => rec().offers.sendOffer(actor, applicationId, { ...offerInput(), ...letter }), /chờ phản hồi/);

  const view = await rec().offers.publicView(token);
  assert.deepEqual([view.candidate, view.jobTitle, view.status, view.contractType], ['Phạm Gia Hân', 'Lập trình viên Backend', 'SENT', 'Thử việc']);
  const declined = await rec().offers.respond(token, { accept: false, note: 'Em đã nhận nơi khác' });
  assert.equal(declined.status, 'DECLINED');
  assert.equal((await c.modules.rec.api.findApplication(applicationId))!.stage, 'OFFER');
  assert.ok((await titlesFor('hr@test.vn')).some((t) => t.includes('đã từ chối thư mời nhận việc')));
  await expectCode('INVALID_STATE', () => rec().offers.respond(token, { accept: true, note: null }));
  await expectCode('NOT_FOUND', () => rec().offers.publicView('khong-ton-tai-khong-ton-tai'));

  // Gửi lại, quá hạn không phản hồi thì hết hạn.
  const second = await rec().offers.sendOffer(actor, applicationId, { ...offerInput({ deadline: '2026-11-04' }), ...letter });
  setClock('2026-11-05 08:00:00');
  await rec().offers.expireOverdue();
  assert.equal((await rec().offers.offersOf(applicationId)).find((o) => o.id === second.offer.id)?.status, 'EXPIRED');
  await assert.rejects(async () => rec().offers.respond(second.link!.split('/').at(-1)!, { accept: true, note: null }), /Hết hạn/);
});

test('REC-06: ứng viên nhận việc thì hồ sơ sang Đã tuyển, ngày vào làm theo offer', async () => {
  const actor = await hr();
  const letter = await rec().offers.previewOffer(actor, applicationId, offerInput({ deadline: '2026-11-08', startDate: '2026-11-16' }));
  const sent = await rec().offers.sendOffer(actor, applicationId, { ...offerInput({ deadline: '2026-11-08', startDate: '2026-11-16' }), ...letter });
  const accepted = await rec().offers.respond(sent.link!.split('/').at(-1)!, { accept: true, note: null });
  assert.equal(accepted.status, 'ACCEPTED');
  assert.equal((await c.modules.rec.api.findApplication(applicationId))!.stage, 'HIRED');
  assert.equal(await rec().offers.acceptedStartDate(applicationId), '2026-11-16');
});

test('REC-07: phễu tuyển dụng, tỷ lệ nhận offer, nguồn ứng viên, điểm AI theo kết quả', async () => {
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
