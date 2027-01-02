import { and, asc, count, desc, eq, getTableColumns, gte, ilike, inArray, isNotNull, isNull, lt, lte, ne, or, sql, type SQL } from 'drizzle-orm';
import { nowStr } from '../../../shared/clock.ts';
import { db, first } from '../../../shared/db.ts';
import { departments, employees, positions, type RequestStatus } from '../../core/models/schema.ts';
import type { ApplicationStage, CriterionKind, RequestSubStatus, Outcome, QuestionSection, QuestionSource, ScorecardStatus } from './policy.ts';
import { recApplications, recCandidates, recCriteria, recCvs, recInterviewers, recInterviews, recJobQuestions, recJobs, recOffers, recRequestCriteria, recRequests, recScorecardItems, recScorecardQuestions, recScorecards, recStageHistory, type RecApplication, type RecJob } from './schema.ts';

export type RequestInput = Pick<typeof recRequests.$inferInsert, 'departmentId' | 'positionId' | 'quantity' | 'reason' | 'replacedEmployeeId' | 'neededBy' | 'summary' | 'description' | 'requirements' | 'benefits'>;

const hiredOfRequest = sql<number>`(SELECT count(*)::int FROM ${recApplications} a JOIN ${recJobs} j ON j.id = a.job_id WHERE j.request_id = ${recRequests.id} AND a.stage = 'HIRED')`;
// Số người đã mở thành vị trí (vị trí chưa đóng), để biết nhu cầu đã duyệt còn chờ mở vị trí không (BR-REC-02).
const allocatedOfRequest = sql<number>`(SELECT coalesce(sum(j.quantity), 0)::int FROM ${recJobs} j WHERE j.request_id = ${recRequests.id} AND j.status <> 'CLOSED')`;
// Các vị trí mở từ nhu cầu: nhìn nhu cầu là biết đang tuyển tới đâu, không thêm trạng thái cho nhu cầu (chốt 22/12/2026).
export type RequestJob = { id: number; title: string; status: RecJob['status']; quantity: number };
const jobsOfRequest = sql<RequestJob[]>`(SELECT coalesce(json_agg(json_build_object('id', j.id, 'title', j.title, 'status', j.status, 'quantity', j.quantity) ORDER BY j.id), '[]'::json) FROM ${recJobs} j WHERE j.request_id = ${recRequests.id})`;

export const findRequest = (id: number) => first(db().select().from(recRequests).where(eq(recRequests.id, id)));
// Điều kiện lọc theo phạm vi dữ liệu; service chỉ chuyển tiếp, không tự viết điều kiện SQL. undefined là không giới hạn.
export type RowScope = SQL | undefined;
export const requestsInDepartments = (departmentIds: number[]): RowScope => inArray(recRequests.departmentId, departmentIds);
// orAlso: thêm phần được phân công ở phòng khác.
export const jobsInDepartments = (departmentIds: number[], orAlso?: RowScope): RowScope => or(inArray(recJobs.departmentId, departmentIds), orAlso);

export const listRequests = (scope: RowScope, id?: number) =>
  db()
    .select({ ...getTableColumns(recRequests), departmentName: departments.name, positionName: positions.name, createdByName: employees.fullName, hired: hiredOfRequest, allocated: allocatedOfRequest, jobs: jobsOfRequest })
    .from(recRequests)
    .innerJoin(departments, eq(departments.id, recRequests.departmentId))
    .innerJoin(positions, eq(positions.id, recRequests.positionId))
    .leftJoin(employees, eq(employees.id, recRequests.createdById))
    .where(and(scope, id ? eq(recRequests.id, id) : undefined))
    .orderBy(desc(recRequests.id));
