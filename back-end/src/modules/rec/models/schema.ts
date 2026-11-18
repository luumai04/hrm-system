import { boolean, doublePrecision, index, integer, pgTable, primaryKey, serial, text, unique } from 'drizzle-orm/pg-core';
import { at, day } from '../../../shared/schema.ts';
import { departments, employees, positions, type EducationLevel, type RequestStatus, type WorkType } from '../../core/models/schema.ts';
import type { ApplicationStage, CriterionKind, InterviewMode, InterviewResult, InterviewStatus, JobStatus, OfferContract, OfferStatus, Recommendation, RequestReason, ScorecardStatus } from './policy.ts';

export const recRequests = pgTable('rec_requests', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  departmentId: integer('department_id').notNull().references(() => departments.id),
  positionId: integer('position_id').notNull().references(() => positions.id),
  quantity: integer('quantity').notNull(),
  reason: text('reason').$type<RequestReason>().notNull(),
  replacedEmployeeId: integer('replaced_employee_id').references(() => employees.id),
  neededBy: day('needed_by').notNull(),
  summary: text('summary').notNull(),
  status: text('status').$type<RequestStatus>().notNull(),
  decisionReason: text('decision_reason'),
  decidedAt: at('decided_at'),
  createdById: integer('created_by_id'),
  createdAt: at('created_at').notNull(),
});

export const recJobs = pgTable('rec_jobs', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  requestId: integer('request_id').references(() => recRequests.id),
  title: text('title').notNull(),
  departmentId: integer('department_id').notNull().references(() => departments.id),
  positionId: integer('position_id').notNull().references(() => positions.id),
  quantity: integer('quantity').notNull(),
  description: text('description'),
  requirements: text('requirements'),
  benefits: text('benefits'),
  deadline: day('deadline'),
  ownerId: integer('owner_id').references(() => employees.id),
  workType: text('work_type').$type<WorkType>().notNull().default('FULL_TIME'),
  workplace: text('workplace'),
  salaryMin: integer('salary_min'),
  salaryMax: integer('salary_max'),
  experience: text('experience'),
  educationLevel: text('education_level').$type<EducationLevel>(),
  status: text('status').$type<JobStatus>().notNull().default('DRAFT'),
  criteriaVersion: integer('criteria_version').notNull().default(1),
  openedAt: at('opened_at'),
  closedAt: at('closed_at'),
  createdAt: at('created_at').notNull(),
});

