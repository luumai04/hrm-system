import { createHash } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { readCv, UnreadableFile } from '../../../shared/adapters/cv-reader.ts';
import { chatJson, embed, ModelError, type ModelEndpoint } from '../../../shared/adapters/llm.ts';
import type { Actor } from '../../../shared/actor.ts';
import { audit } from '../../../shared/audit.ts';
import { nowStr } from '../../../shared/clock.ts';
import { tx } from '../../../shared/db.ts';
import { fail, notFound } from '../../../shared/errors.ts';
import { readStoredFile } from '../../../shared/files.ts';
import type { Notifier } from '../../../shared/notifier.ts';
import { claimOnce } from '../../../shared/scheduler.ts';
import { setting } from '../../../shared/settings.ts';
import { criteriaProblem, type RecApi, type RecCriterion, type RecJob } from '../../rec/index.ts';
import * as repo from '../models/aie.repo.ts';
import type { ModelService, UsableModel } from './ai-model.service.ts';
import { currentScoreMap } from './model-call.ts';
import {
  detectLanguage,
  EVALUATION_ERRORS,
  evaluationMachine,
  workMonths,
  experienceDecision,
  evidenceOf,
  documentWarning,
  findContacts,
  findName,
  nameCase,
  normalizeLanguage,
  maskPersonal,
  matchUnits,
  normalizeWeights,
  cvCriteria,
  cleanReason,
  numberLines,
  profileFacts,
  profileText,
  requiredWarnings,
  settleLevel,
  splitChunks,
  totalScore,
  validEmail,
  validPhone,
  type MatchLevel,
  type ScoreMap,
} from '../models/policy.ts';
import { analyzePrompt, extractionSchema, extractPrompt, jobAnalysisSchema, matchPrompt, matchSchema, PROMPT_VERSION, suggestionSchema, suggestPrompt, summaryPrompt, summarySchema, type CvProfile, type JobAnalysis } from './prompts.ts';
import type { AieDocument, AieEvaluation } from '../models/schema.ts';

// Chốt 13/12/2026: mỗi tiêu chí đọc cả CV đã che để không sót bằng chứng nằm rải rác; CV dài hơn mới lọc đoạn theo vector (F03.1).
const FULL_CV_WORDS = 6000;
const TOP_PASSAGES = 8;
const NOTICE_WINDOW_MINUTES = 15; // NTF-AIE-01
const CONCURRENT_STATES = ['QUEUED', 'PROCESSING'];
const RERUN_ON_CRITERIA = ['REVIEW', 'CONFIRMED', 'FAILED', 'PROCESSING'];

const MSG_CRITERIA = 'Vị trí chưa có bộ tiêu chí hợp lệ (tổng trọng số 100%).';

interface CriterionMatch {
  criterion: RecCriterion;
  level: MatchLevel;
  evidence: string[];
  reason: string;
}

const unitKey = (unit: RecCriterion[]) => unit.map((c) => `${c.name}\n${c.level}`).join('\n\n');
const missingCriterion = (): never => {
  throw new ModelError('SCHEMA', 'Mô hình bỏ sót tiêu chí trong kết quả');
};


export type Pipeline = ReturnType<typeof createPipeline>;