export async function insertRequest(values: RequestInput & { code: string; status: RequestStatus; subStatus: RequestSubStatus | null; createdById: number | null }) {
  const [row] = await db().insert(recRequests).values({ ...values, createdAt: nowStr() }).returning();
  return row;
}
export const requestCriteriaOf = (requestId: number) => db().select().from(recRequestCriteria).where(eq(recRequestCriteria.requestId, requestId)).orderBy(asc(recRequestCriteria.id));
export async function replaceRequestCriteria(requestId: number, items: { name: string; groupName: string; level: string; weight: number; kind: CriterionKind; interviewOnly?: boolean }[]) {
  await db().delete(recRequestCriteria).where(eq(recRequestCriteria.requestId, requestId));
  if (items.length) await db().insert(recRequestCriteria).values(items.map((i) => ({ ...i, requestId })));
}
export const updateRequest = (id: number, data: Partial<typeof recRequests.$inferInsert>) => db().update(recRequests).set(data).where(eq(recRequests.id, id));
export const pendingRequests = () =>
  db()
    .select({ ...getTableColumns(recRequests), departmentName: departments.name, positionName: positions.name })
    .from(recRequests)
    .innerJoin(departments, eq(departments.id, recRequests.departmentId))
    .innerJoin(positions, eq(positions.id, recRequests.positionId))
    .where(and(eq(recRequests.status, 'PENDING'), isNull(recRequests.subStatus)))
    .orderBy(asc(recRequests.id));
export const allocatedQuantity = async (requestId: number, exceptJobId?: number) =>
  Number((await db().select({ n: sql<number>`coalesce(sum(${recJobs.quantity}), 0)::int` }).from(recJobs).where(and(eq(recJobs.requestId, requestId), ne(recJobs.status, 'CLOSED'), exceptJobId ? ne(recJobs.id, exceptJobId) : undefined)))[0].n);
export const requestHiredCount = async (requestId: number) =>
  (await db().select({ n: count() }).from(recApplications).innerJoin(recJobs, eq(recJobs.id, recApplications.jobId)).where(and(eq(recJobs.requestId, requestId), eq(recApplications.stage, 'HIRED'))))[0].n;

export type JobInput = Pick<typeof recJobs.$inferInsert, 'title' | 'departmentId' | 'positionId' | 'quantity' | 'description' | 'requirements' | 'benefits' | 'deadline' | 'ownerId' | 'requestId' | 'workType' | 'workplace' | 'salaryMin' | 'salaryMax' | 'experience' | 'educationLevel'>;

export const findJob = (id: number) => first(db().select().from(recJobs).where(eq(recJobs.id, id)));
export async function insertJob(values: JobInput & { code: string }) {
  const [row] = await db().insert(recJobs).values({ ...values, createdAt: nowStr() }).returning();
  return row;
}
export const updateJob = (id: number, data: Partial<RecJob>) => db().update(recJobs).set(data).where(eq(recJobs.id, id));

const stageCounts = sql<Record<string, number>>`(SELECT coalesce(jsonb_object_agg(stage, n), '{}') FROM (SELECT stage, count(*)::int AS n FROM ${recApplications} a WHERE a.job_id = ${recJobs.id} GROUP BY stage) s)`;
export const listJobs = (scope: RowScope, id?: number) =>
  db()
    .select({ ...getTableColumns(recJobs), departmentName: departments.name, positionName: positions.name, ownerName: employees.fullName, stageCounts })
    .from(recJobs)
    .innerJoin(departments, eq(departments.id, recJobs.departmentId))
    .innerJoin(positions, eq(positions.id, recJobs.positionId))
    .leftJoin(employees, eq(employees.id, recJobs.ownerId))
    .where(and(scope, id ? eq(recJobs.id, id) : undefined))
    .orderBy(desc(recJobs.id));

export const criteriaOf = (jobId: number) => db().select().from(recCriteria).where(eq(recCriteria.jobId, jobId)).orderBy(asc(recCriteria.id));
export async function replaceCriteria(jobId: number, items: { name: string; groupName: string; level: string; weight: number; kind: CriterionKind; interviewOnly?: boolean }[]) {
  await db().delete(recCriteria).where(eq(recCriteria.jobId, jobId));
  if (items.length) await db().insert(recCriteria).values(items.map((i) => ({ ...i, jobId })));
}

export const findCandidate = (id: number) => first(db().select().from(recCandidates).where(eq(recCandidates.id, id)));
export const duplicateCandidate = (email: string | null, phone: string | null, exceptId?: number) =>
  first(
    db()
      .select()
      .from(recCandidates)
      .where(and(isNull(recCandidates.anonymized), or(email ? eq(recCandidates.email, email) : undefined, phone ? eq(recCandidates.phone, phone) : undefined), exceptId ? ne(recCandidates.id, exceptId) : undefined)),
  );