export const recCriteria = pgTable('rec_criteria', {
  id: serial('id').primaryKey(),
  jobId: integer('job_id').notNull().references(() => recJobs.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  groupName: text('group_name').notNull(),
  level: text('level').notNull(),
  weight: integer('weight').notNull(),
  kind: text('kind').$type<CriterionKind>().notNull().default('PREFERRED'),
});

export const recCandidates = pgTable(
  'rec_candidates',
  {
    id: serial('id').primaryKey(),
    fullName: text('full_name').notNull(),
    email: text('email'),
    phone: text('phone'),
    source: text('source'),
    referrerId: integer('referrer_id').references(() => employees.id),
    consentAt: at('consent_at'),
    note: text('note'),
    birthDate: day('birth_date'),
    gender: text('gender'),
    address: text('address'),
    currentCompany: text('current_company'),
    currentTitle: text('current_title'),
    yearsExperience: doublePrecision('years_experience'),
    educationLevel: text('education_level').$type<EducationLevel>(),
    school: text('school'),
    major: text('major'),
    expectedSalary: integer('expected_salary'),
    availableDate: day('available_date'),
    profileLink: text('profile_link'),
    anonymized: at('anonymized'),
    createdAt: at('created_at').notNull(),
  },
  (t) => [index('idx_rec_candidates_email').on(t.email), index('idx_rec_candidates_phone').on(t.phone)],
);

export const recApplications = pgTable(
  'rec_applications',
  {
    id: serial('id').primaryKey(),
    candidateId: integer('candidate_id').notNull().references(() => recCandidates.id),
    jobId: integer('job_id').notNull().references(() => recJobs.id),
    stage: text('stage').$type<ApplicationStage>().notNull(),
    previousStage: text('previous_stage').$type<ApplicationStage>(),
    stageAt: at('stage_at').notNull(),
    endReason: text('end_reason'),
    endNote: text('end_note'),
    endedAt: at('ended_at'),
    aiScore: doublePrecision('ai_score'),
    aiConfirmed: boolean('ai_confirmed').notNull().default(false),
    aiStale: boolean('ai_stale').notNull().default(false),
    employeeId: integer('employee_id').references(() => employees.id),
    createdAt: at('created_at').notNull(),
  },
  (t) => [unique('rec_application_once').on(t.candidateId, t.jobId), index('idx_rec_applications_job').on(t.jobId, t.stage)],
);

export const recStageHistory = pgTable('rec_stage_history', {
  id: serial('id').primaryKey(),
  applicationId: integer('application_id').notNull().references(() => recApplications.id, { onDelete: 'cascade' }),
  fromStage: text('from_stage').$type<ApplicationStage>(),
  toStage: text('to_stage').$type<ApplicationStage>().notNull(),
  actorName: text('actor_name').notNull(),
  reason: text('reason'),
  at: at('at').notNull(),
});

export const recCvs = pgTable('rec_cvs', {
  id: serial('id').primaryKey(),
  applicationId: integer('application_id').notNull().references(() => recApplications.id, { onDelete: 'cascade' }),
  fileId: integer('file_id').notNull(),
  version: integer('version').notNull(),
  createdAt: at('created_at').notNull(),
});

export const recInterviews = pgTable('rec_interviews', {
  id: serial('id').primaryKey(),
  applicationId: integer('application_id').notNull().references(() => recApplications.id, { onDelete: 'cascade' }),
  round: integer('round').notNull(),
  name: text('name').notNull(),
  startAt: at('start_at').notNull(),
  durationMinutes: integer('duration_minutes').notNull(),
  mode: text('mode').$type<InterviewMode>().notNull(),
  location: text('location'),
  link: text('link'),
  status: text('status').$type<InterviewStatus>().notNull().default('SCHEDULED'),
  result: text('result').$type<InterviewResult>(),
  note: text('note'),
  cancelReason: text('cancel_reason'),
  reminded: at('reminded'),
  // REC-06: lần gửi thư mời gần nhất cho ứng viên (HR bấm gửi).
  invitedAt: at('invited_at'),
  createdAt: at('created_at').notNull(),
});

export const recInterviewers = pgTable(
  'rec_interviewers',
  {
    interviewId: integer('interview_id').notNull().references(() => recInterviews.id, { onDelete: 'cascade' }),
    employeeId: integer('employee_id').notNull().references(() => employees.id),
  },
  (t) => [primaryKey({ columns: [t.interviewId, t.employeeId] })],
);

export const recScorecards = pgTable(
  'rec_scorecards',
  {
    id: serial('id').primaryKey(),
    interviewId: integer('interview_id').notNull().references(() => recInterviews.id, { onDelete: 'cascade' }),
    employeeId: integer('employee_id').notNull().references(() => employees.id),
    status: text('status').$type<ScorecardStatus>().notNull().default('DRAFT'),
    comment: text('comment'),
    recommendation: text('recommendation').$type<Recommendation>(),
    score: doublePrecision('score'),
    submittedAt: at('submitted_at'),
  },
  (t) => [unique('rec_scorecard_once').on(t.interviewId, t.employeeId)],
);

// Giữ bản sao tiêu chí lúc nộp phiếu, để sửa bộ tiêu chí sau đó không đổi phiếu cũ (BR-REC-03).
export const recScorecardItems = pgTable('rec_scorecard_items', {
  id: serial('id').primaryKey(),
  scorecardId: integer('scorecard_id').notNull().references(() => recScorecards.id, { onDelete: 'cascade' }),
  criterionName: text('criterion_name').notNull(),
  weight: integer('weight').notNull(),
  kind: text('kind').$type<CriterionKind>().notNull(),
  score: integer('score').notNull(),
  note: text('note'),
});

// REC-06: thư mời nhận việc. Ứng viên trả lời qua link có token (chỉ lưu mã băm); không có thông tin lương.
export const recOffers = pgTable(
  'rec_offers',
  {
    id: serial('id').primaryKey(),
    applicationId: integer('application_id').notNull().references(() => recApplications.id, { onDelete: 'cascade' }),
    startDate: day('start_date').notNull(),
    contractType: text('contract_type').$type<OfferContract>().notNull(),
    workplace: text('workplace'),
    deadline: day('deadline').notNull(),
    note: text('note'),
    subject: text('subject').notNull(),
    body: text('body').notNull(),
    tokenHash: text('token_hash').notNull().unique(),
    status: text('status').$type<OfferStatus>().notNull().default('SENT'),
    responseNote: text('response_note'),
    respondedAt: at('responded_at'),
    sentBy: text('sent_by').notNull(),
    createdAt: at('created_at').notNull(),
  },
  (t) => [index('idx_rec_offers_application').on(t.applicationId)],
);

export type RecRequest = typeof recRequests.$inferSelect;
export type RecJob = typeof recJobs.$inferSelect;
export type RecCriterion = typeof recCriteria.$inferSelect;
export type RecCandidate = typeof recCandidates.$inferSelect;
export type RecApplication = typeof recApplications.$inferSelect;
export type RecInterview = typeof recInterviews.$inferSelect;
export type RecOffer = typeof recOffers.$inferSelect;
