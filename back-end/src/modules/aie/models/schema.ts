import { boolean, doublePrecision, index, integer, jsonb, pgTable, real, serial, text, uniqueIndex } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { at } from '../../../shared/schema.ts';
import { recApplications, recCandidates, recInterviews, recJobs } from '../../rec/models/schema.ts';
import type { CriterionKind } from '../../rec/models/policy.ts';
import type { EvaluationStatus, MatchLevel, ModelKind, ModelStatus, QuestionReason, QuestionStatus, ScoreMap, TalentStatus } from './policy.ts';
import type { CvProfile, Divergence, JobAnalysis, MatchedCriterion } from './ai-output.ts';

export const aieModels = pgTable('aie_models', {
  id: serial('id').primaryKey(),
  kind: text('kind').$type<ModelKind>().notNull(),
  name: text('name').notNull(),
  baseUrl: text('base_url').notNull(),
  apiKey: text('api_key'),
  status: text('status').$type<ModelStatus>().notNull().default('UNTESTED'),
  statusNote: text('status_note'),
  active: boolean('active').notNull().default(false),
  createdAt: at('created_at').notNull(),
});

// Văn bản và hồ sơ theo từng phiên bản CV, để chấm lại không phải OCR và trích xuất lại.
export const aieDocuments = pgTable(
  'aie_documents',
  {
    id: serial('id').primaryKey(),
    applicationId: integer('application_id').notNull().references(() => recApplications.id, { onDelete: 'cascade' }),
    cvId: integer('cv_id').notNull(),
    llmModel: text('llm_model').notNull(),
    text: text('text').notNull(),
    pages: integer('pages').notNull(),
    pagesRead: integer('pages_read').notNull(),
    ocrPages: integer('ocr_pages').notNull(),
    language: text('language').notNull(),
    profile: jsonb('profile').$type<CvProfile>().notNull(),
    experienceMonths: integer('experience_months').notNull(),
    warning: text('warning'),
    // AC-01.11: tóm tắt ứng viên đã bỏ thông tin cá nhân. AC-01.9: vector để AIE-04 lọc nhanh hồ sơ trong kho.
    profileSummary: text('profile_summary'),
    embedding: real('embedding').array(),
    createdAt: at('created_at').notNull(),
  },
  (t) => [index('idx_aie_documents_cv').on(t.cvId)],
);

export const aieJobAnalyses = pgTable('aie_job_analyses', {
  jobId: integer('job_id').primaryKey().references(() => recJobs.id, { onDelete: 'cascade' }),
  hash: text('hash').notNull(),
  data: jsonb('data').$type<JobAnalysis>().notNull(),
  embedding: real('embedding').array(),
  createdAt: at('created_at').notNull(),
});

export const aieEvaluations = pgTable(
  'aie_evaluations',
  {
    id: serial('id').primaryKey(),
    applicationId: integer('application_id').notNull().references(() => recApplications.id, { onDelete: 'cascade' }),
    jobId: integer('job_id').notNull().references(() => recJobs.id),
    cvId: integer('cv_id').notNull(),
    cvVersion: integer('cv_version').notNull(),
    criteriaVersion: integer('criteria_version'),
    status: text('status').$type<EvaluationStatus>().notNull().default('QUEUED'),
    llmModel: text('llm_model'),
    embeddingModel: text('embedding_model'),
    promptVersion: text('prompt_version'),
    anonymized: boolean('anonymized'),
    scoreMap: jsonb('score_map').$type<ScoreMap>(),
    scoringText: text('scoring_text'),
    summary: text('summary'),
    aiScore: doublePrecision('ai_score'),
    finalScore: doublePrecision('final_score'),
    warnings: jsonb('warnings').$type<string[]>().notNull().default([]),
    errorType: text('error_type'),
    errorCode: text('error_code'),
    attempts: integer('attempts').notNull().default(0),
    durationMs: integer('duration_ms'),
    queuedAt: at('queued_at').notNull(),
    startedAt: at('started_at'),
    finishedAt: at('finished_at'),
    confirmedAt: at('confirmed_at'),
    confirmedBy: text('confirmed_by'),
  },
  // Mỗi hồ sơ có đúng một lượt hiện hành (BR-AIE-10).
  (t) => [
    uniqueIndex('aie_one_current').on(t.applicationId).where(sql`status <> 'SUPERSEDED'`),
    index('idx_aie_evaluations_job').on(t.jobId, t.status),
    index('idx_aie_evaluations_status').on(t.status, t.id),
  ],
);