export async function insertCandidate(values: Omit<typeof recCandidates.$inferInsert, 'id' | 'createdAt'>) {
  const [row] = await db().insert(recCandidates).values({ ...values, createdAt: nowStr() }).returning();
  return row;
}
export const updateCandidate = (id: number, data: Partial<typeof recCandidates.$inferInsert>) => db().update(recCandidates).set(data).where(eq(recCandidates.id, id));

export const findApplication = (id: number) => first(db().select().from(recApplications).where(eq(recApplications.id, id)));
export const applicationOf = (candidateId: number, jobId: number) =>
  first(db().select().from(recApplications).where(and(eq(recApplications.candidateId, candidateId), eq(recApplications.jobId, jobId))));
export async function insertApplication(values: { candidateId: number; jobId: number; stage: ApplicationStage }) {
  const [row] = await db().insert(recApplications).values({ ...values, stageAt: nowStr(), createdAt: nowStr() }).returning();
  return row;
}
export const updateApplication = (id: number, data: Partial<RecApplication>) => db().update(recApplications).set(data).where(eq(recApplications.id, id));
export const addStageHistory = (values: { applicationId: number; fromStage: ApplicationStage | null; toStage: ApplicationStage; actorName: string; reason?: string | null }) =>
  db().insert(recStageHistory).values({ ...values, at: nowStr() });
export const stageHistory = (applicationId: number) => db().select().from(recStageHistory).where(eq(recStageHistory.applicationId, applicationId)).orderBy(asc(recStageHistory.id));
export const hiredCount = async (jobId: number) => (await db().select({ n: count() }).from(recApplications).where(and(eq(recApplications.jobId, jobId), eq(recApplications.stage, 'HIRED'))))[0].n;
export const openApplicationsOfJob = (jobId: number) =>
  db().select().from(recApplications).where(and(eq(recApplications.jobId, jobId), inArray(recApplications.stage, ['CONFIRMING', 'NEW', 'SCREENING', 'INTERVIEW', 'OFFER'])));

// Ứng viên đã nhận thư mời của lần Mời nhận việc hiện tại; thư nhận ở lần trước (không đến, mở lại) không tính.
const offerAccepted = sql<boolean>`EXISTS (SELECT 1 FROM ${recOffers} o WHERE o.application_id = ${recApplications.id} AND o.status = 'ACCEPTED' AND o.created_at >= ${recApplications.stageAt})`;

const applicationColumns = {
  ...getTableColumns(recApplications),
  fullName: recCandidates.fullName,
  email: recCandidates.email,
  phone: recCandidates.phone,
  source: recCandidates.source,
  note: recCandidates.note,
  retainConsentAt: recCandidates.retainConsentAt,
  birthDate: recCandidates.birthDate,
  gender: recCandidates.gender,
  address: recCandidates.address,
  currentCompany: recCandidates.currentCompany,
  currentTitle: recCandidates.currentTitle,
  yearsExperience: recCandidates.yearsExperience,
  educationLevel: recCandidates.educationLevel,
  school: recCandidates.school,
  major: recCandidates.major,
  expectedSalary: recCandidates.expectedSalary,
  availableDate: recCandidates.availableDate,
  profileLink: recCandidates.profileLink,
  jobTitle: recJobs.title,
  departmentId: recJobs.departmentId,
  offerAccepted,
};
const applicationView = () =>
  db().select(applicationColumns).from(recApplications).innerJoin(recCandidates, eq(recCandidates.id, recApplications.candidateId)).innerJoin(recJobs, eq(recJobs.id, recApplications.jobId));

export const findApplicationView = (id: number) => first(applicationView().where(eq(recApplications.id, id)));
export const applicationsOfJob = (jobId: number) => applicationView().where(eq(recApplications.jobId, jobId)).orderBy(desc(recApplications.stageAt));
export const applicationsOfCandidate = (candidateId: number) => applicationView().where(eq(recApplications.candidateId, candidateId));

