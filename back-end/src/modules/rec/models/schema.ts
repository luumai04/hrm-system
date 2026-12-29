import { boolean, doublePrecision, index, integer, pgTable, primaryKey, serial, text, unique } from 'drizzle-orm/pg-core';
import type { Language } from '../../../shared/i18n/index.ts';
import { at, day } from '../../../shared/schema.ts';
import { departments, employees, positions, type EducationLevel, type RequestStatus, type WorkType } from '../../core/models/schema.ts';
import type { ApplicationStage, CriterionKind, InterviewMode, InterviewResult, InterviewStatus, JobStatus, OfferContract, OfferStatus, Outcome, QuestionSection, QuestionSource, Recommendation, RequestReason, RequestSubStatus, ScorecardStatus } from './policy.ts';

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
  // Ba phần JD người tạo viết nháp, HR làm rõ; chép sang vị trí khi mở (chốt 22/12/2026).
  description: text('description'),
  requirements: text('requirements'),
  benefits: text('benefits'),
  status: text('status').$type<RequestStatus>().notNull(),
  // Chỉ có giá trị khi status là PENDING.
  subStatus: text('sub_status').$type<RequestSubStatus>(),
  // Lúc người tạo xác nhận JD và tiêu chí; để trống ở nhu cầu HR tạo hoặc nhu cầu cũ.
  confirmedAt: at('confirmed_at'),
  decisionReason: text('decision_reason'),
  decidedAt: at('decided_at'),
  createdById: integer('created_by_id'),
  createdAt: at('created_at').notNull(),
});

// Tiêu chí HR sinh từ JD của nhu cầu; chép sang vị trí khi mở, cùng dạng với rec_criteria.
export const recRequestCriteria = pgTable('rec_request_criteria', {
  id: serial('id').primaryKey(),
  requestId: integer('request_id').notNull().references(() => recRequests.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  groupName: text('group_name').notNull(),
  level: text('level').notNull(),
  weight: integer('weight').notNull(),
  kind: text('kind').$type<CriterionKind>().notNull().default('PREFERRED'),
  interviewOnly: boolean('interview_only').notNull().default(false),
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
  // Chỉ đánh giá khi phỏng vấn (giao tiếp, thái độ...): AI bỏ qua khi chấm CV (chốt 13/12/2026).
  interviewOnly: boolean('interview_only').notNull().default(false),
});

// Câu hỏi chung của vị trí: mọi ứng viên được hỏi như nhau để so sánh công bằng (chốt 13/12/2026).
export const recJobQuestions = pgTable('rec_job_questions', {
  id: serial('id').primaryKey(),
  jobId: integer('job_id').notNull().references(() => recJobs.id, { onDelete: 'cascade' }),
  question: text('question').notNull(),
  expected: text('expected'),
  position: integer('position').notNull(),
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
    // Đồng ý lưu hồ sơ cho cơ hội sau (Luật 91/2025/QH15, chốt 13/12/2026). Không có thì xóa 30 ngày sau khi Loại/Rút.
    retainConsentAt: at('retain_consent_at'),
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
    // Tag kết quả của giai đoạn hiện tại, tách khỏi giai đoạn; chuyển giai đoạn thì xóa (chốt 13/12/2026).
    outcome: text('outcome').$type<Outcome>(),
    employeeId: integer('employee_id').references(() => employees.id),
    rejectionEmailedAt: at('rejection_emailed_at'),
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
  // HR chốt kết quả khi còn phiếu chưa nộp thì phải ghi lý do.
  forceReason: text('force_reason'),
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
    assignedBy: text('assigned_by'),
    assignedAt: at('assigned_at'),
  },
  (t) => [unique('rec_scorecard_once').on(t.interviewId, t.employeeId)],
);

// Khung năng lực chép từ bộ tiêu chí lúc HR tạo phiếu, để sửa bộ tiêu chí sau đó không đổi phiếu (BR-REC-03).
// score null: chưa chấm; unrated: người phỏng vấn chọn "Chưa đánh giá được" (chốt 13/12/2026).
export const recScorecardItems = pgTable('rec_scorecard_items', {
  id: serial('id').primaryKey(),
  scorecardId: integer('scorecard_id').notNull().references(() => recScorecards.id, { onDelete: 'cascade' }),
  criterionName: text('criterion_name').notNull(),
  requirement: text('requirement'),
  weight: integer('weight').notNull(),
  kind: text('kind').$type<CriterionKind>().notNull(),
  score: integer('score'),
  unrated: boolean('unrated').notNull().default(false),
  note: text('note'),
});

// Câu hỏi chung (chép từ vị trí) và câu hỏi riêng (AIE-03, HR, người phỏng vấn) trên từng phiếu; người phỏng vấn sửa, bỏ, thêm được.
export const recScorecardQuestions = pgTable('rec_scorecard_questions', {
  id: serial('id').primaryKey(),
  scorecardId: integer('scorecard_id').notNull().references(() => recScorecards.id, { onDelete: 'cascade' }),
  section: text('section').$type<QuestionSection>().notNull(),
  source: text('source').$type<QuestionSource>().notNull(),
  criterionName: text('criterion_name'),
  question: text('question').notNull(),
  expected: text('expected'),
  answer: text('answer'),
  position: integer('position').notNull(),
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
    language: text('language').$type<Language>().notNull().default('vi'),
    // Lương gross theo tháng (chốt 17/12/2026); thử việc chỉ có khi hợp đồng đầu là Thử việc.
    salary: integer('salary'),
    probationSalary: integer('probation_salary'),
    // Có mã link nghĩa là thư đã gửi tới ứng viên.
    tokenHash: text('token_hash').unique(),
    status: text('status').$type<OfferStatus>().notNull().default('PENDING'),
    draftedById: integer('drafted_by_id').references(() => employees.id),
    draftedBy: text('drafted_by'),
    decisionReason: text('decision_reason'),
    responseNote: text('response_note'),
    respondedAt: at('responded_at'),
    sentBy: text('sent_by'),
    sentAt: at('sent_at'),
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
export type RecScorecard = typeof recScorecards.$inferSelect;
export type RecScorecardItem = typeof recScorecardItems.$inferSelect;