// Tiêu chí được sao lại vì bộ tiêu chí của vị trí có thể đổi sau lượt chấm (BR-AIE-14).
export const aieResults = pgTable(
  'aie_results',
  {
    id: serial('id').primaryKey(),
    evaluationId: integer('evaluation_id').notNull().references(() => aieEvaluations.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    groupName: text('group_name').notNull(),
    requirement: text('requirement').notNull(),
    weight: integer('weight').notNull(),
    kind: text('kind').$type<CriterionKind>().notNull(),
    aiLevel: text('ai_level').$type<MatchLevel>().notNull(),
    finalLevel: text('final_level').$type<MatchLevel>().notNull(),
    reason: text('reason').notNull(),
    evidence: jsonb('evidence').$type<string[]>().notNull(),
    adjustedBy: text('adjusted_by'),
    adjustedAt: at('adjusted_at'),
    adjustReason: text('adjust_reason'),
  },
  (t) => [index('idx_aie_results_evaluation').on(t.evaluationId)],
);

// Vector để dạng real[]: chỉ tìm trong một CV nên không cần index, mỗi mô hình có số chiều khác nhau,
// và migration không phụ thuộc pgvector. Truy vấn ép sang kiểu vector lúc so sánh.
export const aieChunks = pgTable(
  'aie_chunks',
  {
    id: serial('id').primaryKey(),
    evaluationId: integer('evaluation_id').notNull().references(() => aieEvaluations.id, { onDelete: 'cascade' }),
    position: integer('position').notNull(),
    text: text('text').notNull(),
    embedding: real('embedding').array().notNull(),
  },
  (t) => [index('idx_aie_chunks_evaluation').on(t.evaluationId)],
);

// AIE-03: câu hỏi xác minh sinh từ tiêu chí chưa đạt; interviewer chỉ thấy câu hỏi đã gán vào vòng của mình.
export const aieQuestions = pgTable(
  'aie_questions',
  {
    id: serial('id').primaryKey(),
    evaluationId: integer('evaluation_id').references(() => aieEvaluations.id, { onDelete: 'cascade' }),
    applicationId: integer('application_id').notNull().references(() => recApplications.id, { onDelete: 'cascade' }),
    resultId: integer('result_id'),
    criterionName: text('criterion_name').notNull(),
    reason: text('reason').$type<QuestionReason>().notNull(),
    question: text('question').notNull(),
    expected: text('expected'),
    interviewId: integer('interview_id').references(() => recInterviews.id, { onDelete: 'set null' }),
    status: text('status').$type<QuestionStatus>().notNull().default('SUGGESTED'),
    decidedBy: text('decided_by'),
    llmModel: text('llm_model'),
    createdAt: at('created_at').notNull(),
  },
  (t) => [index('idx_aie_questions_application').on(t.applicationId), index('idx_aie_questions_interview').on(t.interviewId)],
);

// AIE-04: ứng viên cũ trong kho được gợi ý cho vị trí mới. score rỗng và errorCode rỗng nghĩa là đang chờ chấm nhanh.
export const aieTalentMatches = pgTable(
  'aie_talent_matches',
  {
    id: serial('id').primaryKey(),
    jobId: integer('job_id').notNull().references(() => recJobs.id, { onDelete: 'cascade' }),
    candidateId: integer('candidate_id').notNull().references(() => recCandidates.id),
    sourceApplicationId: integer('source_application_id').notNull().references(() => recApplications.id, { onDelete: 'cascade' }),
    criteriaVersion: integer('criteria_version').notNull(),
    similarity: doublePrecision('similarity').notNull(),
    score: doublePrecision('score'),
    matched: jsonb('matched').$type<MatchedCriterion[]>().notNull().default([]),
    warnings: jsonb('warnings').$type<string[]>().notNull().default([]),
    status: text('status').$type<TalentStatus>().notNull().default('SUGGESTED'),
    decidedBy: text('decided_by'),
    errorCode: text('error_code'),
    attempts: integer('attempts').notNull().default(0),
    createdAt: at('created_at').notNull(),
  },
  (t) => [uniqueIndex('aie_talent_once').on(t.jobId, t.candidateId), index('idx_aie_talent_status').on(t.status, t.score)],
);

// AIE-05: một bản mới nhất cho mỗi (hồ sơ, vòng); interviewId rỗng là tổng hợp mọi vòng.
export const aieInterviewSummaries = pgTable(
  'aie_interview_summaries',
  {
    id: serial('id').primaryKey(),
    applicationId: integer('application_id').notNull().references(() => recApplications.id, { onDelete: 'cascade' }),
    interviewId: integer('interview_id').references(() => recInterviews.id, { onDelete: 'cascade' }),
    summary: text('summary').notNull(),
    divergences: jsonb('divergences').$type<Divergence[]>().notNull(),
    recommendations: jsonb('recommendations').$type<Record<string, number>>().notNull(),
    evaluationId: integer('evaluation_id').references(() => aieEvaluations.id, { onDelete: 'set null' }),
    scorecardCount: integer('scorecard_count').notNull(),
    stale: boolean('stale').notNull().default(false),
    llmModel: text('llm_model').notNull(),
    createdAt: at('created_at').notNull(),
  },
  (t) => [index('idx_aie_summaries_application').on(t.applicationId)],
);

export type AieModel = typeof aieModels.$inferSelect;
export type AieEvaluation = typeof aieEvaluations.$inferSelect;
export type AieResult = typeof aieResults.$inferSelect;
export type AieDocument = typeof aieDocuments.$inferSelect;
export type AieQuestion = typeof aieQuestions.$inferSelect;
export type AieTalentMatch = typeof aieTalentMatches.$inferSelect;
export type AieInterviewSummary = typeof aieInterviewSummaries.$inferSelect;