export interface CandidateFilter {
  id?: number;
  q?: string;
  jobId?: number;
  stage?: ApplicationStage;
  source?: string;
  outcome?: Outcome;
  from?: string;
  to?: string;
}
export const searchApplications = (scope: RowScope, f: CandidateFilter) =>
  applicationView()
    .where(
      and(
        scope,
        f.id ? eq(recApplications.id, f.id) : undefined,
        f.q ? or(ilike(recCandidates.fullName, `%${f.q}%`), ilike(recCandidates.email, `%${f.q}%`), ilike(recCandidates.phone, `%${f.q}%`)) : undefined,
        f.jobId ? eq(recApplications.jobId, f.jobId) : undefined,
        f.stage ? eq(recApplications.stage, f.stage) : undefined,
        f.outcome ? eq(recApplications.outcome, f.outcome) : undefined,
        f.source ? eq(recCandidates.source, f.source) : undefined,
        f.from ? gte(recApplications.createdAt, `${f.from} 00:00:00`) : undefined,
        f.to ? lte(recApplications.createdAt, `${f.to} 23:59:59`) : undefined,
      ),
    )
    .orderBy(desc(recApplications.id))
    .limit(300);

export const cvsOf = (applicationId: number) => db().select().from(recCvs).where(eq(recCvs.applicationId, applicationId)).orderBy(desc(recCvs.version));
export async function addCv(applicationId: number, fileId: number) {
  const version = ((await cvsOf(applicationId))[0]?.version ?? 0) + 1;
  await db().insert(recCvs).values({ applicationId, fileId, version, createdAt: nowStr() });
}
export const deleteCvsOf = (applicationId: number) => db().delete(recCvs).where(eq(recCvs.applicationId, applicationId));
// Bảng của AIE và lịch sử giai đoạn xóa theo khóa ngoại cascade.
export const deleteApplication = (id: number) => db().delete(recApplications).where(eq(recApplications.id, id));
export const deleteCandidate = (id: number) => db().delete(recCandidates).where(eq(recCandidates.id, id));

export const findInterview = (id: number) => first(db().select().from(recInterviews).where(eq(recInterviews.id, id)));
export const interviewsOf = (applicationId: number) => db().select().from(recInterviews).where(eq(recInterviews.applicationId, applicationId)).orderBy(asc(recInterviews.round));
export const isInterviewer = async (employeeId: number) => Boolean(await first(db().select({ id: recInterviewers.interviewId }).from(recInterviewers).where(eq(recInterviewers.employeeId, employeeId)).limit(1)));
export const interviewerIds = async (interviewId: number) =>
  (await db().select({ id: recInterviewers.employeeId }).from(recInterviewers).where(eq(recInterviewers.interviewId, interviewId))).map((r) => r.id);
export async function insertInterview(values: Omit<typeof recInterviews.$inferInsert, 'id' | 'createdAt'>, interviewers: number[]) {
  const [row] = await db().insert(recInterviews).values({ ...values, createdAt: nowStr() }).returning();
  await db().insert(recInterviewers).values(interviewers.map((employeeId) => ({ interviewId: row.id, employeeId })));
  return row;
}
export const updateInterview = (id: number, data: Partial<typeof recInterviews.$inferInsert>) => db().update(recInterviews).set(data).where(eq(recInterviews.id, id));
export async function replaceInterviewers(id: number, interviewers: number[]) {
  await db().delete(recInterviewers).where(eq(recInterviewers.interviewId, id));
  await db().insert(recInterviewers).values(interviewers.map((employeeId) => ({ interviewId: id, employeeId })));
}
export const scheduledInterviewsOf = (applicationId: number) => db().select().from(recInterviews).where(and(eq(recInterviews.applicationId, applicationId), eq(recInterviews.status, 'SCHEDULED')));

// REC-04: vòng đã lên lịch của các interviewer trong khoảng ngày.
export const scheduledOf = (employeeIds: number[], from: string, to: string) =>
  db()
    .select({ employeeId: recInterviewers.employeeId, startAt: recInterviews.startAt, durationMinutes: recInterviews.durationMinutes })
    .from(recInterviews)
    .innerJoin(recInterviewers, eq(recInterviewers.interviewId, recInterviews.id))
    .where(and(eq(recInterviews.status, 'SCHEDULED'), inArray(recInterviewers.employeeId, employeeIds), gte(recInterviews.startAt, `${from} 00:00:00`), lte(recInterviews.startAt, `${to} 23:59:59`)));

