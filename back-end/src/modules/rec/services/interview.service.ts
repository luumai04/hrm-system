import { inArray, or, type SQL } from 'drizzle-orm';
import type { Actor } from '../../../shared/actor.ts';
import { audit } from '../../../shared/audit.ts';
import { addMinutes, eachDay, nowStr, today } from '../../../shared/clock.ts';
import { tx } from '../../../shared/db.ts';
import { fail, forbidden, notFound } from '../../../shared/errors.ts';
import type { Notifier } from '../../../shared/notifier.ts';
import { setting } from '../../../shared/settings.ts';
import { actorDepartmentIds, employeeIdOf, hasRole, seesEverything, type CoreApi } from '../../core/index.ts';
import type { CandidateService } from './candidate.service.ts';
import { failsRequired, freeSlots, interviewMachine, interviewScore, scorecardMachine, scorecardScore, type InterviewMode, type InterviewResult } from '../models/policy.ts';
import type { EventBus } from '../../../shared/events.ts';
import type { AvailabilityPort, InterviewQuestionPort } from '../ports.ts';
import * as repo from '../models/rec.repo.ts';
import { recJobs, type RecInterview } from '../models/schema.ts';

export interface InterviewInput {
  name: string;
  startAt: string;
  durationMinutes: number;
  mode: InterviewMode;
  location: string | null;
  link: string | null;
  interviewerIds: number[];
  force: boolean;
}

interface ScoreInput {
  comment: string | null;
  recommendation: 'PASS' | 'FAIL' | 'CONSIDER' | null;
  scores: { criterionId: number; score: number; note: string | null }[];
  submit: boolean;
}

interface Deps {
  core: CoreApi;
  notifier: Notifier;
  candidates: CandidateService;
  availability: AvailabilityPort;
  questions: InterviewQuestionPort;
  events: EventBus;
}

const SUGGEST_MAX_DAYS = 14;
const SUGGEST_STEP = 30;
const SUGGEST_LIMIT = 24;

export type InterviewService = ReturnType<typeof createInterviewService>;

