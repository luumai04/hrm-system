import { t } from '../../../shared/i18n/index.ts';
import { chatJson } from '../../../shared/adapters/llm.ts';
import type { Actor } from '../../../shared/actor.ts';
import { audit } from '../../../shared/audit.ts';
import { tx } from '../../../shared/db.ts';
import { fail, forbidden, notFound } from '../../../shared/errors.ts';
import { has, seesEverything } from '../../core/index.ts';
import type { RecApi } from '../../rec/index.ts';
import * as aieRepo from '../models/aie.repo.ts';
import * as repo from '../models/question.repo.ts';
import { cleanQuestions, maskPersonal, QUESTION_LEVELS, questionMachine, questionTargets, withoutContacts, type QuestionReason } from '../models/policy.ts';
import type { AieEvaluation, AieQuestion } from '../models/schema.ts';
import type { ModelService } from './ai-model.service.ts';
import { askModel, modelFailed, usableModels } from './model-call.ts';
import { questionsPrompt, questionsSchema } from './prompts.ts';
import { REFERENCE_NOTE } from './review.service.ts';

const MAX_CRITERIA = 10; // AC-03.2
const PER_CRITERION = 2; // AC-03.1
const PER_ROUND = 10; // AC-03.7
const OPEN_STAGES = ['NEW', 'SCREENING', 'INTERVIEW', 'OFFER'];
const HAS_RESULT = ['REVIEW', 'CONFIRMED'];

export interface QuestionInput {
  question: string;
  expected: string | null;
}

export type QuestionService = ReturnType<typeof createQuestionService>;

