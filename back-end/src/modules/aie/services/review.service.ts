import type { Actor } from '../../../shared/actor.ts';
import { audit } from '../../../shared/audit.ts';
import { nowStr } from '../../../shared/clock.ts';
import { tx } from '../../../shared/db.ts';
import { fail, forbidden, notFound } from '../../../shared/errors.ts';
import { has, seesEverything } from '../../core/index.ts';
import type { RecApi } from '../../rec/index.ts';
import * as repo from '../models/aie.repo.ts';
import { EVALUATION_ERRORS, evaluationMachine, explain, maskPersonal, MET_LEVELS, qualityStats, rankRows, requiredScore, requiredWarnings, totalScore, type MatchLevel, type ScoreMap } from '../models/policy.ts';
import type { AieEvaluation, AieResult } from '../models/schema.ts';

export const REFERENCE_NOTE = 'Kết quả AI chỉ mang tính tham khảo'; // BR-AIE-12

const NOT_RANKED = ['REJECTED', 'WITHDRAWN', 'ANONYMIZED'];
const HAS_RESULT = ['REVIEW', 'CONFIRMED'];

const MIN_CRITERION_SAMPLES = 5; // AC-06.9: ít mẫu quá thì tỷ lệ không có ý nghĩa.

const scored = (rows: AieResult[]) => rows.map((r) => ({ name: r.name, weight: r.weight, kind: r.kind, level: r.finalLevel }));

