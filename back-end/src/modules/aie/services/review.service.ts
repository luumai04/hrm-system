import { t } from '../../../shared/i18n/index.ts';
import type { Actor } from '../../../shared/actor.ts';
import { buildWorkbook } from '../../../shared/adapters/spreadsheet.ts';
import { audit } from '../../../shared/audit.ts';
import { nowStr } from '../../../shared/clock.ts';
import { tx } from '../../../shared/db.ts';
import { fail, forbidden, notFound } from '../../../shared/errors.ts';
import { has, seesEverything } from '../../core/index.ts';
import type { RecApi } from '../../rec/index.ts';
import { STAGE_LABELS as STAGE_TEXT } from '../../rec/models/policy.ts';
import * as repo from '../models/aie.repo.ts';
import { EVALUATION_ERRORS, STATUS_LABELS, coverage, evaluationMachine, explain, maskPersonal, MET_LEVELS, qualityStats, rankRows, requiredScore, requiredWarnings, totalScore, type MatchLevel, type ScoreMap } from '../models/policy.ts';
import type { AieEvaluation, AieResult } from '../models/schema.ts';

export const REFERENCE_NOTE = 'Kết quả AI chỉ mang tính tham khảo'; // BR-AIE-12

const NOT_RANKED = ['REJECTED', 'WITHDRAWN', 'ANONYMIZED'];
const HAS_RESULT = ['REVIEW', 'CONFIRMED'];

const MIN_CRITERION_SAMPLES = 5; // AC-06.9: ít mẫu quá thì tỷ lệ không có ý nghĩa.

const LEVEL_TEXT: Record<MatchLevel, string> = { EXCEEDS: 'Vượt yêu cầu', MEETS: 'Đạt', PARTIAL: 'Đạt một phần', NOT_MET: 'Chưa đạt', UNKNOWN: 'Không rõ' };
const EDUCATION_TEXT: Record<string, string> = { HIGH_SCHOOL: 'THPT', VOCATIONAL: 'Trung cấp', COLLEGE: 'Cao đẳng', BACHELOR: 'Đại học', MASTER: 'Thạc sĩ', DOCTOR: 'Tiến sĩ', OTHER: 'Khác' };

export interface TableFilter {
  stage?: string;
  warning?: 'yes' | 'no';
}

const scored = (rows: AieResult[]) => rows.map((r) => ({ name: r.name, weight: r.weight, kind: r.kind, level: r.finalLevel }));

