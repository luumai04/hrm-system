import type { SQL } from 'drizzle-orm';
import { eq, inArray } from 'drizzle-orm';
import type { Actor } from '../../../shared/actor.ts';
import { audit } from '../../../shared/audit.ts';
import { nowStr, today } from '../../../shared/clock.ts';
import { tx } from '../../../shared/db.ts';
import { fail, forbidden, notFound } from '../../../shared/errors.ts';
import type { EventBus } from '../../../shared/events.ts';
import type { Notifier } from '../../../shared/notifier.ts';
import { requestCode } from '../../../shared/sequence.ts';
import { actorDepartmentIds, has, requestMachine, type CoreApi } from '../../core/index.ts';
import { criteriaProblem, jobMachine } from '../models/policy.ts';
import * as repo from '../models/rec.repo.ts';
import { recJobs, recRequests, type RecJob } from '../models/schema.ts';
import type { CandidateEnder } from './candidate.service.ts';

interface Deps {
  core: CoreApi;
  events: EventBus;
  notifier: Notifier;
  closeOpenApplications: CandidateEnder;
}

interface CriterionInput {
  name: string;
  groupName: string;
  level: string;
  weight: number;
  kind: 'REQUIRED' | 'PREFERRED';
  interviewOnly?: boolean;
}

const MAX_JOB_QUESTIONS = 20;

export type HiringService = ReturnType<typeof createHiringService>;

