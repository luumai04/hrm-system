import { t } from '../../../shared/i18n/index.ts';
import { chatJson, embed, ModelError } from '../../../shared/adapters/llm.ts';
import type { Actor } from '../../../shared/actor.ts';
import { audit } from '../../../shared/audit.ts';
import { nowStr } from '../../../shared/clock.ts';
import { tx } from '../../../shared/db.ts';
import { fail, forbidden, notFound } from '../../../shared/errors.ts';
import { setting } from '../../../shared/settings.ts';
import { seesEverything } from '../../core/index.ts';
import { criteriaProblem, type RecApi } from '../../rec/index.ts';
import * as aieRepo from '../models/aie.repo.ts';
import * as repo from '../models/talent.repo.ts';
import { cleanReason, cosine, cvCriteria, maskPersonal, numberLines, profileText, requiredWarnings, talentMachine, totalScore } from '../models/policy.ts';
import { decideCriterion, jdText } from '../models/scoring-rules.ts';
import type { AieTalentMatch } from '../models/schema.ts';
import type { ModelService, UsableModel } from './ai-model.service.ts';
import { askModel, currentScoreMap, usableModels } from './model-call.ts';
import type { Pipeline } from './pipeline.service.ts';
import { matchSchema, quickMatchPrompt } from './prompts.ts';
import { REFERENCE_NOTE } from './review.service.ts';

const TOP = 5; // Chủ dự án chốt 18/11/2026.
const MAX_TEXT = 12_000; // AC-04.5: một lần gọi cho cả bộ tiêu chí nên cắt bớt CV dài.
const MSG_JOB = 'Vị trí cần ở trạng thái Đang tuyển và có bộ tiêu chí hợp lệ (tổng trọng số 100%).';

export type TalentService = ReturnType<typeof createTalentService>;