export function createReviewService({ rec, modelProblem }: { rec: RecApi; modelProblem: () => Promise<string | null> }) {
  // BR-AIE-13: Manager chỉ thấy lượt đã xác nhận. Chốt 13/12/2026: người còn phiếu phỏng vấn chưa nộp không thấy kết quả AI của hồ sơ đó.
  const seesEvaluation = (actor: Actor, evaluation: AieEvaluation, blind: Set<number>) => !blind.has(evaluation.applicationId) && (seesEverything(actor) || evaluation.status === 'CONFIRMED');

  async function assertApplication(actor: Actor, applicationId: number) {
    if (!(await rec.canSeeApplication(actor, applicationId))) forbidden();
  }

  // F05.1, BR-AIE-11.
  async function ranking(actor: Actor, jobId: number) {
    await rec.assertJobVisible(actor, jobId);
    const applications = (await rec.applicationsOfJob(jobId)).filter((a) => !NOT_RANKED.includes(a.stage));
    const blind = await rec.blindIds(actor);
    const evaluations = (await repo.currentOfJob(jobId)).filter((e) => seesEvaluation(actor, e, blind));
    const results = await repo.resultsOfMany(evaluations.map((e) => e.id));
    // AC-01.13: bản sau cùng ghi đè bản trước, vì cùng một CV có thể được đọc bằng nhiều mô hình.
    const summaries = new Map((await repo.documentsOfCvs(evaluations.map((e) => e.cvId))).map((d) => [d.cvId, d.profileSummary]));
    const full = seesEverything(actor);
    const rows = applications.map((application) => {
      const evaluation = evaluations.find((e) => e.applicationId === application.id);
      const own = results.filter((r) => r.evaluationId === evaluation?.id);
      const done = evaluation && HAS_RESULT.includes(evaluation.status);
      const covered = done ? coverage(scored(own)) : null;
      return {
        // Bảng tổng hợp: mức từng tiêu chí và thông tin hồ sơ, so sánh ngay trên bảng (chốt 13/12/2026).
        levels: done ? Object.fromEntries(own.map((r) => [r.name, r.finalLevel])) : {},
        // Lý do và câu trích của từng tiêu chí, hiện khi HR chạm vào mức trong bảng.
        notes: done ? Object.fromEntries(own.map((r) => [r.name, { reason: r.adjustReason ? `HR: ${r.adjustReason}` : r.reason, evidence: r.evidence }])) : {},
        known: covered?.known ?? null,
        needsCheck: covered?.needsCheck ?? false,
        yearsExperience: application.yearsExperience,
        educationLevel: application.educationLevel,
        school: application.school,
        major: application.major,
        currentCompany: application.currentCompany,
        currentTitle: application.currentTitle,
        availableDate: application.availableDate,
        expectedSalary: full ? application.expectedSalary : null,
        source: full ? application.source : null,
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

  // Bảng tổng hợp ứng viên của một vị trí: cột tiêu chí theo bộ tiêu chí hiện hành, thêm tiêu chí chỉ còn trong kết quả cũ.
  async function table(actor: Actor, jobId: number, filter: TableFilter = {}) {
    const rows = (await ranking(actor, jobId)).filter((r) => (!filter.stage || r.stage === filter.stage) && (!filter.warning || (filter.warning === 'yes') === r.warnings.length > 0));
    const current = (await rec.criteriaOf(jobId)).filter((c) => !c.interviewOnly).map((c) => c.name);
    const old = [...new Set(rows.flatMap((r) => Object.keys(r.levels)))].filter((name) => !current.includes(name));
    return { criteria: [...current, ...old], rows };
  }

  async function exportExcel(actor: Actor, jobId: number, filter: TableFilter) {
    const { criteria, rows } = await table(actor, jobId, filter);
    const header = [t('Hạng'), t('Họ tên'), t('Giai đoạn'), t('Trạng thái AI'), t('Điểm AI'), t('Tiêu chí đạt'), t('Có dữ liệu'), t('Cần xác minh'), ...criteria, t('Kinh nghiệm (năm)'), t('Trình độ'), t('Trường'), t('Chuyên ngành'), t('Công ty hiện tại'), t('Chức danh hiện tại'), t('Lương mong muốn'), t('Ngày có thể đi làm'), t('Nguồn'), t('Cảnh báo')];
    return buildWorkbook(
      t('Tổng hợp ứng viên'),
      header,
      rows.map((r) => [
        r.rank,
        r.fullName,
        t(STAGE_TEXT[r.stage] ?? r.stage),
        r.status ? t(STATUS_LABELS[r.status as keyof typeof STATUS_LABELS]) : null,
        r.score,
        r.total ? `${r.matched}/${r.total}` : null,
        r.total ? `${r.known}/${r.total}` : null,
        r.needsCheck ? t('Có') : null,
        ...criteria.map((name) => (r.levels[name] ? t(LEVEL_TEXT[r.levels[name]]) : null)),
        r.yearsExperience,
        r.educationLevel ? t(EDUCATION_TEXT[r.educationLevel]) : null,
        r.school,
        r.major,
        r.currentCompany,
        r.currentTitle,
        r.expectedSalary,
        r.availableDate,
        r.source,
        r.warnings.join('; '),
      ]),
    );
  }

  // F01.3, F06.1, F07.4. Manager không thấy liên hệ của ứng viên (REC mục 2.3).
  async function detail(actor: Actor, applicationId: number) {
    await assertApplication(actor, applicationId);
    const full = seesEverything(actor);
    const blind = await rec.blindIds(actor);
    const current = blind.has(applicationId) ? undefined : await repo.currentEvaluation(applicationId);
    const evaluation = current && seesEvaluation(actor, current, blind) ? current : null;
    const document = current ? await repo.latestDocument(current.cvId) : undefined;
    const rows = evaluation && HAS_RESULT.includes(evaluation.status) ? await repo.resultsOf(evaluation.id) : [];
    const results = rows.map((row) => ({ ...row, score: (evaluation?.scoreMap as ScoreMap)[row.finalLevel] }));
    const profile = document ? (full ? document.profile : { ...document.profile, fullName: null, email: null, phone: null }) : null;
    const scoringText = evaluation?.scoringText ?? null;
    return {
      note: t(REFERENCE_NOTE),
      canManage: has(actor, 'aie.result', 'update') && !blind.has(applicationId),
      hiddenUntilSubmit: blind.has(applicationId),
      status: full ? (current?.status ?? null) : (evaluation?.status ?? null),
      // Lượt còn chờ mà chưa có mô hình dùng được thì báo lý do, để HR biết mà nhập tay.
      modelProblem: current?.status === 'QUEUED' ? await modelProblem() : null,
      evaluation: evaluation && { ...evaluation, scoreMap: undefined, errorMessage: evaluation.errorCode ? EVALUATION_ERRORS[evaluation.errorCode] : null, scoringText: full || !scoringText ? scoringText : maskPersonal(scoringText, [document?.profile.fullName]) },
      results,
      coverage: results.length ? coverage(scored(rows)) : null,
      explanation: explain(results),
      document: document ? { profileSummary: document.profileSummary, pages: document.pages, pagesRead: document.pagesRead, ocrPages: document.ocrPages, language: document.language, experienceMonths: document.experienceMonths, warning: document.warning, profile } : null,
      history: full ? (await repo.historyOf(applicationId)).map(({ scoringText: _text, scoreMap: _map, summary: _summary, ...run }) => run) : [],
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

  return { ranking, table, exportExcel, detail, adjust, confirm, reopen, quality };
}