export function createHiringService({ core, events, notifier, closeOpenApplications }: Deps) {
  async function requestScope(actor: Actor): Promise<SQL | undefined> {
    return actor.perms['rec.request']?.scope === 'ALL' ? undefined : inArray(recRequests.departmentId, await actorDepartmentIds(actor));
  }

  // BR-REC-01.
  async function assertRequestInput(actor: Actor, data: repo.RequestInput) {
    if (data.neededBy < today()) fail('VALIDATION', 'Hạn cần người phải từ hôm nay trở đi.');
    if (actor.perms['rec.request']?.scope !== 'ALL' && !(await actorDepartmentIds(actor)).includes(data.departmentId)) {
      fail('VALIDATION', 'Manager chỉ tạo nhu cầu cho phòng ban mình và phòng ban con.');
    }
    if (!(await core.isActiveDepartment(data.departmentId))) fail('VALIDATION', 'Phòng ban không còn hoạt động.');
    if (!(await core.isActivePosition(data.positionId))) fail('VALIDATION', 'Chức danh không còn hoạt động.');
  }

  async function createRequest(actor: Actor, data: repo.RequestInput) {
    await assertRequestInput(actor, data);
    const byHr = has(actor, 'rec.request', 'approve');
    return tx(async () => {
      const row = await repo.insertRequest({ ...data, code: await requestCode('NC'), status: byHr ? 'APPROVED' : 'PENDING', createdById: actor.employeeId });
      // HR và Ban giám đốc cùng được duyệt, ai duyệt trước cũng được (quyết định của chủ dự án).
      if (!byHr) {
        const notice = { code: 'NTF-REC-01', title: 'Có nhu cầu tuyển dụng chờ duyệt', body: row.summary, link: '/tuyen-dung/vi-tri', email: true };
        await notifier.toRole('HR', notice);
        await notifier.toRole('BOARD', notice);
      }
      await audit(actor, 'Tạo nhu cầu tuyển dụng', 'rec.request', row.id, null, data);
      return row;
    });
  }

  async function updateRequest(actor: Actor, id: number, data: repo.RequestInput) {
    const row = (await repo.findRequest(id)) ?? notFound('Nhu cầu');
    if (row.status !== 'PENDING') fail('VALIDATION', 'Chỉ sửa được nhu cầu đang chờ duyệt.');
    await assertRequestInput(actor, data);
    await repo.updateRequest(id, data);
    return repo.findRequest(id);
  }

  async function decideRequest(actor: Actor, id: number, action: 'APPROVE' | 'REJECT', reason?: string) {
    const row = (await repo.findRequest(id)) ?? notFound('Nhu cầu');
    if (action === 'REJECT' && !reason) fail('VALIDATION', 'Từ chối bắt buộc nhập lý do.');
    const status = requestMachine.next(row.status, action);
    await repo.updateRequest(id, { status, decisionReason: reason ?? null, decidedAt: nowStr() });
    await audit(actor, action === 'APPROVE' ? 'Duyệt nhu cầu' : 'Từ chối nhu cầu', 'rec.request', id, row.status, { status, reason });
    await notifier.toEmployees([row.createdById], { code: 'NTF-REC-02', title: `Nhu cầu ${row.code} ${action === 'APPROVE' ? 'đã được duyệt' : 'bị từ chối'}`, body: reason, link: '/tuyen-dung/vi-tri' });
    return repo.findRequest(id);
  }

  async function cancelRequest(actor: Actor, id: number, reason?: string) {
    const row = (await repo.findRequest(id)) ?? notFound('Nhu cầu');
    if (row.status === 'PENDING' && row.createdById !== actor.employeeId && !has(actor, 'rec.request', 'approve')) forbidden();
    if (row.status === 'APPROVED' && !has(actor, 'rec.request', 'approve')) forbidden();
    if (row.status === 'APPROVED' && !reason) fail('VALIDATION', 'Hủy nhu cầu đã duyệt bắt buộc nhập lý do.');
    const status = requestMachine.next(row.status, 'CANCEL');
    await repo.updateRequest(id, { status, decisionReason: reason ?? null });
    await audit(actor, 'Hủy nhu cầu', 'rec.request', id, row.status, { status, reason });
    return repo.findRequest(id);
  }

  // BR-REC-02: tổng số lượng các vị trí từ một nhu cầu không vượt số lượng của nhu cầu.
  async function assertRequestQuota(requestId: number | null | undefined, quantity: number, exceptJobId?: number) {
    if (!requestId) return;
    const request = (await repo.findRequest(requestId)) ?? notFound('Nhu cầu');
    if (request.status !== 'APPROVED') fail('VALIDATION', 'Chỉ mở vị trí từ nhu cầu đã duyệt.');
    if ((await repo.allocatedQuantity(requestId, exceptJobId)) + quantity > request.quantity) {
      fail('VALIDATION', `Tổng số lượng các vị trí vượt số lượng của nhu cầu (${request.quantity}).`);
    }
  }

  function assertSalaryRange(data: repo.JobInput) {
    if (data.salaryMin && data.salaryMax && data.salaryMin > data.salaryMax) fail('VALIDATION', 'Mức lương từ phải nhỏ hơn hoặc bằng mức lương đến.');
  }

  async function createJob(actor: Actor, data: repo.JobInput) {
    assertSalaryRange(data);
    await assertRequestQuota(data.requestId, data.quantity);
    const row = await repo.insertJob({ ...data, code: await requestCode('VT') });
    await audit(actor, 'Tạo vị trí tuyển dụng', 'rec.job', row.id, null, data);
    if (data.requestId) {
      const request = await repo.findRequest(data.requestId);
      await notifier.toEmployees([request?.createdById], { code: 'NTF-REC-02', title: `Vị trí ${row.title} đã được mở từ nhu cầu của bạn` });
    }
    return row;
  }

  async function updateJob(actor: Actor, id: number, data: repo.JobInput) {
    const before = (await repo.findJob(id)) ?? notFound('Vị trí');
    if (before.status === 'CLOSED') fail('VALIDATION', 'Vị trí đã đóng.');
    assertSalaryRange(data);
    await assertRequestQuota(data.requestId, data.quantity, id);
    await repo.updateJob(id, data);
    await audit(actor, 'Sửa vị trí tuyển dụng', 'rec.job', id, before, data);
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
        await notifier.toEmployees([request?.createdById], { code: 'NTF-REC-02', title: `Vị trí ${job.title} đã đóng` });
      }
      return repo.findJob(id);
    });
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

  async function jobScope(actor: Actor): Promise<SQL | undefined> {
    const scope = actor.perms['rec.job']?.scope;
    if (scope === 'ALL') return undefined;
    if (scope === 'DEPT') return inArray(recJobs.departmentId, await actorDepartmentIds(actor));
    return repo.jobsAssignedTo(actor.employeeId ?? 0);
  }

  async function detail(actor: Actor, id: number) {
    const [job] = await repo.listJobs(eq(recJobs.id, id));
    if (!job) notFound('Vị trí');
    const allowed = await repo.listJobs(await jobScope(actor));
    if (!allowed.some((j) => j.id === id)) forbidden();
    return { ...job, criteria: await repo.criteriaOf(id), questions: await repo.jobQuestions(id) };
  }

  // Câu hỏi chung: chép vào mọi phiếu phỏng vấn của vị trí khi HR giao phiếu (chốt 13/12/2026).
  async function saveQuestions(actor: Actor, jobId: number, items: { question: string; expected: string | null }[]) {
    (await repo.findJob(jobId)) ?? notFound('Vị trí');
    if (items.length > MAX_JOB_QUESTIONS) fail('VALIDATION', `Tối đa ${MAX_JOB_QUESTIONS} câu hỏi chung.`);
    await tx(() => repo.replaceJobQuestions(jobId, items));
    await audit(actor, 'Sửa câu hỏi chung', 'rec.criteria', jobId, null, items);
    return repo.jobQuestions(jobId);
  }

  return {
    listRequests: async (actor: Actor) => repo.listRequests(await requestScope(actor)),
    createRequest,
    updateRequest,
    decideRequest,
    cancelRequest,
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
