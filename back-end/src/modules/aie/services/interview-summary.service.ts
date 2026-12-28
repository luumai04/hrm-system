import { t } from '../../../shared/i18n/index.ts';
import { chatJson } from '../../../shared/adapters/llm.ts';
import type { Actor } from '../../../shared/actor.ts';
import { audit } from '../../../shared/audit.ts';
import { tx } from '../../../shared/db.ts';
import { fail, forbidden, notFound } from '../../../shared/errors.ts';
import { seesEverything } from '../../core/index.ts';
import type { RecApi } from '../../rec/index.ts';
import * as aieRepo from '../models/aie.repo.ts';
import * as repo from '../models/summary.repo.ts';
import { average1, divergences, maskPersonal, type ScoreMap } from '../models/policy.ts';
import type { ModelService } from './ai-model.service.ts';
import { askModel, modelFailed, usableModels } from './model-call.ts';
import { interviewSummaryPrompt, summarySchema } from './prompts.ts';
import { REFERENCE_NOTE } from './review.service.ts';

const HAS_RESULT = ['REVIEW', 'CONFIRMED'];
const LABELS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

type Cards = Awaited<ReturnType<RecApi['submittedScorecards']>>;

export type InterviewSummaryService = ReturnType<typeof createInterviewSummaryService>;

// AIE-05: lệch điểm, đếm đề xuất, so với AI đều do code tính; mô hình chỉ viết đoạn tóm tắt.
export function createInterviewSummaryService({ rec, models }: { rec: RecApi; models: ModelService }) {
  // Interviewer không được thấy phiếu người khác, Manager không có trong AIE-05 (AC-05.8).
  async function context(actor: Actor, applicationId: number, interviewId: number | null) {
    if (!seesEverything(actor) || !(await rec.canSeeApplication(actor, applicationId))) forbidden();
    const application = (await rec.findApplication(applicationId)) ?? notFound('Hồ sơ');
    if (interviewId !== null && (await rec.findInterview(interviewId))?.applicationId !== applicationId) fail('VALIDATION', 'Vòng phỏng vấn không thuộc hồ sơ này.');
    return { application, cards: await rec.submittedScorecards(applicationId, interviewId) };
  }

  // AC-05.7: ghép kết quả AI chấm CV với điểm phỏng vấn theo tên tiêu chí.
  async function comparison(applicationId: number, cards: Cards) {
    const evaluation = await aieRepo.currentEvaluation(applicationId);
    if (!evaluation || !HAS_RESULT.includes(evaluation.status)) return null;
    const results = await aieRepo.resultsOf(evaluation.id);
    const scoreMap = evaluation.scoreMap as ScoreMap;
    const items = cards.flatMap((c) => c.items);
    const names = [...new Set([...results.map((r) => r.name), ...items.map((i) => i.criterionName)])];
    return names.map((name) => {
      const result = results.find((r) => r.name === name);
      const scores = items.filter((i) => i.criterionName === name).map((i) => i.score);
      return {
        criterionName: name,
        weight: result?.weight ?? items.find((i) => i.criterionName === name)!.weight,
        ai: result ? { level: result.finalLevel, score: scoreMap[result.finalLevel] } : null,
        interview: scores.length ? { average: average1(scores)!, count: scores.length } : null,
      };
    });
  }

  // Chốt 13/12/2026: người còn phiếu chưa nộp ở hồ sơ này chưa xem tổng hợp phiếu của người khác.
  async function get(actor: Actor, applicationId: number, interviewId: number | null) {
    const { cards } = await context(actor, applicationId, interviewId);
    if (await rec.isBlind(actor, applicationId)) return { note: t(REFERENCE_NOTE), blind: true, available: 0, summary: null, comparison: null };
    return { note: t(REFERENCE_NOTE), blind: false, available: cards.length, summary: (await repo.findSummary(applicationId, interviewId)) ?? null, comparison: await comparison(applicationId, cards) };
  }

  async function generate(actor: Actor, applicationId: number, interviewId: number | null) {
    const { application, cards } = await context(actor, applicationId, interviewId);
    if (await rec.isBlind(actor, applicationId)) fail('VALIDATION', 'Bạn còn phiếu đánh giá phỏng vấn chưa nộp ở hồ sơ này. Nộp phiếu trước khi tổng hợp.');
    if (!cards.length) fail('VALIDATION', 'Chưa có phiếu đã nộp để tổng hợp.');
    const { llm } = await usableModels(models);
    const labelled = cards.map((c, i) => ({ ...c, label: LABELS[i % LABELS.length] }));
    const reply = await askModel((signal) => chatJson(llm, interviewSummaryPrompt(labelled), summarySchema, signal)).catch(modelFailed);
    const recommendations: Record<string, number> = { PASS: 0, FAIL: 0, CONSIDER: 0 };
    for (const c of cards) if (c.recommendation) recommendations[c.recommendation] += 1;
    const evaluation = await aieRepo.currentEvaluation(applicationId);
    await tx(async () => {
      await repo.replaceSummary({
        applicationId,
        interviewId,
        summary: maskPersonal(reply.summary.trim(), [application.fullName]),
        divergences: divergences(cards.map((c) => ({ interviewer: c.interviewer, items: c.items }))),
        recommendations,
        evaluationId: evaluation && HAS_RESULT.includes(evaluation.status) ? evaluation.id : null,
        scorecardCount: cards.length,
        llmModel: llm.name,
      });
      await audit(actor, 'Tổng hợp phiếu đánh giá phỏng vấn', 'aie.interview_summary', applicationId, null, { interviewId, scorecards: cards.length });
    });
    return get(actor, applicationId, interviewId);
  }

  return { get, generate, markStale: repo.markStale };
}
