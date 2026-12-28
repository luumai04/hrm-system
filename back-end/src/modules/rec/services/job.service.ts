import { t } from '../../../shared/i18n/index.ts';
import type { Actor } from '../../../shared/actor.ts';
import { audit } from '../../../shared/audit.ts';
import { nowStr } from '../../../shared/clock.ts';
import { tx } from '../../../shared/db.ts';
import { fail, forbidden, notFound } from '../../../shared/errors.ts';
import type { EventBus } from '../../../shared/events.ts';
import type { Notifier } from '../../../shared/notifier.ts';
import { requestCode } from '../../../shared/sequence.ts';
import { criteriaProblem, jobMachine, type CriterionInput } from '../models/policy.ts';
import * as repo from '../models/rec.repo.ts';
import type { RecJob } from '../models/schema.ts';
import type { CandidateEnder } from './candidate.service.ts';
import { recScope } from './scope.ts';

interface Deps {
  events: EventBus;
  notifier: Notifier;
  closeOpenApplications: CandidateEnder;
}

const MAX_JOB_QUESTIONS = 20;

export type JobService = ReturnType<typeof createJobService>;

// Vị trí tuyển dụng: JD, bộ tiêu chí, câu hỏi chung, mở và đóng vị trí.
export function createJobService({ events, notifier, closeOpenApplications }: Deps) {
  // BR-REC-02: tổng số lượng các vị trí từ một nhu cầu không vượt số lượng của nhu cầu.
  async function assertRequestQuota(requestId: number | null | undefined, quantity: number, exceptJobId?: number) {
    if (!requestId) return;
    const request = (await repo.findRequest(requestId)) ?? notFound('Yêu cầu tuyển dụng');
    if (request.status !== 'APPROVED') fail('VALIDATION', 'Chỉ mở vị trí từ yêu cầu tuyển dụng đã duyệt.');
    if ((await repo.allocatedQuantity(requestId, exceptJobId)) + quantity > request.quantity) {
      fail('VALIDATION', t('Tổng số lượng các vị trí vượt số lượng của yêu cầu tuyển dụng ({quantity}).', { quantity: request.quantity }));
    }
  }

  function assertSalaryRange(data: repo.JobInput) {
    if (data.salaryMin && data.salaryMax && data.salaryMin > data.salaryMax) fail('VALIDATION', 'Mức lương từ phải nhỏ hơn hoặc bằng mức lương đến.');
  }

  async function createJob(actor: Actor, data: repo.JobInput) {
    assertSalaryRange(data);
    await assertRequestQuota(data.requestId, data.quantity);
    const request = data.requestId ? await repo.findRequest(data.requestId) : undefined;
    // JD HR nhập ở vị trí được giữ; phần để trống lấy từ nhu cầu (chốt 22/12/2026).
    const fromRequest = (own: string | null | undefined, inherited: string | null | undefined) => own?.trim() || inherited || null;
    const row = await repo.insertJob({
      ...data,
      description: fromRequest(data.description, request?.description),
      requirements: fromRequest(data.requirements, request?.requirements),
      benefits: fromRequest(data.benefits, request?.benefits),
      code: await requestCode('VT'),
    });
    const inherited = request ? await repo.requestCriteriaOf(request.id) : [];
    if (inherited.length) await replaceCriteria(row, inherited.map(({ name, groupName, level, weight, kind, interviewOnly }) => ({ name, groupName, level, weight, kind, interviewOnly })));
    await audit(actor, 'Tạo vị trí tuyển dụng', 'rec.job', row.id, null, data);
    if (request) await notifier.toEmployees([request.createdById], () => ({ code: 'NTF-REC-02', title: t('Vị trí {title} đã được mở từ yêu cầu tuyển dụng của bạn', { title: row.title }) }));
    return row;
  }

  async function updateJob(actor: Actor, id: number, data: repo.JobInput) {
    const before = (await repo.findJob(id)) ?? notFound('Vị trí');
    if (before.status === 'CLOSED') fail('VALIDATION', 'Vị trí đã đóng.');
    assertSalaryRange(data);
    await assertRequestQuota(data.requestId, data.quantity, id);
    await repo.updateJob(id, data);
    await audit(actor, 'Sửa vị trí tuyển dụng', 'rec.job', id, before, data);
    if ((['description', 'requirements', 'benefits'] as const).some((k) => (before[k] ?? null) !== (data[k] ?? null))) await tellRequestCreator(before, 'đã sửa JD');
    return repo.findJob(id);
  }

  async function assertOpenable(job: RecJob) {
    if (!job.description?.trim() || !job.requirements?.trim() || !job.benefits?.trim()) fail('VALIDATION', 'Cần đủ 3 phần JD: Mô tả công việc, Yêu cầu ứng viên, Quyền lợi.');
    const problem = criteriaProblem(await repo.criteriaOf(job.id));
    if (problem) fail('MSG-REC-01', problem);
  }

  // Đóng vị trí: hồ sơ chưa kết thúc tự chuyển Loại, vòng đã lên lịch bị hủy (BR-REC-16).
  function changeJobStatus(actor: Actor, id: number, action: 'OPEN' | 'PAUSE' | 'CLOSE') {
    return tx(async () => {
      const job = (await repo.findJob(id)) ?? notFound('Vị trí');
      const status = jobMachine.next(job.status, action);
      if (action === 'OPEN') await assertOpenable(job);
      if (action === 'CLOSE') await closeOpenApplications(actor, id);
      await repo.updateJob(id, { status, openedAt: job.openedAt ?? (action === 'OPEN' ? nowStr() : null), closedAt: action === 'CLOSE' ? nowStr() : null });
      await audit(actor, 'Đổi trạng thái vị trí', 'rec.job', id, job.status, status);
      if (action === 'CLOSE' && job.requestId) {
        const request = await repo.findRequest(job.requestId);
        await notifier.toEmployees([request?.createdById], () => ({ code: 'NTF-REC-02', title: t('Vị trí {title} đã đóng', { title: job.title }) }));
      }
      return repo.findJob(id);
    });
  }

  // Vị trí đã mở mà HR sửa JD hoặc tiêu chí thì người tạo nhu cầu được báo, không cần duyệt lại (chốt 22/12/2026).
  async function tellRequestCreator(job: RecJob, what: string) {
    if (!job.requestId || job.status === 'DRAFT') return;
    const request = await repo.findRequest(job.requestId);
    await notifier.toEmployees([request?.createdById], () => ({ code: 'NTF-REC-15', title: t('Vị trí {title} {what}', { title: job.title, what }), body: t('Vị trí mở từ yêu cầu tuyển dụng {code}.', { code: request?.code }), link: '/tuyen-dung/vi-tri' }));
  }

  // Mỗi lần đổi bộ tiêu chí là một phiên bản mới; AIE nghe sự kiện để chấm lại (BR-REC-03, BR-AIE-10).
  async function replaceCriteria(job: RecJob, items: CriterionInput[]) {
    await tx(async () => {
      await repo.replaceCriteria(job.id, items);
      await repo.updateJob(job.id, { criteriaVersion: job.criteriaVersion + 1 });
      await events.emit('rec.criteria.changed', { jobId: job.id });
    });
  }

  async function saveCriteria(actor: Actor, jobId: number, items: CriterionInput[]) {
    const job = (await repo.findJob(jobId)) ?? notFound('Vị trí');
    const problem = criteriaProblem(items);
    if (problem) fail('MSG-REC-01', problem);
    await replaceCriteria(job, items);
    await audit(actor, 'Sửa bộ tiêu chí', 'rec.criteria', jobId, null, items);
    await tellRequestCreator(job, 'đã sửa tiêu chí');
    return repo.criteriaOf(jobId);
  }

  async function copyCriteria(actor: Actor, jobId: number, fromJobId: number) {
    const job = (await repo.findJob(jobId)) ?? notFound('Vị trí');
    if ((await repo.criteriaOf(jobId)).length) fail('VALIDATION', 'Vị trí đã có bộ tiêu chí.');
    const source = await repo.criteriaOf(fromJobId);
    await replaceCriteria(job, source.map(({ name, groupName, level, weight, kind, interviewOnly }) => ({ name, groupName, level, weight, kind, interviewOnly })));
    await audit(actor, 'Sao chép bộ tiêu chí', 'rec.criteria', jobId, null, { fromJobId });
    return repo.criteriaOf(jobId);
  }

  const jobScope = (actor: Actor) => recScope(actor, 'rec.job', { assigned: repo.jobsAssignedTo(actor.employeeId ?? 0) });

  async function detail(actor: Actor, id: number) {
    const [job] = await repo.listJobs(undefined, id);
    if (!job) notFound('Vị trí');
    if (!(await repo.listJobs(await jobScope(actor), id)).length) forbidden();
    return { ...job, criteria: await repo.criteriaOf(id), questions: await repo.jobQuestions(id) };
  }

  // Câu hỏi chung: chép vào mọi phiếu phỏng vấn của vị trí khi HR giao phiếu (chốt 13/12/2026).
  async function saveQuestions(actor: Actor, jobId: number, items: { question: string; expected: string | null }[]) {
    (await repo.findJob(jobId)) ?? notFound('Vị trí');
    if (items.length > MAX_JOB_QUESTIONS) fail('VALIDATION', t('Tối đa {MAX_JOB_QUESTIONS} câu hỏi chung.', { MAX_JOB_QUESTIONS }));
    await tx(() => repo.replaceJobQuestions(jobId, items));
    await audit(actor, 'Sửa câu hỏi chung', 'rec.criteria', jobId, null, items);
    return repo.jobQuestions(jobId);
  }

  return {
    listJobs: async (actor: Actor) => repo.listJobs(await jobScope(actor)),
    detail,
    createJob,
    updateJob,
    changeJobStatus,
    saveCriteria,
    copyCriteria,
    saveQuestions,
  };
}