// AIE-03: câu hỏi xác minh cho tiêu chí chưa đạt. HR chọn và gán vào vòng; interviewer chỉ thấy câu hỏi (chủ dự án chốt 18/11/2026).
export function createQuestionService({ rec, models }: { rec: RecApi; models: ModelService }) {
  async function context(actor: Actor, applicationId: number) {
    if (!seesEverything(actor) || !(await rec.canSeeApplication(actor, applicationId))) forbidden();
    const application = (await rec.findApplication(applicationId)) ?? notFound('Hồ sơ');
    return { application, evaluation: await aieRepo.currentEvaluation(applicationId) };
  }

  function blockedReason(stage: string, evaluation: AieEvaluation | undefined) {
    if (!OPEN_STAGES.includes(stage)) return t('Chỉ gợi ý câu hỏi cho hồ sơ đang trong quy trình tuyển.');
    if (!evaluation || !HAS_RESULT.includes(evaluation.status)) return t('Chưa có kết quả đánh giá AI để gợi ý câu hỏi.');
    return null;
  }

  // Lượt bị thay thế thì câu gợi ý cũ ẩn đi, câu đã chọn vào vòng vẫn giữ (AC-03.9).
  async function list(actor: Actor, applicationId: number) {
    const { application, evaluation } = await context(actor, applicationId);
    const interviews = await rec.interviewsOf(applicationId);
    const rows = (await repo.questionsOf(applicationId)).filter((q) => q.status === 'SELECTED' || q.evaluationId === evaluation?.id);
    const blocked = blockedReason(application.stage, evaluation);
    return {
      note: t(REFERENCE_NOTE),
      canSuggest: !blocked && has(actor, 'aie.result', 'update'),
      blockedReason: blocked,
      interviews: interviews.filter((i) => i.status === 'SCHEDULED').map(({ id, round, name, startAt }) => ({ id, round, name, startAt })),
      items: rows.map((q) => ({ ...q, round: interviews.find((i) => i.id === q.interviewId)?.round ?? null })),
    };
  }

  async function assertRound(applicationId: number, interviewId: number) {
    const interview = (await rec.findInterview(interviewId)) ?? notFound('Vòng phỏng vấn');
    if (interview.applicationId !== applicationId) fail('VALIDATION', 'Vòng phỏng vấn không thuộc hồ sơ này.');
    if (interview.status !== 'SCHEDULED') fail('VALIDATION', 'Chỉ gán câu hỏi vào vòng đang ở trạng thái Đã lên lịch.');
  }

  async function assertRoom(interviewId: number, adding: number) {
    if ((await repo.countSelected(interviewId)) + adding > PER_ROUND) fail('VALIDATION', t('Mỗi vòng tối đa {PER_ROUND} câu hỏi. Hãy bỏ bớt câu trước khi thêm.', { PER_ROUND }));
  }

  // Câu đã dùng trong vòng đã phỏng vấn là lịch sử của phiếu, không đổi nữa.
  async function assertEditable(question: AieQuestion) {
    if (question.status === 'DISCARDED') fail('INVALID_STATE', 'Câu hỏi đã bỏ, không sửa được.');
    if (!question.interviewId) return;
    const interview = await rec.findInterview(question.interviewId);
    if (interview && interview.status !== 'SCHEDULED') fail('VALIDATION', 'Câu hỏi đã dùng trong vòng đã phỏng vấn, không thay đổi được.');
  }

  // HR đã giao phiếu cho vòng thì câu chọn thêm vào luôn các phiếu chưa nộp (chốt 13/12/2026).
  const toScorecards = (interviewId: number, rows: AieQuestion[], source: 'AI' | 'HR') =>
    rec.appendQuestions(interviewId, rows.map(({ criterionName, question, expected }) => ({ criterionName, question, expected })), source);

  async function ownQuestion(actor: Actor, id: number) {
    const question = (await repo.findQuestion(id)) ?? notFound('Câu hỏi');
    await context(actor, question.applicationId);
    return question;
  }

  async function assignAll(actor: Actor, applicationId: number, interviewId: number, evaluationId: number | undefined) {
    await assertRound(applicationId, interviewId);
    const room = PER_ROUND - (await repo.countSelected(interviewId));
    const waiting = (await repo.questionsOf(applicationId)).filter((q) => q.status === 'SUGGESTED' && q.evaluationId === evaluationId);
    const picked = waiting.slice(0, Math.max(room, 0));
    for (const q of picked) await repo.updateQuestion(q.id, { status: questionMachine.next(q.status, 'SELECT'), interviewId, decidedBy: actor.name });
    await toScorecards(interviewId, picked, 'AI');
    return { selected: picked.length, skipped: waiting.length - picked.length };
  }

  // AC-03.1–03.6, 03.14. Gọi mô hình trước, chỉ ghi khi mọi tiêu chí đã có câu hỏi.
  async function suggest(actor: Actor, applicationId: number) {
    const { application, evaluation } = await context(actor, applicationId);
    const blocked = blockedReason(application.stage, evaluation);
    if (blocked || !evaluation) return fail('VALIDATION', blocked ?? '');
    const results = await aieRepo.resultsOf(evaluation.id);
    if (!results.some((r) => QUESTION_LEVELS.includes(r.finalLevel))) fail('VALIDATION', 'Mọi tiêu chí đã đạt, không cần câu hỏi xác minh. Bạn vẫn có thể tự thêm câu hỏi.');
    const chosen = new Set((await repo.questionsOf(applicationId)).filter((q) => q.status === 'SELECTED').map((q) => q.criterionName));
    const targets = questionTargets(results.filter((r) => !chosen.has(r.name)), MAX_CRITERIA);
    if (!targets.length) fail('VALIDATION', 'Các tiêu chí chưa đạt đều đã có câu hỏi trong vòng phỏng vấn.');

    const { llm } = await usableModels(models);
    const job = (await rec.findJob(application.jobId)) ?? notFound('Vị trí');
    // Hồ sơ trích xuất của đúng CV đã chấm, bỏ liên hệ; phần chữ tự do vẫn lọc thông tin cá nhân lần nữa.
    const document = await aieRepo.latestDocument(evaluation.cvId);
    const profile = document ? JSON.parse(maskPersonal(JSON.stringify({ ...withoutContacts(document.profile), experienceMonths: document.experienceMonths }), [document.profile.fullName])) : null;
    const criteria = targets.map((r) => ({ name: r.name, groupName: r.groupName, requirement: r.requirement, level: r.finalLevel, reason: r.reason }));
    const reply = await askModel((signal) => chatJson(llm, questionsPrompt(criteria, profile, job.title), questionsSchema, signal)).catch(modelFailed);
    const drafts: Parameters<typeof repo.insertQuestions>[0] = [];
    // BR-AIE-16: câu hỏi gắn với tiêu chí không có trong danh sách bị bỏ.
    for (const r of targets) {
      const own = reply.questions.filter((q) => q.criterionName.trim() === r.name);
      for (const q of cleanQuestions(own, PER_CRITERION)) {
        drafts.push({ evaluationId: evaluation.id, applicationId, resultId: r.id, criterionName: r.name, reason: r.finalLevel as QuestionReason, question: q.question, expected: q.expected || null, llmModel: llm.name });
      }
    }
    if (!drafts.length) fail('VALIDATION', 'AI chưa soạn được câu hỏi nào. Hãy thử lại hoặc tự thêm câu hỏi.');

    const scheduled = (await rec.interviewsOf(applicationId)).filter((i) => i.status === 'SCHEDULED');
    const assigned = await tx(async () => {
      await repo.deleteSuggested(applicationId);
      await repo.insertQuestions(drafts);
      await audit(actor, 'Gợi ý câu hỏi phỏng vấn', 'aie.question', applicationId, null, { count: drafts.length });
      // Có đúng một vòng sắp phỏng vấn thì gán luôn, HR không phải chọn từng câu.
      return scheduled.length === 1 ? { round: scheduled[0].round, ...(await assignAll(actor, applicationId, scheduled[0].id, evaluation.id)) } : null;
    });
    return { created: drafts.length, assigned, ...(await list(actor, applicationId)) };
  }

  async function selectAll(actor: Actor, applicationId: number, interviewId: number) {
    const { evaluation } = await context(actor, applicationId);
    return tx(() => assignAll(actor, applicationId, interviewId, evaluation?.id));
  }

  async function select(actor: Actor, id: number, interviewId: number) {
    const question = await ownQuestion(actor, id);
    const status = questionMachine.next(question.status, 'SELECT');
    await assertEditable(question);
    await assertRound(question.applicationId, interviewId);
    if (question.interviewId !== interviewId) await assertRoom(interviewId, 1);
    await tx(async () => {
      await repo.updateQuestion(id, { status, interviewId, decidedBy: actor.name });
      if (question.interviewId !== interviewId) await toScorecards(interviewId, [question], 'AI');
    });
    return (await repo.findQuestion(id))!;
  }

  async function discard(actor: Actor, id: number) {
    const question = await ownQuestion(actor, id);
    const status = questionMachine.next(question.status, 'DISCARD');
    await assertEditable(question);
    await repo.updateQuestion(id, { status, interviewId: null, decidedBy: actor.name });
    return (await repo.findQuestion(id))!;
  }

  async function update(actor: Actor, id: number, input: QuestionInput) {
    const question = await ownQuestion(actor, id);
    await assertEditable(question);
    await repo.updateQuestion(id, { question: input.question, expected: input.expected });
    return (await repo.findQuestion(id))!;
  }

  // HR tự thêm câu hỏi vào vòng, gắn với một tiêu chí của vị trí để interviewer ghi câu trả lời đúng chỗ.
  async function addManual(actor: Actor, applicationId: number, input: QuestionInput & { interviewId: number; criterionName: string }) {
    const { application, evaluation } = await context(actor, applicationId);
    if (!(await rec.criteriaOf(application.jobId)).some((c) => c.name === input.criterionName)) fail('VALIDATION', 'Hãy chọn một tiêu chí của vị trí.');
    await assertRound(applicationId, input.interviewId);
    await assertRoom(input.interviewId, 1);
    return tx(async () => {
      const [row] = await repo.insertQuestions([
        { evaluationId: evaluation?.id ?? null, applicationId, resultId: null, criterionName: input.criterionName, reason: 'MANUAL', question: input.question, expected: input.expected, interviewId: input.interviewId, status: 'SELECTED', decidedBy: actor.name, llmModel: null },
      ]);
      await toScorecards(input.interviewId, [row], 'HR');
      return row;
    });
  }

  // Cài đặt InterviewQuestionPort của REC: chỉ phần interviewer được thấy (AC-03.10).
  async function forInterview(interviewId: number) {
    return (await repo.selectedOfInterview(interviewId)).map(({ criterionName, question, expected }) => ({ criterionName, question, expected }));
  }

  return { list, suggest, selectAll, select, discard, update, addManual, forInterview };
}