export function createInterviewService({ core, notifier, candidates, availability, questions, events }: Deps) {
  const hasHappened = (i: RecInterview) => i.startAt <= nowStr();

  async function assertInterviewers(interviewerIds: number[]) {
    if (!interviewerIds.length) fail('VALIDATION', 'Chọn ít nhất 1 người phỏng vấn.');
    const allowed = (await core.interviewerCandidates()).map((c) => c.employeeId);
    if (interviewerIds.some((id) => !allowed.includes(id))) fail('VALIDATION', 'Người phỏng vấn phải là tài khoản hoạt động có vai trò Interviewer, Manager hoặc HR.');
  }

  // REC-04: khung giờ cả nhóm interviewer cùng rảnh, dựa trên ca làm, đơn nghỉ, Onsite (cả đơn đang chờ) và các vòng đã có.
  async function suggest(input: { interviewerIds: number[]; durationMinutes: number; from: string; to: string }) {
    await assertInterviewers(input.interviewerIds);
    const dates = eachDay(input.from < today() ? today() : input.from, input.to);
    if (!dates.length) fail('VALIDATION', 'Khoảng ngày không hợp lệ.');
    if (dates.length > SUGGEST_MAX_DAYS) fail('VALIDATION', `Gợi ý trong tối đa ${SUGGEST_MAX_DAYS} ngày.`);
    const [from, to] = [dates[0], dates.at(-1)!];
    const windows = await availability.workingWindows(input.interviewerIds, from, to);
    const busy = await repo.scheduledOf(input.interviewerIds, from, to);
    const slots = freeSlots({ dates, employeeIds: input.interviewerIds, windows, busy, durationMinutes: input.durationMinutes, stepMinutes: SUGGEST_STEP, notBefore: nowStr(), limit: SUGGEST_LIMIT });
    // Người không có giờ làm nào trong khoảng ngày (nghỉ dài, chưa có lịch) là lý do thường gặp khi không có gợi ý.
    const absent = input.interviewerIds.filter((id) => !windows.some((w) => w.employeeId === id));
    const names = await core.employeeNames(absent);
    return { slots, unavailable: absent.map((id) => names.get(id) ?? '') };
  }

  // BR-REC-07.
  async function assertInterview(input: InterviewInput, exceptId?: number) {
    await assertInterviewers(input.interviewerIds);
    if (input.mode === 'ONSITE' && !input.location) fail('VALIDATION', 'Phỏng vấn trực tiếp bắt buộc có địa điểm.');
    if (input.mode === 'ONLINE' && !input.link) fail('VALIDATION', 'Phỏng vấn online bắt buộc có link.');
    if (input.force) return;
    const [clash] = await repo.conflictingInterviews(input.interviewerIds, input.startAt, input.durationMinutes, exceptId);
    if (clash) {
      const end = addMinutes(clash.startAt, clash.durationMinutes).slice(11, 16);
      fail('MSG-REC-07', `${clash.fullName} đã có lịch phỏng vấn ${clash.startAt.slice(11, 16)}–${end} cùng ngày. Vẫn lưu?`, 409);
    }
  }

  const noticeTo = (employeeIds: number[], title: string, body: string) =>
    notifier.toEmployees(employeeIds, { code: 'NTF-REC-03', title, body, link: '/tuyen-dung/phong-van', email: true });

  async function create(actor: Actor, applicationId: number, input: InterviewInput) {
    const application = (await repo.findApplication(applicationId)) ?? notFound('Hồ sơ');
    if (application.stage !== 'INTERVIEW') fail('VALIDATION', 'Chỉ tạo lịch khi hồ sơ ở giai đoạn Phỏng vấn.');
    await assertInterview(input);
    return tx(async () => {
      const round = (await repo.interviewsOf(applicationId)).length + 1;
      const { interviewerIds, force: _force, ...fields } = input;
      const row = await repo.insertInterview({ ...fields, applicationId, round }, interviewerIds);
      await audit(actor, 'Tạo lịch phỏng vấn', 'rec.interview', row.id, null, input);
      await noticeTo(interviewerIds, 'Bạn được phân công phỏng vấn', `${input.name}, ${input.startAt.slice(0, 16)}`);
      return row;
    });
  }

  async function update(actor: Actor, id: number, input: InterviewInput) {
    const row = (await repo.findInterview(id)) ?? notFound('Vòng phỏng vấn');
    interviewMachine.next(row.status, 'RESCHEDULE');
    await assertInterview(input, id);
    return tx(async () => {
      const { interviewerIds, force: _force, ...fields } = input;
      await repo.updateInterview(id, fields);
      await repo.replaceInterviewers(id, interviewerIds);
      await audit(actor, 'Đổi lịch phỏng vấn', 'rec.interview', id, row, input);
      await noticeTo(interviewerIds, 'Lịch phỏng vấn đã thay đổi', `${input.name}, ${input.startAt.slice(0, 16)}`);
      return repo.findInterview(id);
    });
  }

  async function cancelInterview(actor: Actor | null, row: RecInterview, reason: string) {
    await repo.updateInterview(row.id, { status: interviewMachine.next(row.status, 'CANCEL'), cancelReason: reason });
    await noticeTo(await repo.interviewerIds(row.id), 'Vòng phỏng vấn đã hủy', reason);
    if (actor) await audit(actor, 'Hủy lịch phỏng vấn', 'rec.interview', row.id, row.status, { reason });
  }

  const cancel = async (actor: Actor, id: number, reason: string) => cancelInterview(actor, (await repo.findInterview(id)) ?? notFound('Vòng phỏng vấn'), reason);

  // F06.4, BR-REC-08: còn phiếu chưa nộp thì HR phải xác nhận.
  async function recordResult(actor: Actor, id: number, input: { result: InterviewResult; note: string | null; force: boolean }) {
    const row = (await repo.findInterview(id)) ?? notFound('Vòng phỏng vấn');
    if (!hasHappened(row)) fail('VALIDATION', 'Chỉ ghi kết quả sau giờ phỏng vấn.');
    const status = interviewMachine.next(row.status, 'COMPLETE');
    const submitted = (await repo.scorecardsOfApplication(row.applicationId)).filter((s) => s.scorecard.interviewId === id && s.scorecard.status === 'SUBMITTED');
    if (submitted.length < (await repo.interviewerIds(id)).length && !input.force) fail('NEEDS_CONFIRM', 'Còn phiếu đánh giá chưa nộp. Ghi kết quả khi chưa đủ phiếu?', 409);
    await repo.updateInterview(id, { status, result: input.result, note: input.note });
    await audit(actor, 'Ghi kết quả phỏng vấn', 'rec.interview', id, row.status, input);
    return repo.findInterview(id);
  }

  async function markNoShow(actor: Actor, id: number) {
    const row = (await repo.findInterview(id)) ?? notFound('Vòng phỏng vấn');
    if (!hasHappened(row)) fail('VALIDATION', 'Chỉ đánh dấu vắng sau giờ phỏng vấn.');
    await repo.updateInterview(id, { status: interviewMachine.next(row.status, 'NO_SHOW') });
    await audit(actor, 'Đánh dấu ứng viên vắng', 'rec.interview', id);
    return repo.findInterview(id);
  }

  async function interviewScope(actor: Actor): Promise<SQL | undefined> {
    const scope = actor.perms['rec.interview']?.scope;
    if (scope === 'ALL') return undefined;
    const mine = repo.interviewsAssignedTo(actor.employeeId ?? 0);
    // REC mục 2.2: Manager xem lịch của phòng ban và các vòng mình được phân công ở phòng khác.
    return scope === 'DEPT' ? or(inArray(recJobs.departmentId, await actorDepartmentIds(actor)), mine) : mine;
  }

  async function list(actor: Actor, from: string, to: string) {
    const rows = await repo.listInterviews(await interviewScope(actor), from, to);
    return Promise.all(rows.map(async (r) => ({ ...r, interviewerIds: await repo.interviewerIds(r.id) })));
  }

  async function jobCriteria(applicationId: number) {
    const application = (await repo.findApplication(applicationId))!;
    return repo.criteriaOf(application.jobId);
  }

  // Lấy phiếu của người đang đăng nhập, để Interviewer chỉ thấy phiếu của mình.
  async function myScorecard(actor: Actor, interviewId: number) {
    const employeeId = employeeIdOf(actor);
    const interview = (await repo.findInterview(interviewId)) ?? notFound('Vòng phỏng vấn');
    if (!(await repo.interviewerIds(interviewId)).includes(employeeId) && !hasRole(actor, 'HR')) forbidden();
    const scorecard = await repo.findScorecard(interviewId, employeeId);
    return { interview, criteria: await jobCriteria(interview.applicationId), scorecard: scorecard ?? null, items: scorecard ? await repo.scorecardItems(scorecard.id) : [], questions: await questions.forInterview(interviewId) };
  }

  // F07.1, BR-REC-09, 10.
  async function saveScorecard(actor: Actor, interviewId: number, input: ScoreInput) {
    const employeeId = employeeIdOf(actor);
    const interview = (await repo.findInterview(interviewId)) ?? notFound('Vòng phỏng vấn');
    if (!(await repo.interviewerIds(interviewId)).includes(employeeId) && !hasRole(actor, 'HR')) forbidden();
    if (!hasHappened(interview)) fail('VALIDATION', 'Chỉ đánh giá sau khi đến giờ bắt đầu vòng phỏng vấn.');
    const existing = await repo.findScorecard(interviewId, employeeId);
    if (existing) {
      if (existing.status === 'SUBMITTED') fail('VALIDATION', 'Phiếu đã nộp, cần HR mở lại để sửa.');
    }
    const criteria = await jobCriteria(interview.applicationId);
    const items = input.scores.flatMap((s) => {
      const criterion = criteria.find((c) => c.id === s.criterionId);
      return criterion ? [{ criterionName: criterion.name, weight: criterion.weight, kind: criterion.kind, score: s.score, note: s.note }] : [];
    });
    if (input.submit) {
      if (items.length !== criteria.length) fail('VALIDATION', 'Phải chấm đủ mọi tiêu chí.');
      if (!input.comment) fail('VALIDATION', 'Vui lòng nhập nhận xét chung.');
      if (!input.recommendation) fail('VALIDATION', 'Vui lòng chọn đề xuất.');
    }
    const status = input.submit ? scorecardMachine.next('DRAFT', 'SUBMIT') : 'DRAFT';
    const payload = { comment: input.comment, recommendation: input.recommendation, items };
    const row = await tx(() => repo.saveScorecard(interviewId, employeeId, payload, status, input.submit ? scorecardScore(items) : null));
    if (input.submit) {
      await audit(actor, 'Nộp phiếu đánh giá', 'rec.evaluation', row.id);
      await events.emit('rec.scorecard.changed', { applicationId: interview.applicationId });
      await notifyOwner(interview.applicationId);
    }
    return row;
  }

  async function notifyOwner(applicationId: number) {
    const application = await repo.findApplication(applicationId);
    const job = application ? await repo.findJob(application.jobId) : undefined;
    const notice = { code: 'NTF-REC-05', title: 'Có phiếu đánh giá mới được nộp', link: `/tuyen-dung/ho-so/${applicationId}` };
    if (job?.ownerId) await notifier.toEmployees([job.ownerId], notice);
    else await notifier.toRole('HR', notice);
  }

  // F07.2.
  async function reopenScorecard(actor: Actor, id: number, reason: string) {
    const row = (await repo.scorecardById(id)) ?? notFound('Phiếu đánh giá');
    const interview = (await repo.findInterview(row.interviewId))!;
    if (interview.status !== 'SCHEDULED') fail('VALIDATION', 'Vòng đã có kết quả, không mở lại được phiếu.');
    await repo.setScorecardStatus(id, scorecardMachine.next(row.status, 'REOPEN'));
    await audit(actor, 'Mở lại phiếu đánh giá', 'rec.evaluation', id, null, { reason });
    await events.emit('rec.scorecard.changed', { applicationId: interview.applicationId });
  }

  // F07.3: điểm phỏng vấn lấy theo vòng gần nhất có kết quả (BR-REC-10).
  async function summary(actor: Actor, applicationId: number) {
    if (!seesEverything(actor) && !hasRole(actor, 'MANAGER')) forbidden();
    if (!(await candidates.canSee(actor, applicationId))) forbidden();
    const cards = await repo.scorecardsOfApplication(applicationId);
    const submitted = cards.filter((c) => c.scorecard.status === 'SUBMITTED');
    const detailed = await Promise.all(submitted.map(async (c) => ({ ...c, items: await repo.scorecardItems(c.scorecard.id) })));
    return {
      cards: detailed,
      interviewScore: interviewScore(await repo.doneRoundScores([applicationId])),
      requiredWarning: detailed.some((c) => failsRequired(c.items)),
    };
  }

  // NTF-REC-04, NTF-REC-06.
  async function runReminders() {
    for (const interview of await repo.dueReminders(addMinutes(nowStr(), setting('rec.reminder_minutes')))) {
      await notifier.toEmployees(await repo.interviewerIds(interview.id), { code: 'NTF-REC-04', title: `Sắp đến giờ phỏng vấn: ${interview.name}`, body: interview.startAt.slice(0, 16), link: '/tuyen-dung/phong-van' });
      await repo.updateInterview(interview.id, { reminded: nowStr() });
    }
  }

  async function runOverdueCheck() {
    for (const interview of await repo.overdueScorecardInterviews(addMinutes(nowStr(), -setting<number>('rec.scorecard_hours') * 60))) {
      const done = (await repo.scorecardsOfApplication(interview.applicationId)).filter((c) => c.scorecard.interviewId === interview.id && c.scorecard.status === 'SUBMITTED').map((c) => c.scorecard.employeeId);
      const missing = (await repo.interviewerIds(interview.id)).filter((id) => !done.includes(id));
      if (missing.length) await notifier.toEmployees(missing, { code: 'NTF-REC-06', title: `Phiếu đánh giá quá hạn: ${interview.name}`, link: '/tuyen-dung/phong-van', email: true });
    }
  }

  return {
    // Người có thể được chọn làm interviewer (CORE quyết định).
    interviewers: core.interviewerCandidates,
    suggest,
    create,
    update,
    cancel,
    cancelInterview,
    recordResult,
    markNoShow,
    list,
    myScorecard,
    saveScorecard,
    reopenScorecard,
    summary,
    runReminders,
    runOverdueCheck,
  };
}