export const conflictingInterviews =(employeeIds: number[], startAt: string, durationMinutes: number, exceptId?: number) =>
  db()
    .select({ id: recInterviews.id, startAt: recInterviews.startAt, durationMinutes: recInterviews.durationMinutes, employeeId: recInterviewers.employeeId, fullName: employees.fullName })
    .from(recInterviews)
    .innerJoin(recInterviewers, eq(recInterviewers.interviewId, recInterviews.id))
    .innerJoin(employees, eq(employees.id, recInterviewers.employeeId))
    .where(
      and(
        eq(recInterviews.status, 'SCHEDULED'),
        inArray(recInterviewers.employeeId, employeeIds),
        exceptId ? ne(recInterviews.id, exceptId) : undefined,
        sql`${recInterviews.startAt} < ${startAt}::timestamp + make_interval(mins => ${durationMinutes})`,
        sql`${startAt}::timestamp < ${recInterviews.startAt} + make_interval(mins => ${recInterviews.durationMinutes})`,
      ),
    );

const interviewColumns = { ...getTableColumns(recInterviews), fullName: recCandidates.fullName, jobTitle: recJobs.title, departmentId: recJobs.departmentId };
const interviewView = () =>
  db()
    .select(interviewColumns)
    .from(recInterviews)
    .innerJoin(recApplications, eq(recApplications.id, recInterviews.applicationId))
    .innerJoin(recCandidates, eq(recCandidates.id, recApplications.candidateId))
    .innerJoin(recJobs, eq(recJobs.id, recApplications.jobId));
export const findInterviewView = (id: number) => first(interviewView().where(eq(recInterviews.id, id)));
export const listInterviews = (scope: RowScope, from: string, to: string) =>
  interviewView().where(and(scope, gte(recInterviews.startAt, `${from} 00:00:00`), lte(recInterviews.startAt, `${to} 23:59:59`))).orderBy(asc(recInterviews.startAt));
export const interviewsAssignedTo = (employeeId: number) =>
  sql`${recInterviews.id} IN (SELECT interview_id FROM ${recInterviewers} WHERE employee_id = ${employeeId})`;
export const applicationsAssignedTo = (employeeId: number, cutoff: string) =>
  sql`${recApplications.id} IN (SELECT i.application_id FROM ${recInterviews} i JOIN ${recInterviewers} r ON r.interview_id = i.id WHERE r.employee_id = ${employeeId} AND i.start_at >= ${cutoff}::timestamp)`;
export const jobsAssignedTo = (employeeId: number) =>
  sql`${recJobs.id} IN (SELECT a.job_id FROM ${recApplications} a JOIN ${recInterviews} i ON i.application_id = a.id JOIN ${recInterviewers} r ON r.interview_id = i.id WHERE r.employee_id = ${employeeId})`;
export const dueReminders = (until: string) =>
  db().select().from(recInterviews).where(and(eq(recInterviews.status, 'SCHEDULED'), isNull(recInterviews.reminded), lte(recInterviews.startAt, until), gte(recInterviews.startAt, nowStr())));

export const findScorecard = (interviewId: number, employeeId: number) =>
  first(db().select().from(recScorecards).where(and(eq(recScorecards.interviewId, interviewId), eq(recScorecards.employeeId, employeeId))));
export const scorecardById = (id: number) => first(db().select().from(recScorecards).where(eq(recScorecards.id, id)));
export const scorecardItems = (scorecardId: number) => db().select().from(recScorecardItems).where(eq(recScorecardItems.scorecardId, scorecardId)).orderBy(asc(recScorecardItems.id));

export const scorecardsOfInterview = (interviewId: number) => db().select().from(recScorecards).where(eq(recScorecards.interviewId, interviewId));
export const scorecardQuestions = (scorecardId: number) => db().select().from(recScorecardQuestions).where(eq(recScorecardQuestions.scorecardId, scorecardId)).orderBy(asc(recScorecardQuestions.section), asc(recScorecardQuestions.position));