// AIE-04: tìm lại ứng viên đã Loại hoặc Rút ở vị trí khác. Lọc bằng vector (không tốn LLM), chấm nhanh 1 lần gọi LLM mỗi người.
export function createTalentService({ rec, models, pipeline }: { rec: RecApi; models: ModelService; pipeline: Pipeline }) {
  const running = new Set<number>();

  async function openJob(jobId: number) {
    const job = (await rec.findJob(jobId)) ?? notFound('Vị trí');
    if (job.status !== 'OPEN' || criteriaProblem(await rec.criteriaOf(jobId))) fail('VALIDATION', MSG_JOB);
    return job;
  }

  // Vector hồ sơ có từ AC-01.9; hồ sơ trích xuất trước khi có cột này thì tính bù ngay lúc tìm.
  async function documentVector(cvId: number, embedding: UsableModel, signal: AbortSignal) {
    const doc = await aieRepo.latestDocument(cvId);
    if (!doc) return null;
    if (doc.embedding) return doc.embedding;
    const text = profileText(doc.profile);
    if (!text) return null;
    const [vector] = await embed(embedding, [text], signal);
    await aieRepo.updateDocument(doc.id, { embedding: vector });
    return vector;
  }

  // AC-04.1–04.4, 04.9. Chỉ ghi các dòng cần chấm; chấm nhanh chạy nền trong worker.
  async function search(actor: Actor, jobId: number) {
    if (!seesEverything(actor)) forbidden();
    const job = await openJob(jobId);
    const { llm, embedding } = await usableModels(models);
    const signal = AbortSignal.timeout(setting<number>('aie.timeout_seconds') * 1000);
    const { embedding: jobVector } = await pipeline.jobAnalysis(job, llm, embedding, signal);
    if (!jobVector) fail('VALIDATION', 'Chưa tạo được vector cho JD. Hãy kiểm tra mô hình embedding.');

    const existing = new Map((await repo.matchesOfJob(jobId)).map((m) => [m.candidateId, m]));
    let noDocument = 0;
    const ranked = [];
    for (const person of await rec.talentPool(jobId)) {
      const old = existing.get(person.candidateId);
      if (old && old.status !== 'SUGGESTED') continue;
      const vector = await documentVector(person.cvId, embedding, signal);
      const similarity = vector ? cosine(jobVector!, vector) : null;
      if (similarity === null) noDocument += 1;
      else ranked.push({ ...person, similarity: Math.round(similarity * 10_000) / 10_000 });
    }
    const top = ranked.toSorted((a, b) => b.similarity - a.similarity).slice(0, TOP);

    const queued = await tx(async () => {
      // Gợi ý cũ không còn trong top thì bỏ, để danh sách luôn là 5 người gần nhất cộng những người HR đã xử lý.
      await repo.deleteMatches([...existing.values()].filter((m) => m.status === 'SUGGESTED' && !top.some((t) => t.candidateId === m.candidateId)).map((m) => m.id));
      let count = 0;
      for (const person of top) {
        const old = existing.get(person.candidateId);
        const fresh = { sourceApplicationId: person.sourceApplicationId, criteriaVersion: job.criteriaVersion, similarity: person.similarity };
        if (!old) await repo.insertMatch({ jobId, candidateId: person.candidateId, ...fresh });
        else if (old.criteriaVersion !== job.criteriaVersion || old.errorCode || old.sourceApplicationId !== person.sourceApplicationId) {
          await repo.updateMatch(old.id, { ...fresh, score: null, matched: [], warnings: [], errorCode: null, attempts: 0 });
        } else {
          await repo.updateMatch(old.id, { similarity: person.similarity });
          if (old.score !== null) continue;
        }
        count += 1;
      }
      await audit(actor, 'Tìm ứng viên trong kho hồ sơ', 'aie.talent', jobId, null, { suggested: top.length, queued: count });
      return count;
    });
    return { queued, suggested: top.length, skipped: { noDocument } };
  }

  // AC-04.5, 04.6: cùng quy tắc với chấm thường (bằng chứng, số năm kinh nghiệm, bảng điểm), chỉ khác là một lần gọi.
  async function score(row: AieTalentMatch, llm: UsableModel, external: boolean) {
    const all = await rec.criteriaOf(row.jobId);
    const criteria = cvCriteria(all);
    const cv = await rec.currentCv(row.sourceApplicationId);
    const doc = cv ? await aieRepo.latestDocument(cv.id) : undefined;
    if (!doc || criteriaProblem(all)) return repo.finishIfPending(row.id, { errorCode: doc ? 'MSG-AIE-03' : 'MSG-AIE-01', attempts: row.attempts + 1 });
    const masked = setting<boolean>('aie.anonymize') || external ? maskPersonal(doc.text, [doc.profile.fullName]) : doc.text;
    const cvLines = numberLines(masked.slice(0, MAX_TEXT));
    // Thiếu tiêu chí nào thì gọi lại, hết lượt thì báo lỗi; không chấm 0 điểm cho người mô hình chưa chấm xong.
    const reply = await askModel(async (signal) => {
      const result = await chatJson(llm, quickMatchPrompt(criteria, cvLines.text, doc.profile.experience), matchSchema, signal);
      if (criteria.some((_, i) => !result.criteria.some((d) => d.number === i + 1))) throw new ModelError('SCHEMA', 'Mô hình trả thiếu tiêu chí');
      return result;
    }).catch(() => null);
    if (!reply) return repo.finishIfPending(row.id, { errorCode: 'MSG-AIE-04', attempts: row.attempts + 1 });

    const month = nowStr().slice(0, 7);
    const job = await rec.findJob(row.jobId);
    const jd = job ? jdText(job) : '';
    const matched = criteria.map((c, i) => {
      const decision = reply.criteria.find((d) => d.number === i + 1)!;
      const { level, reason } = decideCriterion(c, decision, { lines: cvLines.lines, experience: doc.profile.experience, month, jd });
      return { name: c.name, kind: c.kind, weight: c.weight, level, reason: cleanReason(maskPersonal(reason, [doc.profile.fullName])) };
    });
    return repo.finishIfPending(row.id, {
      score: totalScore(matched, currentScoreMap()),
      warnings: requiredWarnings(matched),
      matched: matched.map(({ name, kind, level, reason }) => ({ name, kind, level, reason })),
      attempts: row.attempts + 1,
    });
  }

  // Worker: mỗi nhịp chấm một dòng, để không lấn các lượt đánh giá CV đang chờ.
  async function tick() {
    if (running.size) return;
    const [row] = await repo.pendingMatches(1);
    if (!row) return;
    const state = await models.usable();
    if (state.problem !== null) return;
    running.add(row.id);
    try {
      await score(row, state.llm, state.llm.external || state.embedding.external);
    } finally {
      running.delete(row.id);
    }
  }

  // Test cần chờ chấm xong mọi dòng.
  async function drain() {
    while ((await repo.pendingMatches(1)).length) await tick();
  }

  // AC-04.8, 04.14: HR, Ban giám đốc; không trả email, SĐT.
  async function list(actor: Actor, jobId: number) {
    if (!seesEverything(actor)) forbidden();
    const job = (await rec.findJob(jobId)) ?? notFound('Vị trí');
    const rows = await repo.matchesOfJob(jobId);
    const items = await Promise.all(
      rows.map(async (m) => {
        const source = await rec.findApplication(m.sourceApplicationId);
        const sourceJob = source ? await rec.findJob(source.jobId) : undefined;
        return {
          id: m.id,
          candidateId: m.candidateId,
          fullName: source?.fullName ?? '',
          sourceJobTitle: sourceJob?.title ?? '',
          endStage: source?.stage ?? null,
          endReason: source?.endReason ?? null,
          endedAt: source?.endedAt ?? null,
          similarity: m.similarity,
          score: m.score,
          matched: m.matched,
          warnings: m.warnings,
          status: m.status,
          stale: m.criteriaVersion < job.criteriaVersion,
          error: m.errorCode,
        };
      }),
    );
    const pending = rows.filter((m) => m.status === 'SUGGESTED' && m.score === null && !m.errorCode).length;
    return {
      note: t(REFERENCE_NOTE),
      state: pending ? ('running' as const) : rows.length ? ('done' as const) : ('idle' as const),
      pending,
      items: items.toSorted((a, b) => (b.score ?? -1) - (a.score ?? -1) || b.similarity - a.similarity),
    };
  }

  // AC-04.10–04.12.
  async function add(actor: Actor, id: number, consent: boolean) {
    if (!consent) fail('VALIDATION', 'Hãy xác nhận ứng viên đã đồng ý ứng tuyển vị trí này.');
    const match = (await repo.findMatch(id)) ?? notFound('Gợi ý');
    const status = talentMachine.next(match.status, 'ADD');
    return tx(async () => {
      const application = await rec.addFromTalent(actor, { candidateId: match.candidateId, sourceApplicationId: match.sourceApplicationId, jobId: match.jobId });
      await repo.updateMatch(id, { status, decidedBy: actor.name });
      return { applicationId: application.id };
    });
  }

  async function dismiss(actor: Actor, id: number) {
    const match = (await repo.findMatch(id)) ?? notFound('Gợi ý');
    await repo.updateMatch(id, { status: talentMachine.next(match.status, 'DISMISS'), decidedBy: actor.name });
    return (await repo.findMatch(id))!;
  }

  // AC-04.13: ứng viên bị ẩn danh thì không còn trong kho.
  async function forget(applicationId: number) {
    const application = await rec.findApplication(applicationId);
    if (application) await repo.deleteOfCandidate(application.candidateId);
  }

  return { search, list, add, dismiss, tick, drain, forget };
}
