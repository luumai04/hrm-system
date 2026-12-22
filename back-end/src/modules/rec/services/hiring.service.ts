import type { SQL } from 'drizzle-orm';
import { and, eq, inArray } from 'drizzle-orm';
import type { Actor } from '../../../shared/actor.ts';
import { audit } from '../../../shared/audit.ts';
import { nowStr, today } from '../../../shared/clock.ts';
import { tx } from '../../../shared/db.ts';
import { fail, forbidden, notFound } from '../../../shared/errors.ts';
import type { EventBus } from '../../../shared/events.ts';
import type { Notifier } from '../../../shared/notifier.ts';
import { requestCode } from '../../../shared/sequence.ts';
import { actorDepartmentIds, actsAsHr, createApprovalFlow, defaultWorkflowId, has, requestMachine, type CoreApi } from '../../core/index.ts';
import { criteriaProblem, REQUEST_SUB_LABELS, requestSubMachine, jobMachine } from '../models/policy.ts';
import * as repo from '../models/rec.repo.ts';
import { recJobs, recRequests, type RecJob, type RecRequest } from '../models/schema.ts';
import type { JdAssistPort } from '../ports.ts';
import type { CandidateEnder } from './candidate.service.ts';

interface Deps {
  core: CoreApi;
  events: EventBus;
  notifier: Notifier;
  jdAssist: JdAssistPort;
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

export function createHiringService({ core, events, notifier, jdAssist, closeOpenApplications }: Deps) {
  async function requestScope(actor: Actor): Promise<SQL | undefined> {
    return actor.perms['rec.request']?.scope === 'ALL' ? undefined : inArray(recRequests.departmentId, await actorDepartmentIds(actor));
  }

  // Duyệt, từ chối đi qua bộ duyệt chung nên người duyệt cấu hình được ở Danh mục quy trình duyệt (chốt 22/12/2026).
  // Bộ duyệt chỉ nhìn trạng thái chính; hai bước soạn JD, xác nhận (trạng thái phụ) được chặn trước khi gọi bộ duyệt.
  type HiringApproval = RecRequest & { employeeId: number };
  const asApproval = (row: RecRequest): HiringApproval => ({ ...row, employeeId: row.createdById ?? 0 });

  const flow = createApprovalFlow<HiringApproval>(
    {
      type: 'hiring-request',
      fn: 'rec.request',
      title: 'Nhu cầu tuyển dụng',
      link: '/tuyen-dung/vi-tri',
      find: async (id) => {
        const row = await repo.findRequest(id);
        return row && asApproval(row);
      },
      workflowOf: () => defaultWorkflowId('hiring-request'),
      setStatus: (id, status, d) => repo.updateRequest(id, { status, subStatus: null, decisionReason: d.reason ?? null, decidedAt: nowStr() }),
      assertOpen: async () => {},
      canCancel: () => false,
      pending: async () =>
        (await repo.pendingRequests()).map((r) => ({
          id: r.id,
          employeeId: r.createdById ?? 0,
          code: r.code,
          employeeName: '',
          title: `Nhu cầu tuyển dụng ${r.positionName}`,
          detail: `${r.departmentName}, ${r.quantity} người, cần trước ${r.neededBy}. ${r.summary}`,
          reason: null,
          createdAt: r.createdAt,
          link: requestLink(r.id),
        })),
      afterApprove: async (row) => {
        await notifier.toEmployees([row.createdById], { code: 'NTF-REC-02', title: `Nhu cầu ${row.code} đã được duyệt`, link: requestLink(row.id) });
      },
      afterReject: async (row, _actor, reason) => {
        await notifier.toEmployees([row.createdById], { code: 'NTF-REC-02', title: `Nhu cầu ${row.code} bị từ chối`, body: reason, link: requestLink(row.id) });
      },
    },
    notifier,
  );

  // Mở thẳng nhu cầu trong trang Vị trí (chốt 22/12/2026).
  const requestLink = (id: number) => `/tuyen-dung/vi-tri?nhucau=${id}`;
  const hasJd = (row: { description: string | null; requirements: string | null; benefits: string | null }) => Boolean(row.description?.trim() && row.requirements?.trim() && row.benefits?.trim());
  const JD_MISSING = 'Cần đủ 3 phần JD: Mô tả công việc, Yêu cầu ứng viên, Quyền lợi.';
  const isCreator = (actor: Actor, row: RecRequest) => actor.employeeId !== null && actor.employeeId === row.createdById;
  const loadRequest = async (id: number) => (await repo.findRequest(id)) ?? notFound('Nhu cầu');

  // JD và tiêu chí sửa được khi HR đang soạn; nhu cầu HR tạo (duyệt ngay, chưa qua xác nhận) sửa được đến khi mở vị trí đầu tiên.
  async function jdEditable(row: RecRequest) {
    return (row.status === 'PENDING' && row.subStatus === 'DRAFTING') || (row.status === 'APPROVED' && !row.confirmedAt && !(await repo.allocatedQuantity(row.id)));
  }
  async function assertJdEditable(row: RecRequest) {
    if (!(await jdEditable(row))) fail('VALIDATION', 'Nhu cầu không còn ở bước soạn JD nên không sửa được JD và tiêu chí.');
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

  // Trưởng phòng tạo thì chờ HR soạn JD; HR, Ban giám đốc tạo thì duyệt ngay như trước (chốt 22/12/2026).
  async function createRequest(actor: Actor, data: repo.RequestInput) {
    await assertRequestInput(actor, data);
    const direct = has(actor, 'rec.request', 'approve');
    return tx(async () => {
      const row = await repo.insertRequest({ ...data, code: await requestCode('NC'), status: direct ? 'APPROVED' : 'PENDING', subStatus: direct ? null : 'DRAFTING', createdById: actor.employeeId });
      if (!direct) await notifier.toRole('HR', { code: 'NTF-REC-01', title: `Nhu cầu ${row.code} cần HR soạn JD`, body: row.summary, link: requestLink(row.id), email: true });
      await audit(actor, 'Tạo nhu cầu tuyển dụng', 'rec.request', row.id, null, data);
      return row;
    });
  }

  async function updateRequest(actor: Actor, id: number, data: repo.RequestInput) {
    const row = await loadRequest(id);
    if (!isCreator(actor, row) && !actsAsHr(actor)) forbidden();
    await assertJdEditable(row);
    await assertRequestInput(actor, data);
    await repo.updateRequest(id, data);
    await audit(actor, 'Sửa nhu cầu tuyển dụng', 'rec.request', id, null, data);
    return repo.findRequest(id);
  }

  async function saveRequestCriteria(actor: Actor, id: number, items: CriterionInput[]) {
    const row = await loadRequest(id);
    if (!actsAsHr(actor)) forbidden();
    await assertJdEditable(row);
    const problem = criteriaProblem(items);
    if (problem) fail('MSG-REC-01', problem);
    await tx(() => repo.replaceRequestCriteria(id, items));
    await audit(actor, 'Sửa tiêu chí của nhu cầu', 'rec.request', id, null, items);
    return repo.requestCriteriaOf(id);
  }

  // HR soạn xong JD và tiêu chí thì nhờ người tạo nhu cầu xác nhận.
  async function submitRequest(actor: Actor, id: number) {
    const row = await loadRequest(id);
    if (!actsAsHr(actor)) forbidden();
    const subStatus = stepOf(row, 'SUBMIT');
    if (!hasJd(row)) fail('VALIDATION', JD_MISSING);
    const problem = criteriaProblem(await repo.requestCriteriaOf(id));
    if (problem) fail('MSG-REC-01', problem);
    await repo.updateRequest(id, { subStatus, decisionReason: null });
    await audit(actor, 'Gửi người tạo xác nhận JD', 'rec.request', id, row.subStatus, { subStatus });
    await notifier.toEmployees([row.createdById], { code: 'NTF-REC-13', title: `Nhu cầu ${row.code} cần bạn xác nhận JD và tiêu chí`, link: requestLink(id), email: true });
    return repo.findRequest(id);
  }

  async function returnRequest(actor: Actor, id: number, reason: string) {
    const row = await loadRequest(id);
    if (!isCreator(actor, row)) forbidden('Chỉ người tạo nhu cầu được trả lại.');
    if (!reason.trim()) fail('VALIDATION', 'Trả lại bắt buộc nhập lý do.');
    const subStatus = stepOf(row, 'RETURN');
    await repo.updateRequest(id, { subStatus, decisionReason: reason });
    await audit(actor, 'Trả lại JD cho HR', 'rec.request', id, row.subStatus, { subStatus, reason });
    await notifier.toRole('HR', { code: 'NTF-REC-14', title: `Nhu cầu ${row.code} bị trả lại, cần soạn lại JD`, body: reason, link: requestLink(id), email: true });
    return repo.findRequest(id);
  }

  // Xác nhận chưa phải duyệt: nhu cầu chuyển sang Chờ duyệt và người duyệt theo quy trình nhận thông báo.
  async function confirmRequest(actor: Actor, id: number) {
    const row = await loadRequest(id);
    if (!isCreator(actor, row)) forbidden('Chỉ người tạo nhu cầu được xác nhận.');
    if (row.status !== 'PENDING' || row.subStatus !== 'CONFIRMING') fail('INVALID_STATE', 'Nhu cầu không ở bước chờ người tạo xác nhận.');
    return tx(async () => {
      await repo.updateRequest(id, { subStatus: null, confirmedAt: nowStr(), decisionReason: null });
      const request = asApproval((await repo.findRequest(id))!);
      if (!(await core.currentApprovers('hiring-request', request)).length) fail('VALIDATION', 'Chưa có ai duyệt được nhu cầu này. Hãy sửa quy trình duyệt nhu cầu tuyển dụng.');
      await audit(actor, 'Xác nhận JD và tiêu chí', 'rec.request', id, row.subStatus, { subStatus: null });
      await flow.notifySubmitted(request, { code: 'NTF-REC-01', title: `Nhu cầu ${row.code} chờ bạn duyệt`, body: row.summary, link: requestLink(id), email: true });
      return repo.findRequest(id);
    });
  }

  // Chuyển trạng thái phụ; nhu cầu đã duyệt, từ chối, hủy không còn trạng thái phụ nên báo sai bước.
  function stepOf(row: RecRequest, action: 'SUBMIT' | 'RETURN') {
    if (row.status !== 'PENDING' || !row.subStatus) fail('INVALID_STATE', 'Nhu cầu không còn ở bước chờ duyệt.');
    return requestSubMachine.next(row.subStatus, action);
  }
  function assertApproving(row: RecRequest) {
    if (row.status !== 'PENDING' || row.subStatus) fail('INVALID_STATE', row.subStatus ? `Nhu cầu đang ở bước "${REQUEST_SUB_LABELS[row.subStatus]}", chưa tới người duyệt.` : 'Nhu cầu không còn chờ duyệt.');
  }
  async function approveRequest(actor: Actor, id: number) {
    assertApproving(await loadRequest(id));
    return flow.approve(actor, id);
  }
  async function rejectRequest(actor: Actor, id: number, reason: string) {
    assertApproving(await loadRequest(id));
    return flow.reject(actor, id, reason);
  }

  // Người tạo hủy được khi chưa duyệt; đã duyệt thì chỉ HR, Ban giám đốc hủy.
  const canCancel = (actor: Actor, row: RecRequest) => requestMachine.can(row.status, 'CANCEL') && (has(actor, 'rec.request', 'approve') || (row.status !== 'APPROVED' && isCreator(actor, row)));

  async function cancelRequest(actor: Actor, id: number, reason?: string) {
    const row = await loadRequest(id);
    if (!canCancel(actor, row)) forbidden();
    if (row.status === 'APPROVED' && !reason) fail('VALIDATION', 'Hủy nhu cầu đã duyệt bắt buộc nhập lý do.');
    const status = requestMachine.next(row.status, 'CANCEL');
    await repo.updateRequest(id, { status, subStatus: null, decisionReason: reason ?? null });
    await audit(actor, 'Hủy nhu cầu', 'rec.request', id, row.status, { status, reason });
    return repo.findRequest(id);
  }

  // HR nhờ AI làm rõ JD: chỉ trả bản gợi ý, HR xem rồi chọn dùng thì mới lưu qua updateRequest.
  async function clarifyRequestJd(actor: Actor, id: number) {
    const row = await loadRequest(id);
    if (!actsAsHr(actor)) forbidden();
    await assertJdEditable(row);
    const [detail] = await repo.listRequests(eq(recRequests.id, id));
    return jdAssist.clarify({ title: detail.positionName, description: row.description, requirements: row.requirements, benefits: row.benefits });
  }

  async function suggestRequestCriteria(actor: Actor, id: number) {
    const row = await loadRequest(id);
    if (!actsAsHr(actor)) forbidden();
    await assertJdEditable(row);
    const [detail] = await repo.listRequests(eq(recRequests.id, id));
    return jdAssist.suggestCriteria({ title: detail.positionName, description: row.description, requirements: row.requirements });
  }

  async function requestDetail(actor: Actor, id: number) {
    const [row] = await repo.listRequests(and(await requestScope(actor), eq(recRequests.id, id)));
    if (!row) notFound('Nhu cầu');
    const editable = await jdEditable(row);
    const hr = actsAsHr(actor);
    const can = {
      edit: editable && (isCreator(actor, row) || hr),
      editCriteria: editable && hr,
      clarify: editable && hr,
      submit: row.subStatus === 'DRAFTING' && hr,
      confirm: row.subStatus === 'CONFIRMING' && isCreator(actor, row),
      decide: row.status === 'PENDING' && !row.subStatus && (await flow.isCurrentApprover(actor, asApproval(row))),
      cancel: canCancel(actor, row),
    };
    return { ...row, criteria: await repo.requestCriteriaOf(id), can };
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
    if (request) await notifier.toEmployees([request.createdById], { code: 'NTF-REC-02', title: `Vị trí ${row.title} đã được mở từ nhu cầu của bạn` });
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
        await notifier.toEmployees([request?.createdById], { code: 'NTF-REC-02', title: `Vị trí ${job.title} đã đóng` });
      }
      return repo.findJob(id);
    });
  }

  // Vị trí đã mở mà HR sửa JD hoặc tiêu chí thì người tạo nhu cầu được báo, không cần duyệt lại (chốt 22/12/2026).
  async function tellRequestCreator(job: RecJob, what: string) {
    if (!job.requestId || job.status === 'DRAFT') return;
    const request = await repo.findRequest(job.requestId);
    await notifier.toEmployees([request?.createdById], { code: 'NTF-REC-15', title: `Vị trí ${job.title} ${what}`, body: `Vị trí mở từ nhu cầu ${request?.code}.`, link: '/tuyen-dung/vi-tri' });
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
    saveRequestCriteria,
    submitRequest,
    returnRequest,
    confirmRequest,
    approveRequest,
    rejectRequest,
    requestDetail,
    clarifyRequestJd,
    suggestRequestCriteria,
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