export interface NewQuestion {
  section: QuestionSection;
  source: QuestionSource;
  criterionName: string | null;
  question: string;
  expected: string | null;
  answer?: string | null;
}
// HR tạo phiếu: chép khung năng lực và câu hỏi vào phiếu của từng người phỏng vấn.
export async function insertScorecard(values: { interviewId: number; employeeId: number; assignedBy: string }, items: { criterionName: string; requirement: string | null; weight: number; kind: CriterionKind }[], questions: NewQuestion[]) {
  const [row] = await db().insert(recScorecards).values({ ...values, status: 'DRAFT', assignedAt: nowStr() }).returning();
  if (items.length) await db().insert(recScorecardItems).values(items.map((i) => ({ ...i, scorecardId: row.id })));
  await replaceScorecardQuestions(row.id, questions);
  return row;
}
export async function replaceScorecardQuestions(scorecardId: number, questions: NewQuestion[]) {
  await db().delete(recScorecardQuestions).where(eq(recScorecardQuestions.scorecardId, scorecardId));
  if (questions.length) await db().insert(recScorecardQuestions).values(questions.map((q, position) => ({ ...q, answer: q.answer ?? null, scorecardId, position })));
}
export async function appendScorecardQuestions(scorecardId: number, questions: NewQuestion[]) {
  const start = (await scorecardQuestions(scorecardId)).length;
  if (questions.length) await db().insert(recScorecardQuestions).values(questions.map((q, i) => ({ ...q, answer: null, scorecardId, position: start + i })));
}
export const updateScorecardItem = (id: number, scorecardId: number, values: { score: number | null; unrated: boolean; note: string | null }) =>
  db().update(recScorecardItems).set(values).where(and(eq(recScorecardItems.id, id), eq(recScorecardItems.scorecardId, scorecardId)));
export const updateScorecard = (id: number, values: Partial<typeof recScorecards.$inferInsert>) => db().update(recScorecards).set(values).where(eq(recScorecards.id, id));
export const deleteScorecard = (id: number) => db().delete(recScorecards).where(eq(recScorecards.id, id));
export const setScorecardStatus = (id: number, status: ScorecardStatus) => db().update(recScorecards).set({ status, submittedAt: null }).where(eq(recScorecards.id, id));
// Hồ sơ mà người này còn phiếu chưa nộp ở vòng chưa chốt: chưa được thấy điểm AI, điểm và phiếu của người khác (chốt 13/12/2026).
export const draftScorecardApplications = async (employeeId: number) =>
  (
    await db()
      .selectDistinct({ id: recInterviews.applicationId })
      .from(recScorecards)
      .innerJoin(recInterviews, eq(recInterviews.id, recScorecards.interviewId))
      .where(and(eq(recScorecards.employeeId, employeeId), eq(recScorecards.status, 'DRAFT'), eq(recInterviews.status, 'SCHEDULED')))
  ).map((r) => r.id);

// Câu hỏi chung của vị trí.
export const jobQuestions = (jobId: number) => db().select().from(recJobQuestions).where(eq(recJobQuestions.jobId, jobId)).orderBy(asc(recJobQuestions.position));
export async function replaceJobQuestions(jobId: number, questions: { question: string; expected: string | null }[]) {
  await db().delete(recJobQuestions).where(eq(recJobQuestions.jobId, jobId));
  if (questions.length) await db().insert(recJobQuestions).values(questions.map((q, position) => ({ ...q, jobId, position })));
}
// Kết quả vòng Hoàn thành mới nhất, làm tag của hồ sơ ở giai đoạn Phỏng vấn.
export const latestRoundResult = async (applicationId: number): Promise<Outcome | null> =>
  (await db().select({ result: recInterviews.result }).from(recInterviews).where(and(eq(recInterviews.applicationId, applicationId), eq(recInterviews.status, 'DONE'))).orderBy(desc(recInterviews.round)).limit(1))[0]?.result ?? null;

// Mỗi vòng Hoàn thành ghép với từng phiếu đã nộp, cho BR-REC-10.
export const doneRoundScores = (applicationIds: number[]) =>
  db()
    .select({ applicationId: recInterviews.applicationId, round: recInterviews.round, score: recScorecards.score })
    .from(recInterviews)
    .leftJoin(recScorecards, and(eq(recScorecards.interviewId, recInterviews.id), eq(recScorecards.status, 'SUBMITTED')))
    .where(and(applicationIds.length ? inArray(recInterviews.applicationId, applicationIds) : sql`false`, eq(recInterviews.status, 'DONE')));

// Dữ liệu cho trạng thái phụ: vòng chưa chốt, và thư mời theo thứ tự mới nhất trước.
export const openRoundsOf = (applicationIds: number[]) =>
  db()
    .select({ applicationId: recInterviews.applicationId, startAt: recInterviews.startAt, durationMinutes: recInterviews.durationMinutes })
    .from(recInterviews)
    .where(and(applicationIds.length ? inArray(recInterviews.applicationId, applicationIds) : sql`false`, eq(recInterviews.status, 'SCHEDULED')));