export function createPipeline({ rec, models, notifier }: { rec: RecApi; models: ModelService; notifier: Notifier }) {
  const running = new Set<Promise<void>>();

  // BR-AIE-10: mỗi hồ sơ một lượt hiện hành; lượt mới không kế thừa điều chỉnh của HR.
  async function enqueue(applicationId: number) {
    const application = (await rec.findApplication(applicationId)) ?? notFound('Hồ sơ');
    const cv = await rec.currentCv(applicationId);
    if (!cv) return null;
    const current = await repo.currentEvaluation(applicationId);
    if (current) await repo.updateEvaluation(current.id, { status: evaluationMachine.next(current.status, 'SUPERSEDE') });
    const row = await repo.insertEvaluation({ applicationId, jobId: application.jobId, cvId: cv.id, cvVersion: cv.version });
    if (application.aiScore !== null) await rec.saveAiResult(applicationId, { aiConfirmed: false, aiStale: true });
    return row;
  }

  const resume = (evaluation: AieEvaluation) => repo.updateEvaluation(evaluation.id, { status: evaluationMachine.next(evaluation.status, 'RESUME') });

  // REC mục 6.2: hồ sơ upload hàng loạt được xác nhận rồi mới chấm.
  async function onConfirmed(applicationId: number) {
    const current = await repo.currentEvaluation(applicationId);
    const auto = setting<boolean>('aie.auto_run');
    if (!current) {
      if (auto) await enqueue(applicationId);
      return;
    }
    if (current.status !== 'WAITING_CONFIRM') return;
    if (auto) await resume(current);
    else await repo.updateEvaluation(current.id, { status: evaluationMachine.next(current.status, 'SUPERSEDE') });
  }

  // BR-REC-03, BR-AIE-10: lượt còn trong hàng đợi sẽ đọc bộ tiêu chí mới khi tới lượt nên không cần tạo lại.
  async function onCriteriaChanged(jobId: number) {
    for (const application of await rec.openApplicationsOfJob(jobId)) {
      const current = await repo.currentEvaluation(application.id);
      if (current?.status === 'WAITING_CRITERIA') await resume(current);
      else if (current && RERUN_ON_CRITERIA.includes(current.status)) await enqueue(application.id);
    }
  }

  async function assertRunnable(jobId: number) {
    if (criteriaProblem(await rec.criteriaOf(jobId))) fail('MSG-AIE-03', MSG_CRITERIA);
  }

  // F04.2.
  async function rerun(actor: Actor, applicationId: number) {
    const application = (await rec.findApplication(applicationId)) ?? notFound('Hồ sơ');
    if (application.stage === 'ANONYMIZED') fail('VALIDATION', 'Ứng viên đã ẩn danh.');
    await assertRunnable(application.jobId);
    const row = await tx(async () => {
      await audit(actor, 'Chạy lại đánh giá AI', 'aie.evaluation', applicationId);
      return enqueue(applicationId);
    });
    return row ?? fail('VALIDATION', 'Hồ sơ chưa có CV.');
  }

  // AC-02.20: onlyNew chỉ phân tích hồ sơ chưa có kết quả (chưa từng chạy hoặc đang Lỗi).
  async function rerunJob(actor: Actor, jobId: number, onlyNew = false) {
    await assertRunnable(jobId);
    return tx(async () => {
      let queued = 0;
      for (const application of await rec.openApplicationsOfJob(jobId)) {
        const current = await repo.currentEvaluation(application.id);
        if (application.stage === 'CONFIRMING' || (current && CONCURRENT_STATES.includes(current.status))) continue;
        if (onlyNew && current && current.status !== 'FAILED') continue;
        if (await enqueue(application.id)) queued += 1;
      }
      await audit(actor, onlyNew ? 'Phân tích hồ sơ chưa phân tích' : 'Chạy lại đánh giá AI cả vị trí', 'aie.evaluation', jobId, null, { queued });
      return { queued };
    });
  }

  // AC-01.9: phần phụ, lỗi thì để trống chứ không làm hỏng lượt chấm.
  async function profileVector(profile: CvProfile, embedding: UsableModel, signal: AbortSignal) {
    const text = profileText(profile);
    return text ? embed(embedding, [text], signal).then((v) => v[0], () => null) : null;
  }

  // BR-AIE-01..03. Cùng phiên bản CV và cùng mô hình thì dùng lại, không OCR và trích xuất lại.
  async function documentFor(evaluation: AieEvaluation, llm: UsableModel, embedding: UsableModel, signal: AbortSignal) {
    const saved = await repo.findDocument(evaluation.cvId, llm.name);
    if (saved) return saved;
    const cv = await rec.currentCv(evaluation.applicationId);
    const stored = cv ? await readStoredFile(cv.fileId) : undefined;
    if (!stored) throw new UnreadableFile('Không còn file CV');
    const maxPages = setting<number>('aie.max_pages');
    const read = await readCv(await stored.read(), stored.mime, maxPages, signal);
    // BR-AIE-15, chốt 13/12/2026: dịch vụ bên ngoài không nhận thông tin cá nhân nào, kể cả ở bước trích xuất.
    // Code che ngay sau khi đọc file; họ tên, email, SĐT lấy bằng code thay vì nhờ mô hình.
    const contacts = findContacts(read.text);
    const known = (await rec.findApplication(evaluation.applicationId))?.fullName;
    const { summary, ...profile } = await chatJson(llm, extractPrompt(llm.external ? maskPersonal(read.text, [known]) : read.text), extractionSchema, signal);
    const languages = profile.languages.map(normalizeLanguage);
    const clean: CvProfile = llm.external
      ? { ...profile, languages, fullName: findName(read.text), email: validEmail(contacts.email), phone: validPhone(contacts.phone) }
      : { ...profile, languages, fullName: profile.fullName && nameCase(profile.fullName), email: validEmail(profile.email), phone: validPhone(profile.phone) };
    return repo.insertDocument({
      applicationId: evaluation.applicationId,
      cvId: evaluation.cvId,
      llmModel: llm.name,
      text: read.text,
      pages: read.pages,
      pagesRead: read.pagesRead,
      ocrPages: read.ocrPages,
      language: detectLanguage(read.text),
      profile: clean,
      experienceMonths: workMonths(profile.experience, nowStr().slice(0, 7)),
      warning: documentWarning(read, clean.fullName),
      // AC-01.11: đầu ra luôn che thông tin cá nhân, dù mô hình có chép họ tên vào.
      profileSummary: (summary && maskPersonal(summary.trim(), [clean.fullName, known])) || null,
      embedding: await profileVector(clean, embedding, signal),
    });
  }

  // F02.2: JD đổi thì lần chấm kế tiếp tự phân tích lại. AC-01.10: lưu kèm vector JD cho AIE-04.
  async function jobAnalysis(job: RecJob, llm: ModelEndpoint, embedding: ModelEndpoint, signal: AbortSignal) {
    const hash = createHash('sha1').update(`${job.description}\n${job.requirements}`).digest('hex');
    const saved = await repo.findJobAnalysis(job.id);
    if (saved?.hash === hash && saved.embedding) return saved;
    const data = saved?.hash === hash ? saved.data : await chatJson(llm, analyzePrompt(job), jobAnalysisSchema, signal);
    const text = [job.title, job.requirements, ...data.keywords, ...data.technologies].filter(Boolean).join('\n');
    const vector = await embed(embedding, [text], signal).then((v) => v[0], () => null);
    await repo.saveJobAnalysis(job.id, hash, data, vector);
    return { data, embedding: vector };
  }

  // BR-AIE-06, 07: LLM kết luận, code kiểm tra bằng chứng và tự cộng tháng kinh nghiệm. Một lượt gọi chấm một nhóm tiêu chí (matchUnits).
  async function matchUnit(evaluationId: number, unit: RecCriterion[], vector: number[] | null, doc: AieDocument, context: { cv: ReturnType<typeof numberLines>; llm: ModelEndpoint; analysis: JobAnalysis; signal: AbortSignal }) {
    const passages = vector ? (await repo.nearestChunks(evaluationId, vector, TOP_PASSAGES)).join('\n---\n') : context.cv.text;
    const { experience } = doc.profile;
    const reply = await chatJson(context.llm, matchPrompt(unit, passages, experience, context.analysis), matchSchema, context.signal);
    return unit.map((criterion, i) => {
      // Mô hình bỏ sót tiêu chí thì coi như trả sai schema để thử lại, không lặng lẽ cho 0 điểm.
      const decision = reply.criteria.find((d) => d.number === i + 1) ?? missingCriterion();
      const evidence = evidenceOf(decision.evidenceLines, context.cv.lines);
      const years = experienceDecision(decision, experience, nowStr().slice(0, 7), criterion.level);
      // AC-M.13: lý do không được lộ thông tin cá nhân dù mô hình có chép vào.
      return { criterion, level: years?.level ?? settleLevel(decision.level, evidence), evidence, reason: years?.reason ?? cleanReason(maskPersonal(decision.reason, [doc.profile.fullName])) };
    });
  }

  async function notifyOwner(job: RecJob, notice: Parameters<Notifier['toRole']>[1]) {
    if (job.ownerId) await notifier.toEmployees([job.ownerId], notice);
    else await notifier.toRole('HR', notice);
  }

  // NTF-AIE-01: gộp theo vị trí, tối đa 1 thông báo mỗi 15 phút.
  async function notifyDone(job: RecJob) {
    const minutes = Math.floor(Date.parse(`${nowStr().replace(' ', 'T')}Z`) / 60000 / NOTICE_WINDOW_MINUTES);
    if (await claimOnce('aie.done', `${job.id}:${minutes}`)) {
      await notifyOwner(job, { code: 'NTF-AIE-01', title: `Đã có kết quả đánh giá AI cho vị trí ${job.title}`, link: `/tuyen-dung/vi-tri/${job.id}?view=table` });
    }
  }

  async function pause(evaluation: AieEvaluation, action: 'WAIT_CRITERIA' | 'WAIT_CONFIRM') {
    await repo.updateIfStatus(evaluation.id, 'PROCESSING', { status: evaluationMachine.next('PROCESSING', action) });
  }

  // AIE mục 6.1. Gọi mô hình nằm ngoài transaction; kết quả chỉ ghi khi lượt chưa bị thay thế.
  async function evaluate(evaluation: AieEvaluation, llm: UsableModel, embedding: UsableModel, signal: AbortSignal, done: Map<string, CriterionMatch[]>) {
    const doc = await documentFor(evaluation, llm, embedding, signal);
    const application = (await rec.findApplication(evaluation.applicationId)) ?? notFound('Hồ sơ');
    // AC-01.12: email, SĐT trên CV điền vào ô còn trống để gửi thư mời, offer.
    await rec.fillExtracted(application.id, { ...doc.profile, ...profileFacts(doc.profile, doc.experienceMonths) });
    if (application.stage === 'CONFIRMING') return pause(evaluation, 'WAIT_CONFIRM');
    const job = (await rec.findJob(evaluation.jobId)) ?? notFound('Vị trí');
    const all = await rec.criteriaOf(job.id);
    if (criteriaProblem(all)) return pause(evaluation, 'WAIT_CRITERIA');
    const criteria = cvCriteria(all);

    const anonymized = setting<boolean>('aie.anonymize') || llm.external || embedding.external;
    const text = anonymized ? maskPersonal(doc.text, [doc.profile.fullName, application.fullName]) : doc.text;
    const map = currentScoreMap();
    const cv = numberLines(text);
    const long = text.split(/\s+/).length > FULL_CV_WORDS;
    const chunks = long ? splitChunks(cv.text) : [];
    const units = matchUnits(criteria);
    const vectors = long ? await embed(embedding, [...chunks, ...units.map((unit) => unit.map((c) => `${c.name}: ${c.level}`).join('\n'))], signal) : [];
    await repo.replaceChunks(evaluation.id, chunks.map((chunk, i) => ({ text: chunk, embedding: vectors[i] })));
    const { data: analysis } = await jobAnalysis(job, llm, embedding, signal);

    // Lượt thử lại sau lỗi 429, 503 chỉ gọi những nhóm tiêu chí chưa có kết quả.
    for (const [i, unit] of units.entries()) {
      const key = unitKey(unit);
      if (!done.has(key)) done.set(key, await matchUnit(evaluation.id, unit, long ? vectors[chunks.length + i] : null, doc, { cv, llm, analysis, signal }));
    }
    const matches = units
      .flatMap((unit) => done.get(unitKey(unit))!.map((match, j) => ({ ...match, criterion: unit[j] })))
      .toSorted((a, b) => criteria.indexOf(a.criterion) - criteria.indexOf(b.criterion));
    const scored = matches.map((m) => ({ name: m.criterion.name, weight: m.criterion.weight, kind: m.criterion.kind, level: m.level }));
    const score = totalScore(scored, map);
    const reply = await chatJson(llm, summaryPrompt(matches.map((m) => ({ name: m.criterion.name, level: m.level, reason: m.reason })), score), summarySchema, signal);
    const summary = cleanReason(maskPersonal(reply.summary, [doc.profile.fullName]));

    await tx(async () => {
      const finished = await repo.updateIfStatus(evaluation.id, 'PROCESSING', {
        status: evaluationMachine.next('PROCESSING', 'FINISH'),
        criteriaVersion: job.criteriaVersion,
        llmModel: llm.name,
        embeddingModel: embedding.name,
        promptVersion: PROMPT_VERSION,
        anonymized,
        scoreMap: map,
        scoringText: text,
        summary,
        aiScore: score,
        finalScore: score,
        warnings: requiredWarnings(scored),
        finishedAt: nowStr(),
      });
      if (!finished) return;
      await repo.insertResults(matches.map(({ criterion: c, level, evidence, reason }) => ({ evaluationId: evaluation.id, name: c.name, groupName: c.groupName, requirement: c.level, weight: c.weight, kind: c.kind, aiLevel: level, finalLevel: level, reason, evidence })));
      await rec.saveAiResult(application.id, { aiScore: score, aiConfirmed: false, aiStale: false });
    });
    return notifyDone(job);
  }

  async function failed(evaluation: AieEvaluation, code: string, type: string) {
    const changed = await repo.updateIfStatus(evaluation.id, 'PROCESSING', { status: evaluationMachine.next('PROCESSING', 'ERROR'), errorCode: code, errorType: type, finishedAt: nowStr() });
    const job = await rec.findJob(evaluation.jobId);
    if (!changed || !job) return;
    const notice = { code: 'NTF-AIE-02', title: `Đánh giá AI lỗi ở vị trí ${job.title}`, body: EVALUATION_ERRORS[code], link: `/tuyen-dung/ho-so/${evaluation.applicationId}` };
    await notifyOwner(job, notice);
    if (code === 'MSG-AIE-04') await notifier.toRole('ADMIN', { ...notice, body: `Loại lỗi: ${type}`, link: '/he-thong/mo-hinh-ai' });
  }

  // Timeout và thử lại tính theo cả lượt (AIE mục 4); văn bản đã trích và nhóm tiêu chí đã chấm giữ lại nên lần sau không làm lại từ đầu.
  async function execute(evaluation: AieEvaluation, llm: UsableModel, embedding: UsableModel) {
    const startedAt = Date.now();
    const retries = setting<number>('aie.retries');
    const done = new Map<string, CriterionMatch[]>();
    for (let attempt = 0; ; attempt += 1) {
      await repo.updateEvaluation(evaluation.id, { attempts: attempt + 1 });
      try {
        await evaluate(evaluation, llm, embedding, AbortSignal.timeout(setting<number>('aie.timeout_seconds') * 1000), done);
        break;
      } catch (error) {
        if (error instanceof UnreadableFile) {
          await failed(evaluation, 'MSG-AIE-01', 'CV_UNREADABLE');
          break;
        }
        if (attempt >= retries) {
          console.error(`Lượt đánh giá ${evaluation.id} lỗi:`, (error as Error).message);
          await failed(evaluation, 'MSG-AIE-04', error instanceof ModelError ? error.type : 'INTERNAL');
          break;
        }
        await sleep((error instanceof ModelError && error.retryAfterMs) || 2 ** attempt * 1000);
      }
    }
    await repo.updateEvaluation(evaluation.id, { durationMs: Date.now() - startedAt });
  }

  // Hàng đợi là bảng aie_evaluations: khởi động lại không mất lượt nào (lệch AIE mục 9.2, đã ghi README).
  async function tick() {
    const free = setting<number>('aie.concurrency') - running.size;
    if (free <= 0) return;
    const state = await models.usable();
    if (state.problem !== null) return;
    for (const row of await repo.queuedEvaluations(free)) {
      // Hai nhịp quét có thể chồng nhau khi database bận; chỉ nhịp nhận được lượt mới chạy.
      if (!(await repo.updateIfStatus(row.id, 'QUEUED', { status: evaluationMachine.next(row.status, 'START'), startedAt: nowStr() }))) continue;
      const run: Promise<void> = execute(row, state.llm, state.embedding)
        .catch((error: Error) => console.error(`Lượt đánh giá ${row.id} dừng bất thường:`, error))
        .finally(() => running.delete(run));
      running.add(run);
    }
  }

  // Test cần biết khi nào hàng đợi đã chạy hết.
  async function drain() {
    await tick();
    while (running.size) {
      await Promise.all(running);
      await tick();
    }
  }

  async function requeueInterrupted() {
    for (const row of await repo.processingEvaluations()) await repo.updateEvaluation(row.id, { status: evaluationMachine.next(row.status, 'REQUEUE') });
  }

  // BR-AIE-15 chặn ở model.service; F02.1 chỉ là gợi ý, HR chọn dòng mới lưu (BR-AIE-04).
  async function suggestCriteria(jobId: number) {
    const job = (await rec.findJob(jobId)) ?? notFound('Vị trí');
    if (!job.description?.trim() && !job.requirements?.trim()) fail('VALIDATION', 'Vị trí chưa có JD để gợi ý.');
    const state = await models.usable();
    if (state.problem !== null) fail('VALIDATION', `Chưa gợi ý được: ${state.problem}`);
    const groups = setting<string[]>('rec.criteria_groups');
    const reply = await chatJson(state.llm, suggestPrompt(job, groups), suggestionSchema, AbortSignal.timeout(setting<number>('aie.timeout_seconds') * 1000)).catch(() => fail('MSG-AIE-04', EVALUATION_ERRORS['MSG-AIE-04']));
    const seen = new Set<string>();
    const items = reply.criteria.filter((c) => c.name.trim() && !seen.has(c.name.trim().toLowerCase()) && seen.add(c.name.trim().toLowerCase())).slice(0, 10);
    const weights = normalizeWeights(items.map((c) => c.weight));
    return items.map((c, i) => ({ name: c.name.trim().slice(0, 100), groupName: groups.includes(c.groupName) ? c.groupName : groups[0], level: c.level.trim().slice(0, 200), kind: c.kind, weight: weights[i] }));
  }

  return { jobAnalysis, enqueue, onConfirmed, onCriteriaChanged, rerun, rerunJob, tick, drain, requeueInterrupted, suggestCriteria, forget: repo.deleteOfApplication };
}
