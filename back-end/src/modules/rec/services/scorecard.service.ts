import { t } from '../../../shared/i18n/index.ts';
import type { Actor } from '../../../shared/actor.ts';
import { audit } from '../../../shared/audit.ts';
import { addMinutes, nowStr } from '../../../shared/clock.ts';
import { tx } from '../../../shared/db.ts';
import { fail, forbidden, notFound } from '../../../shared/errors.ts';
import type { EventBus } from '../../../shared/events.ts';
import type { Notifier } from '../../../shared/notifier.ts';
import { setting } from '../../../shared/settings.ts';
import { employeeIdOf, has, hasRole, seesEverything, type CoreApi } from '../../core/index.ts';
import { failsRequired, interviewMachine, interviewScore, scorecardCoverage, scorecardMachine, scorecardProblem, scorecardScore, type QuestionSection, type QuestionSource, type Recommendation } from '../models/policy.ts';
import * as repo from '../models/rec.repo.ts';
import type { RecInterview, RecScorecard } from '../models/schema.ts';
import type { InterviewQuestionPort } from '../ports.ts';
import type { CandidateService } from './candidate.service.ts';
import { hasHappened, missingCards, refreshOutcome } from './interview-round.ts';

interface ScoreInput {
  comment: string | null;
  recommendation: Recommendation | null;
  items: { id: number; score: number | null; unrated: boolean; note: string | null }[];
  // Người phỏng vấn sửa, bỏ, thêm câu hỏi; câu mới không có id (chốt 13/12/2026). Bỏ trống thì giữ nguyên.
  questions?: { id: number | null; section: QuestionSection; criterionName: string | null; question: string; expected: string | null; answer: string | null }[];
  submit: boolean;
}

interface Deps {
  core: CoreApi;
  notifier: Notifier;
  candidates: CandidateService;
  questions: InterviewQuestionPort;
  events: EventBus;
}

export type ScorecardService = ReturnType<typeof createScorecardService>;