export const offerStatusesOf = (applicationIds: number[]) =>
  db()
    .select({ applicationId: recOffers.applicationId, status: recOffers.status })
    .from(recOffers)
    .innerJoin(recApplications, eq(recApplications.id, recOffers.applicationId))
    .where(and(applicationIds.length ? inArray(recOffers.applicationId, applicationIds) : sql`false`, gte(recOffers.createdAt, recApplications.stageAt)))
    .orderBy(desc(recOffers.id));

export const scorecardsOfApplication = (applicationId: number) =>
  db()
    .select({ scorecard: recScorecards, round: recInterviews.round, interviewName: recInterviews.name, interviewerName: employees.fullName })
    .from(recScorecards)
    .innerJoin(recInterviews, eq(recInterviews.id, recScorecards.interviewId))
    .innerJoin(employees, eq(employees.id, recScorecards.employeeId))
    .where(eq(recInterviews.applicationId, applicationId))
    .orderBy(asc(recInterviews.round));

export const overdueScorecardInterviews = (before: string) =>
  db().select().from(recInterviews).where(and(eq(recInterviews.status, 'SCHEDULED'), lte(recInterviews.startAt, before)));

// BR-REC-15: hồ sơ kết thúc quá hạn lưu mà ứng viên không còn hồ sơ đang hoạt động.
// keptCutoff: ứng viên đồng ý lưu hồ sơ; dropCutoff: không đồng ý (chốt 13/12/2026).
export const expiredApplications = (keptCutoff: string, dropCutoff: string) =>
  db()
    .select({ id: recApplications.id, candidateId: recApplications.candidateId })
    .from(recApplications)
    .innerJoin(recCandidates, eq(recCandidates.id, recApplications.candidateId))
    .where(
      and(
        inArray(recApplications.stage, ['REJECTED', 'WITHDRAWN']),
        or(and(isNotNull(recCandidates.retainConsentAt), lte(recApplications.endedAt, keptCutoff)), and(isNull(recCandidates.retainConsentAt), lte(recApplications.endedAt, dropCutoff))),
        sql`NOT EXISTS (SELECT 1 FROM ${recApplications} o WHERE o.candidate_id = ${recApplications.candidateId} AND o.stage IN ('CONFIRMING', 'NEW', 'SCREENING', 'INTERVIEW', 'OFFER', 'HIRED'))`,
      ),
    );


// --- REC-06: thư mời nhận việc ---------------------------------------------------

export async function insertOffer(values: Omit<typeof recOffers.$inferInsert, 'id' | 'createdAt' | 'status'>) {
  const [row] = await db().insert(recOffers).values({ ...values, createdAt: nowStr() }).returning();
  return row;
}
export const findOffer = (id: number) => first(db().select().from(recOffers).where(eq(recOffers.id, id)));
export const findOfferByToken = (tokenHash: string) => first(db().select().from(recOffers).where(eq(recOffers.tokenHash, tokenHash)));
export const offersOf = (applicationId: number) => db().select().from(recOffers).where(eq(recOffers.applicationId, applicationId)).orderBy(desc(recOffers.id));
// Thư còn hiệu lực: đang soạn duyệt, đã duyệt chờ gửi hoặc đang chờ ứng viên trả lời.
export const activeOfferOf = (applicationId: number) => first(db().select().from(recOffers).where(and(eq(recOffers.applicationId, applicationId), inArray(recOffers.status, ['PENDING', 'APPROVED', 'SENT']))));
export const pendingOffers = () =>
  db()
    .select({ offer: recOffers, candidateName: recCandidates.fullName, jobTitle: recJobs.title })
    .from(recOffers)
    .innerJoin(recApplications, eq(recApplications.id, recOffers.applicationId))
    .innerJoin(recCandidates, eq(recCandidates.id, recApplications.candidateId))
    .innerJoin(recJobs, eq(recJobs.id, recApplications.jobId))
    .where(eq(recOffers.status, 'PENDING'))
    .orderBy(asc(recOffers.createdAt));
