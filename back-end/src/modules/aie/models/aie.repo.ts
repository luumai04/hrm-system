import { and, asc, avg, count, desc, eq, gte, inArray, isNotNull, lte, ne, sql } from 'drizzle-orm';
import { nowStr } from '../../../shared/clock.ts';
import { db, first } from '../../../shared/db.ts';
import type { EvaluationStatus, ModelKind } from './policy.ts';
import type { JobAnalysis } from './ai-output.ts';
import { aieChunks, aieDocuments, aieEvaluations, aieInterviewSummaries, aieJobAnalyses, aieModels, aieQuestions, aieResults } from './schema.ts';

export const listModels = () => db().select().from(aieModels).orderBy(asc(aieModels.kind), asc(aieModels.id));
export const findModel = (id: number) => first(db().select().from(aieModels).where(eq(aieModels.id, id)));
export const activeModel = (kind: ModelKind) => first(db().select().from(aieModels).where(and(eq(aieModels.kind, kind), eq(aieModels.active, true))));
export async function insertModel(values: Pick<typeof aieModels.$inferInsert, 'kind' | 'name' | 'baseUrl' | 'apiKey'>) {
  const [row] = await db().insert(aieModels).values({ ...values, createdAt: nowStr() }).returning();
  return row;
}
export const updateModel = (id: number, data: Partial<typeof aieModels.$inferInsert>) => db().update(aieModels).set(data).where(eq(aieModels.id, id));
export const deleteModel = (id: number) => db().delete(aieModels).where(eq(aieModels.id, id));
export const clearActive = (kind: ModelKind) => db().update(aieModels).set({ active: false }).where(eq(aieModels.kind, kind));

export const enableVector = () => db().execute(sql`CREATE EXTENSION IF NOT EXISTS vector`);

export const findDocument = (cvId: number, llmModel: string) =>
  first(db().select().from(aieDocuments).where(and(eq(aieDocuments.cvId, cvId), eq(aieDocuments.llmModel, llmModel))).orderBy(desc(aieDocuments.id)));
export const latestDocument = (cvId: number) => first(db().select().from(aieDocuments).where(eq(aieDocuments.cvId, cvId)).orderBy(desc(aieDocuments.id)));
export const documentsOfCvs = (cvIds: number[]) => (cvIds.length ? db().select({ cvId: aieDocuments.cvId, profileSummary: aieDocuments.profileSummary }).from(aieDocuments).where(inArray(aieDocuments.cvId, cvIds)).orderBy(asc(aieDocuments.id)) : Promise.resolve([]));
export async function insertDocument(values: Omit<typeof aieDocuments.$inferInsert, 'id' | 'createdAt'>) {
  const [row] = await db().insert(aieDocuments).values({ ...values, createdAt: nowStr() }).returning();
  return row;
}

export const findJobAnalysis = (jobId: number) => first(db().select().from(aieJobAnalyses).where(eq(aieJobAnalyses.jobId, jobId)));
export const saveJobAnalysis = (jobId: number, hash: string, data: JobAnalysis, embedding: number[] | null) =>
  db().insert(aieJobAnalyses).values({ jobId, hash, data, embedding, createdAt: nowStr() }).onConflictDoUpdate({ target: aieJobAnalyses.jobId, set: { hash, data, embedding, createdAt: nowStr() } });

export const findEvaluation = (id: number) => first(db().select().from(aieEvaluations).where(eq(aieEvaluations.id, id)));
export const currentEvaluation = (applicationId: number) =>
  first(db().select().from(aieEvaluations).where(and(eq(aieEvaluations.applicationId, applicationId), ne(aieEvaluations.status, 'SUPERSEDED'))));
export const currentOfJob = (jobId: number) => db().select().from(aieEvaluations).where(and(eq(aieEvaluations.jobId, jobId), ne(aieEvaluations.status, 'SUPERSEDED')));
export const currentOfApplications = (ids: number[]) =>
  db().select().from(aieEvaluations).where(and(inArray(aieEvaluations.applicationId, ids), ne(aieEvaluations.status, 'SUPERSEDED')));
export const historyOf = (applicationId: number) => db().select().from(aieEvaluations).where(eq(aieEvaluations.applicationId, applicationId)).orderBy(desc(aieEvaluations.id));
export const queuedEvaluations = (limit: number) => db().select().from(aieEvaluations).where(eq(aieEvaluations.status, 'QUEUED')).orderBy(asc(aieEvaluations.id)).limit(limit);
export const countQueued = async () => (await db().select({ n: count() }).from(aieEvaluations).where(eq(aieEvaluations.status, 'QUEUED')))[0].n;
export const processingEvaluations = () => db().select().from(aieEvaluations).where(eq(aieEvaluations.status, 'PROCESSING'));