// Phiếu đánh giá phỏng vấn: HR giao, người phỏng vấn chấm và nộp, mở lại, tổng hợp.
export function createScorecardService({ core, notifier, candidates, questions, events }: Deps) {
  // Chốt 13/12/2026: HR tạo và giao phiếu cho từng người phỏng vấn. Phiếu chép khung năng lực của vị trí,
  // câu hỏi chung của vị trí và câu hỏi riêng đã chọn cho vòng (AIE-03), để mọi ứng viên cùng vị trí được chấm cùng một khung.
  async function assignScorecards(actor: Actor, interviewId: number) {
    const interview = (await repo.findInterview(interviewId)) ?? notFound('Vòng phỏng vấn');
    if (interview.status !== 'SCHEDULED') fail('VALIDATION', 'Chỉ giao phiếu cho vòng đang ở trạng thái Đã lên lịch.');
    const application = (await repo.findApplication(interview.applicationId))!;
    const criteria = await repo.criteriaOf(application.jobId);
    if (!criteria.length) fail('VALIDATION', 'Vị trí chưa có bộ tiêu chí đánh giá.');
    const has = (await repo.scorecardsOfInterview(interviewId)).map((c) => c.employeeId);
    const assignees = (await repo.interviewerIds(interviewId)).filter((id) => !has.includes(id));
    if (!assignees.length) fail('VALIDATION', 'Mọi người phỏng vấn của vòng đã có phiếu.');
    const items = criteria.map((c) => ({ criterionName: c.name, requirement: c.level, weight: c.weight, kind: c.kind }));
    const general = (await repo.jobQuestions(application.jobId)).map((q) => ({ section: 'GENERAL' as const, source: 'JOB' as const, criterionName: null, question: q.question, expected: q.expected }));
    const specific = (await questions.forInterview(interviewId)).map((q) => ({ section: 'SPECIFIC' as const, source: 'AI' as const, ...q }));
    await tx(async () => {
      for (const employeeId of assignees) await repo.insertScorecard({ interviewId, employeeId, assignedBy: actor.name }, items, [...general, ...specific]);
      await audit(actor, 'Giao phiếu đánh giá phỏng vấn', 'rec.evaluation', interviewId, null, { employeeIds: assignees });
      await notifier.toEmployees(assignees, () => ({ code: 'NTF-REC-09', title: t('Bạn được giao phiếu đánh giá phỏng vấn'), body: `${interview.name}, ${interview.startAt.slice(0, 16)}`, link: '/tuyen-dung/phong-van' }));
    });
    return { assigned: assignees.length };
  }

  // Câu hỏi riêng HR chọn thêm cho vòng sau khi đã giao phiếu: thêm vào các phiếu chưa nộp.
  async function appendQuestions(interviewId: number, items: { criterionName: string; question: string; expected: string | null }[], source: QuestionSource) {
    for (const card of await repo.scorecardsOfInterview(interviewId)) {
      if (card.status === 'DRAFT') await repo.appendScorecardQuestions(card.id, items.map((q) => ({ section: 'SPECIFIC', source, ...q })));
    }
  }

  const editable = (interview: RecInterview, status: string) => interview.status === 'SCHEDULED' && status === 'DRAFT';

  async function cardView(actor: Actor, interview: RecInterview, card: RecScorecard) {
    const items = await repo.scorecardItems(card.id);
    const owner = card.employeeId === actor.employeeId;
    return {
      scorecard: card,
      items,
      questions: await repo.scorecardQuestions(card.id),
      coverage: scorecardCoverage(items),
      canEdit: owner && editable(interview, card.status),
      canScore: owner && editable(interview, card.status) && hasHappened(interview),
      canReopen: card.status === 'SUBMITTED' && ((owner && interview.status === 'SCHEDULED') || (has(actor, 'rec.interview', 'update') && ['SCHEDULED', 'DONE'].includes(interview.status))),
    };
  }

  // Phiếu của người đang đăng nhập: người phỏng vấn chỉ thấy phiếu của mình.
  async function myScorecard(actor: Actor, interviewId: number) {
    const employeeId = employeeIdOf(actor);
    // Kèm tên ứng viên, vị trí, người phỏng vấn cho đầu phiếu (chốt 24/12/2026); không có điểm CV/AI.
    const interview = (await repo.findInterviewView(interviewId)) ?? notFound('Vòng phỏng vấn');
    if (!(await repo.interviewerIds(interviewId)).includes(employeeId)) forbidden();
    const card = await repo.findScorecard(interviewId, employeeId);
    const interviewerName = (await core.employeeNames([employeeId])).get(employeeId) ?? '';
    return { interview, interviewerName, ...(card ? await cardView(actor, interview, card) : { scorecard: null, items: [], questions: [], coverage: null, canEdit: false, canScore: false, canReopen: false }) };
  }

  // F07.1, BR-REC-09, 10. Trước giờ phỏng vấn chỉ sửa được câu hỏi; từ giờ bắt đầu mới chấm điểm và nộp.
  async function saveScorecard(actor: Actor, interviewId: number, input: ScoreInput) {
    const employeeId = employeeIdOf(actor);
    const interview = (await repo.findInterview(interviewId)) ?? notFound('Vòng phỏng vấn');
    const card = (await repo.findScorecard(interviewId, employeeId)) ?? fail('VALIDATION', 'HR chưa giao phiếu đánh giá phỏng vấn vòng này cho bạn.');
    if (card.status === 'SUBMITTED') fail('VALIDATION', 'Phiếu đã nộp và bị khóa. Mở lại phiếu để sửa.');
    if (interview.status !== 'SCHEDULED') fail('VALIDATION', 'Vòng phỏng vấn đã có kết quả, phiếu bị khóa.');
    const scoring = input.submit || Boolean(input.comment || input.recommendation) || input.items.some((i) => i.score !== null || i.unrated) || Boolean(input.questions?.some((q) => q.answer));
    if (scoring && !hasHappened(interview)) fail('VALIDATION', 'Chỉ chấm điểm sau khi đến giờ bắt đầu vòng phỏng vấn. Trước đó bạn có thể sửa câu hỏi.');
    const items = (await repo.scorecardItems(card.id)).map((item) => {
      const given = input.items.find((i) => i.id === item.id);
      const unrated = given?.unrated ?? false;
      return { ...item, unrated, score: unrated ? null : (given?.score ?? null), note: given?.note ?? null };
    });
    if (input.submit) {
      const problem = scorecardProblem(items, input.comment, input.recommendation);
      if (problem) fail('VALIDATION', problem);
    }
    const old = await repo.scorecardQuestions(card.id);
    const status = input.submit ? scorecardMachine.next(card.status, 'SUBMIT') : card.status;
    await tx(async () => {
      for (const i of items) await repo.updateScorecardItem(i.id, card.id, { score: i.score, unrated: i.unrated, note: i.note });
      if (input.questions) {
        await repo.replaceScorecardQuestions(
          card.id,
          input.questions.map(({ id, ...q }) => ({ ...q, source: old.find((o) => o.id === id)?.source ?? 'INTERVIEWER' })),
        );
      }
      await repo.updateScorecard(card.id, { comment: input.comment, recommendation: input.recommendation, status, score: input.submit ? scorecardScore(items) : null, submittedAt: input.submit ? nowStr() : null });
      if (input.submit) {
        await audit(actor, 'Nộp phiếu đánh giá phỏng vấn', 'rec.evaluation', card.id);
        await events.emit('rec.scorecard.changed', { applicationId: interview.applicationId });
        await notifyOwner(interview.applicationId);
        if (!(await missingCards(interviewId)).length) await askHeadToConclude(interview);
      }
    });
    return myScorecard(actor, interviewId);
  }

  // Chốt 17/12/2026: đủ phiếu thì nhắc trưởng phòng đang tuyển chốt kết quả vòng.
  async function askHeadToConclude(interview: RecInterview) {
    const application = (await repo.findApplication(interview.applicationId))!;
    const head = await core.departmentHead((await repo.findJob(application.jobId))!.departmentId);
    if (head) await notifier.toEmployees([head], () => ({ code: 'NTF-REC-12', title: t('Đã đủ phiếu, chờ chốt kết quả: {name}', { name: interview.name }), link: `/tuyen-dung/ho-so/${application.id}` }));
  }

  async function notifyOwner(applicationId: number) {
    const application = await repo.findApplication(applicationId);
    const job = application ? await repo.findJob(application.jobId) : undefined;
    const notice = () => ({ code: 'NTF-REC-05', title: t('Có phiếu đánh giá phỏng vấn mới được nộp'), link: `/tuyen-dung/ho-so/${applicationId}` });
    if (job?.ownerId) await notifier.toEmployees([job.ownerId], notice);
    else await notifier.toRole('HR', notice);
  }

  // F07.2. Chốt 13/12/2026: người phỏng vấn tự mở lại phiếu của mình khi vòng chưa có kết quả;
  // vòng đã chốt thì chỉ HR mở lại, kết quả vòng quay về chờ chốt lại. Mọi lần mở lại đều ghi lý do.
  async function reopenScorecard(actor: Actor, id: number, reason: string) {
    const card = (await repo.scorecardById(id)) ?? notFound('Phiếu đánh giá phỏng vấn');
    const interview = (await repo.findInterview(card.interviewId))!;
    const hr = has(actor, 'rec.interview', 'update');
    if (interview.status === 'DONE' && !hr) fail('VALIDATION', 'Vòng đã chốt kết quả, chỉ HR mở lại được phiếu.');
    if (!['SCHEDULED', 'DONE'].includes(interview.status)) fail('VALIDATION', 'Vòng đã hủy hoặc ứng viên vắng, không mở lại được phiếu.');
    if (card.employeeId !== actor.employeeId && !hr) forbidden();
    const status = scorecardMachine.next(card.status, 'REOPEN');
    const roundReopened = interview.status === 'DONE';
    await tx(async () => {
      await repo.setScorecardStatus(id, status);
      await repo.updateScorecard(id, { score: null });
      if (roundReopened) {
        await repo.updateInterview(interview.id, { status: interviewMachine.next(interview.status, 'REOPEN'), result: null, forceReason: null });
        await refreshOutcome(interview.applicationId);
      }
      await audit(actor, 'Mở lại phiếu đánh giá phỏng vấn', 'rec.evaluation', id, null, { reason, roundReopened });
      if (card.employeeId !== actor.employeeId) await notifier.toEmployees([card.employeeId], () => ({ code: 'NTF-REC-09', title: t('Phiếu đánh giá phỏng vấn được mở lại: {name}', { name: interview.name }), body: reason, link: '/tuyen-dung/phong-van' }));
      await events.emit('rec.scorecard.changed', { applicationId: interview.applicationId });
    });
  }

  // F07.3: điểm phỏng vấn lấy theo vòng gần nhất có kết quả (BR-REC-10).
  // Chốt 13/12/2026: người còn phiếu chưa nộp ở hồ sơ này chỉ thấy phiếu của mình, không thấy điểm.
  async function summary(actor: Actor, applicationId: number) {
    if (!seesEverything(actor) && !hasRole(actor, 'MANAGER')) forbidden();
    if (!(await candidates.canSee(actor, applicationId))) forbidden();
    const blind = await candidates.isBlind(actor, applicationId);
    const cards = await repo.scorecardsOfApplication(applicationId);
    const shown = cards.filter((c) => c.scorecard.status === 'SUBMITTED' && (!blind || c.scorecard.employeeId === actor.employeeId));
    const detailed = await Promise.all(
      shown.map(async (c) => {
        const items = await repo.scorecardItems(c.scorecard.id);
        return { ...c, items, questions: await repo.scorecardQuestions(c.scorecard.id), coverage: scorecardCoverage(items) };
      }),
    );
    // Trạng thái phiếu của từng người phỏng vấn theo vòng, để HR biết ai chưa nộp.
    const rounds = await Promise.all(
      (await repo.interviewsOf(applicationId)).map(async (i) => {
        const ids = await repo.interviewerIds(i.id);
        const names = await core.employeeNames(ids);
        return { interviewId: i.id, cards: ids.map((id) => ({ employeeId: id, name: names.get(id) ?? '', scorecardId: cards.find((c) => c.scorecard.interviewId === i.id && c.scorecard.employeeId === id)?.scorecard.id ?? null, status: cards.find((c) => c.scorecard.interviewId === i.id && c.scorecard.employeeId === id)?.scorecard.status ?? null })) };
      }),
    );
    return {
      blind,
      cards: detailed,
      rounds,
      interviewScore: blind ? null : interviewScore(await repo.doneRoundScores([applicationId])),
      requiredWarning: !blind && detailed.some((c) => failsRequired(c.items)),
    };
  }

  // NTF-REC-06.
  async function runOverdueCheck() {
    for (const interview of await repo.overdueScorecardInterviews(addMinutes(nowStr(), -setting<number>('rec.scorecard_hours') * 60))) {
      const missing = (await repo.scorecardsOfInterview(interview.id)).filter((c) => c.status === 'DRAFT').map((c) => c.employeeId);
      if (missing.length) await notifier.toEmployees(missing, () => ({ code: 'NTF-REC-06', title: t('Phiếu đánh giá phỏng vấn quá hạn: {name}', { name: interview.name }), link: '/tuyen-dung/phong-van', email: true }));
    }
  }

  return {
    // Phiếu đánh giá đã tới giờ phỏng vấn mà người này chưa nộp (HOME-02, tool get_my_interviews).
    pendingScorecards: (employeeId: number) => repo.pendingScorecardsOf(employeeId, nowStr()),
    assignScorecards,
    appendQuestions,
    myScorecard,
    saveScorecard,
    reopenScorecard,
    summary,
    runOverdueCheck,
  };
}