export const acceptedOfferOf = (applicationId: number) =>
  first(db().select().from(recOffers).where(and(eq(recOffers.applicationId, applicationId), eq(recOffers.status, 'ACCEPTED'))).orderBy(desc(recOffers.id)));
export const updateOffer = (id: number, data: Partial<typeof recOffers.$inferInsert>) => db().update(recOffers).set(data).where(eq(recOffers.id, id));
export const overdueOffers = (date: string) => db().select().from(recOffers).where(and(eq(recOffers.status, 'SENT'), lt(recOffers.deadline, date)));

// --- REC-07: số liệu báo cáo -----------------------------------------------------

export const reportApplications = (from: string, to: string, jobId?: number) =>
  db()
    .select({
      id: recApplications.id,
      jobId: recApplications.jobId,
      jobTitle: recJobs.title,
      source: recCandidates.source,
      stage: recApplications.stage,
      endReason: recApplications.endReason,
      aiScore: recApplications.aiScore,
      aiConfirmed: recApplications.aiConfirmed,
      createdAt: recApplications.createdAt,
    })
    .from(recApplications)
    .innerJoin(recCandidates, eq(recCandidates.id, recApplications.candidateId))
    .innerJoin(recJobs, eq(recJobs.id, recApplications.jobId))
    .where(and(gte(recApplications.createdAt, `${from} 00:00:00`), lte(recApplications.createdAt, `${to} 23:59:59`), jobId ? eq(recApplications.jobId, jobId) : undefined));

export const historyOfApplications = (ids: number[]) =>
  ids.length ? db().select({ applicationId: recStageHistory.applicationId, toStage: recStageHistory.toStage, at: recStageHistory.at }).from(recStageHistory).where(inArray(recStageHistory.applicationId, ids)) : Promise.resolve([]);
export const offersOfApplications = (ids: number[]) =>
  ids.length ? db().select({ applicationId: recOffers.applicationId, status: recOffers.status }).from(recOffers).where(and(inArray(recOffers.applicationId, ids), isNotNull(recOffers.tokenHash))) : Promise.resolve([]);

// HOME-02: vòng đã tới giờ mà interviewer chưa nộp phiếu đánh giá.
export const pendingScorecardsOf = (employeeId: number, now: string) =>
  db()
    .select({ interviewId: recInterviews.id, name: recInterviews.name, startAt: recInterviews.startAt, applicationId: recInterviews.applicationId, candidateName: recCandidates.fullName })
    .from(recInterviews)
    .innerJoin(recInterviewers, and(eq(recInterviewers.interviewId, recInterviews.id), eq(recInterviewers.employeeId, employeeId)))
    .innerJoin(recApplications, eq(recApplications.id, recInterviews.applicationId))
    .innerJoin(recCandidates, eq(recCandidates.id, recApplications.candidateId))
    // Chỉ phiếu HR đã giao mà chưa nộp; vòng đã chốt thì phiếu bị khóa.
    .innerJoin(recScorecards, and(eq(recScorecards.interviewId, recInterviews.id), eq(recScorecards.employeeId, employeeId), eq(recScorecards.status, 'DRAFT')))
    .where(and(eq(recInterviews.status, 'SCHEDULED'), lte(recInterviews.startAt, now)))
    .orderBy(asc(recInterviews.startAt));
export const sentOffersCount = async () => (await db().select({ n: count() }).from(recOffers).where(eq(recOffers.status, 'SENT')))[0].n;

// AIE-04: hồ sơ của ứng viên chưa ẩn danh, để lọc kho hồ sơ.
export const poolApplications = () =>
  db()
    .select({ id: recApplications.id, candidateId: recApplications.candidateId, jobId: recApplications.jobId, stage: recApplications.stage, endReason: recApplications.endReason, endedAt: recApplications.endedAt, fullName: recCandidates.fullName, jobTitle: recJobs.title })
    .from(recApplications)
    .innerJoin(recCandidates, eq(recCandidates.id, recApplications.candidateId))
    .innerJoin(recJobs, eq(recJobs.id, recApplications.jobId))
    // Kho hồ sơ AIE-04 chỉ gồm ứng viên đồng ý lưu hồ sơ cho cơ hội sau (chốt 13/12/2026).
    .where(and(isNull(recCandidates.anonymized), isNotNull(recCandidates.retainConsentAt)));