export async function insertEvaluation(values: { applicationId: number; jobId: number; cvId: number; cvVersion: number }) {
  const [row] = await db().insert(aieEvaluations).values({ ...values, queuedAt: nowStr() }).returning();
  return row;
}
export const updateEvaluation = (id: number, data: Partial<typeof aieEvaluations.$inferInsert>) => db().update(aieEvaluations).set(data).where(eq(aieEvaluations.id, id));
// Chỉ đổi khi lượt còn đúng trạng thái: lượt có thể đã bị thay thế trong lúc gọi mô hình.
export async function updateIfStatus(id: number, status: EvaluationStatus, data: Partial<typeof aieEvaluations.$inferInsert>) {
  return (await db().update(aieEvaluations).set(data).where(and(eq(aieEvaluations.id, id), eq(aieEvaluations.status, status))).returning({ id: aieEvaluations.id })).length > 0;
}
export const updateDocument = (id: number, data: Partial<typeof aieDocuments.$inferInsert>) => db().update(aieDocuments).set(data).where(eq(aieDocuments.id, id));

// BR-AIE-14: câu hỏi tự thêm và bản tổng hợp không gắn lượt chấm nên phải xóa riêng.
export const deleteOfApplication = async (applicationId: number) => {
  await db().delete(aieQuestions).where(eq(aieQuestions.applicationId, applicationId));
  await db().delete(aieInterviewSummaries).where(eq(aieInterviewSummaries.applicationId, applicationId));
  await db().delete(aieEvaluations).where(eq(aieEvaluations.applicationId, applicationId));
  await db().delete(aieDocuments).where(eq(aieDocuments.applicationId, applicationId));
};

export const resultsOf = (evaluationId: number) => db().select().from(aieResults).where(eq(aieResults.evaluationId, evaluationId)).orderBy(asc(aieResults.id));
export const resultsOfMany = (ids: number[]) => (ids.length ? db().select().from(aieResults).where(inArray(aieResults.evaluationId, ids)).orderBy(asc(aieResults.id)) : Promise.resolve([]));
export const findResult = (id: number) => first(db().select().from(aieResults).where(eq(aieResults.id, id)));
export const insertResults = (values: (typeof aieResults.$inferInsert)[]) => db().insert(aieResults).values(values);
export const updateResult = (id: number, data: Partial<typeof aieResults.$inferInsert>) => db().update(aieResults).set(data).where(eq(aieResults.id, id));

export async function replaceChunks(evaluationId: number, chunks: { text: string; embedding: number[] }[]) {
  await db().delete(aieChunks).where(eq(aieChunks.evaluationId, evaluationId));
  if (chunks.length) await db().insert(aieChunks).values(chunks.map((chunk, position) => ({ ...chunk, evaluationId, position })));
}
export async function nearestChunks(evaluationId: number, vector: number[], limit: number) {
  const rows = await db()
    .select({ text: aieChunks.text })
    .from(aieChunks)
    .where(eq(aieChunks.evaluationId, evaluationId))
    .orderBy(sql`${aieChunks.embedding}::vector <=> ${JSON.stringify(vector)}::vector`)
    .limit(limit);
  return rows.map((r) => r.text);
}

export const statusCounts = () => db().select({ status: aieEvaluations.status, n: count() }).from(aieEvaluations).groupBy(aieEvaluations.status);
export const errorCounts = () => db().select({ type: aieEvaluations.errorType, n: count() }).from(aieEvaluations).where(isNotNull(aieEvaluations.errorType)).groupBy(aieEvaluations.errorType);
export const averageDuration = async () => (await db().select({ ms: avg(aieEvaluations.durationMs) }).from(aieEvaluations))[0].ms;
export const recentRuns = () =>
  db()
    .select({
      id: aieEvaluations.id,
      status: aieEvaluations.status,
      llmModel: aieEvaluations.llmModel,
      embeddingModel: aieEvaluations.embeddingModel,
      promptVersion: aieEvaluations.promptVersion,
      attempts: aieEvaluations.attempts,
      durationMs: aieEvaluations.durationMs,
      errorType: aieEvaluations.errorType,
      queuedAt: aieEvaluations.queuedAt,
    })
    .from(aieEvaluations)
    .orderBy(desc(aieEvaluations.id))
    .limit(30);

// AC-06.8: kết quả từng tiêu chí của các lượt đã chấm xong trong khoảng ngày, kể cả lượt đã bị thay thế.
export function qualityRows(filter: { jobId: number | null; from: string | null; to: string | null }) {
  const conditions = [
    isNotNull(aieEvaluations.finishedAt),
    filter.jobId ? eq(aieEvaluations.jobId, filter.jobId) : undefined,
    filter.from ? gte(aieEvaluations.finishedAt, `${filter.from} 00:00:00`) : undefined,
    filter.to ? lte(aieEvaluations.finishedAt, `${filter.to} 23:59:59`) : undefined,
  ];
  return db()
    .select({ jobId: aieEvaluations.jobId, name: aieResults.name, aiLevel: aieResults.aiLevel, finalLevel: aieResults.finalLevel })
    .from(aieResults)
    .innerJoin(aieEvaluations, eq(aieEvaluations.id, aieResults.evaluationId))
    .where(and(...conditions));
}