export function createReviewService({ rec }: { rec: RecApi }) {
  // BR-AIE-13: Manager chỉ thấy lượt đã xác nhận.
  const seesEvaluation = (actor: Actor, evaluation: AieEvaluation) => seesEverything(actor) || evaluation.status === 'CONFIRMED';

  async function assertApplication(actor: Actor, applicationId: number) {
    if (!(await rec.canSeeApplication(actor, applicationId))) forbidden();
  }

  // F05.1, BR-AIE-11.
  async function ranking(actor: Actor, jobId: number) {
    await rec.assertJobVisible(actor, jobId);
    const applications = (await rec.applicationsOfJob(jobId)).filter((a) => !NOT_RANKED.includes(a.stage));
    const evaluations = (await repo.currentOfJob(jobId)).filter((e) => seesEvaluation(actor, e));
    const results = await repo.resultsOfMany(evaluations.map((e) => e.id));
    // AC-01.13: bản sau cùng ghi đè bản trước, vì cùng một CV có thể được đọc bằng nhiều mô hình.
    const summaries = new Map((await repo.documentsOfCvs(evaluations.map((e) => e.cvId))).map((d) => [d.cvId, d.profileSummary]));
    const rows = applications.map((application) => {
      const evaluation = evaluations.find((e) => e.applicationId === application.id);
      const own = results.filter((r) => r.evaluationId === evaluation?.id);
      const done = evaluation && HAS_RESULT.includes(evaluation.status);
      return {
        applicationId: application.id,
        fullName: application.fullName,
        stage: application.stage,
        status: evaluation?.status ?? null,
        stale: application.aiStale && seesEverything(actor),
        score: done ? evaluation.finalScore : null,
        matched: done ? own.filter((r) => MET_LEVELS.includes(r.finalLevel)).length : null,
        total: done ? own.length : null,
        warnings: done ? evaluation.warnings : [],
        warningCount: done ? evaluation.warnings.length : 0,
        requiredScore: done ? requiredScore(scored(own), evaluation.scoreMap as ScoreMap) : 0,
        appliedAt: application.createdAt,
        profileSummary: evaluation ? (summaries.get(evaluation.cvId) ?? null) : null,
      };
    });
    return rankRows(rows);
  }

  // F01.3, F06.1, F07.4. Manager không thấy liên hệ của ứng viên (REC mục 2.3).
  async function detail(actor: Actor, applicationId: number) {
    await assertApplication(actor, applicationId);
    const full = seesEverything(actor);
    const current = await repo.currentEvaluation(applicationId);
    const evaluation = current && seesEvaluation(actor, current) ? current : null;
    const document = current ? await repo.latestDocument(current.cvId) : undefined;
    const rows = evaluation && HAS_RESULT.includes(evaluation.status) ? await repo.resultsOf(evaluation.id) : [];
    const results = rows.map((row) => ({ ...row, score: (evaluation?.scoreMap as ScoreMap)[row.finalLevel] }));
    const profile = document ? (full ? document.profile : { ...document.profile, fullName: null, email: null, phone: null }) : null;
    const scoringText = evaluation?.scoringText ?? null;
    return {
      note: REFERENCE_NOTE,
      canManage: has(actor, 'aie.result', 'update'),
      status: full ? (current?.status ?? null) : (evaluation?.status ?? null),
      evaluation: evaluation && { ...evaluation, scoreMap: undefined, errorMessage: evaluation.errorCode ? EVALUATION_ERRORS[evaluation.errorCode] : null, scoringText: full || !scoringText ? scoringText : maskPersonal(scoringText, document?.profile.fullName ?? null) },
      results,
      explanation: explain(results),
      document: document ? { profileSummary: document.profileSummary, pages: document.pages, pagesRead: document.pagesRead, ocrPages: document.ocrPages, language: document.language, experienceMonths: document.experienceMonths, warning: document.warning, profile } : null,
      history: full ? (await repo.historyOf(applicationId)).map(({ scoringText: _text, scoreMap: _map, summary: _summary, ...run }) => run) : [],
    };
  }

  // F05.2.
  async function compare(actor: Actor, applicationIds: number[]) {
    if (applicationIds.length < 2 || applicationIds.length > 4) fail('VALIDATION', 'Chọn từ 2 đến 4 ứng viên để so sánh.');
    if (!seesEverything(actor)) forbidden();
    const columns = await Promise.all(
      applicationIds.map(async (id) => {
        await assertApplication(actor, id);
        const application = (await rec.findApplication(id)) ?? notFound('Hồ sơ');
        const current = await repo.currentEvaluation(id);
        const done = current && HAS_RESULT.includes(current.status);
        return { applicationId: id, jobId: application.jobId, fullName: application.fullName, score: done ? current.finalScore : null, warnings: done ? current.warnings : [], scoreMap: done ? current.scoreMap : null, results: done ? await repo.resultsOf(current.id) : [] };
      }),
    );
    if (new Set(columns.map((c) => c.jobId)).size > 1) fail('VALIDATION', 'Chỉ so sánh ứng viên trong cùng một vị trí.');
    const names = [...new Set(columns.flatMap((c) => c.results.map((r) => r.name)))];
    return {
      candidates: columns.map(({ applicationId, fullName, score, warnings }) => ({ applicationId, fullName, score, warnings })),
      criteria: names.map((name) => ({
        name,
        cells: columns.map((c) => {
          const result = c.results.find((r) => r.name === name);
          return result && c.scoreMap ? { level: result.finalLevel, score: c.scoreMap[result.finalLevel] } : null;
        }),
      })),
    };
  }

  // Điểm tính lại rồi đồng bộ sang REC để pipeline sắp xếp đúng (F07.1).
  async function refreshScore(evaluation: AieEvaluation) {
    const rows = scored(await repo.resultsOf(evaluation.id));
    const finalScore = totalScore(rows, evaluation.scoreMap as ScoreMap);
    await repo.updateEvaluation(evaluation.id, { finalScore, warnings: requiredWarnings(rows) });
    await rec.saveAiResult(evaluation.applicationId, { aiScore: finalScore });
  }

  async function adjust(actor: Actor, resultId: number, level: MatchLevel, reason: string | undefined) {
    const result = (await repo.findResult(resultId)) ?? notFound('Kết quả tiêu chí');
    const evaluation = (await repo.findEvaluation(result.evaluationId)) ?? notFound('Lượt đánh giá');
    await assertApplication(actor, evaluation.applicationId);
    if (evaluation.status !== 'REVIEW') fail('VALIDATION', 'Chỉ điều chỉnh được lượt đang chờ HR xem.');
    if (!reason?.trim()) fail('MSG-AIE-05', 'Vui lòng nhập lý do điều chỉnh.');
    return tx(async () => {
      await repo.updateResult(resultId, { finalLevel: level, adjustedBy: actor.name, adjustedAt: nowStr(), adjustReason: reason });
      await refreshScore(evaluation);
      await audit(actor, 'Điều chỉnh mức đáp ứng', 'aie.result', resultId, result.finalLevel, { level, reason });
      return repo.findEvaluation(evaluation.id);
    });
  }

  async function confirm(actor: Actor, evaluationId: number) {
    const evaluation = (await repo.findEvaluation(evaluationId)) ?? notFound('Lượt đánh giá');
    await assertApplication(actor, evaluation.applicationId);
    const status = evaluationMachine.next(evaluation.status, 'CONFIRM');
    return tx(async () => {
      await repo.updateEvaluation(evaluationId, { status, confirmedAt: nowStr(), confirmedBy: actor.name });
      await rec.saveAiResult(evaluation.applicationId, { aiConfirmed: true });
      await audit(actor, 'Xác nhận kết quả AI', 'aie.evaluation', evaluationId, evaluation.status, status);
      return repo.findEvaluation(evaluationId);
    });
  }

  async function reopen(actor: Actor, evaluationId: number, reason: string) {
    const evaluation = (await repo.findEvaluation(evaluationId)) ?? notFound('Lượt đánh giá');
    await assertApplication(actor, evaluation.applicationId);
    const status = evaluationMachine.next(evaluation.status, 'REOPEN');
    return tx(async () => {
      await repo.updateEvaluation(evaluationId, { status, confirmedAt: null, confirmedBy: null });
      await rec.saveAiResult(evaluation.applicationId, { aiConfirmed: false });
      await audit(actor, 'Mở lại kết quả AI', 'aie.evaluation', evaluationId, evaluation.status, { status, reason });
      return repo.findEvaluation(evaluationId);
    });
  }

  // AC-06.8, 06.9: báo cáo Chất lượng AI cho HR, Ban giám đốc.
  async function quality(actor: Actor, filter: { jobId: number | null; from: string | null; to: string | null }) {
    if (!seesEverything(actor)) forbidden();
    const rows = await repo.qualityRows(filter);
    const byJob = await Promise.all(
      [...Map.groupBy(rows, (r) => r.jobId)].map(async ([jobId, list]) => ({ jobId, title: (await rec.findJob(jobId))?.title ?? '', ...qualityStats(list) })),
    );
    const byCriterion = [...Map.groupBy(rows, (r) => r.name)]
      .map(([name, list]) => ({ name, ...qualityStats(list) }))
      .filter((c) => c.total >= MIN_CRITERION_SAMPLES)
      .toSorted((a, b) => b.adjustedRate - a.adjustedRate || b.total - a.total);
    return { ...qualityStats(rows), byJob: byJob.toSorted((a, b) => b.total - a.total), byCriterion };
  }

  return { ranking, detail, compare, adjust, confirm, reopen, quality };
}
