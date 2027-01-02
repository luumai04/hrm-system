import { t } from '../../../shared/i18n/index.ts';
import type { Actor } from '../../../shared/actor.ts';
import { audit } from '../../../shared/audit.ts';
import { nowStr, today } from '../../../shared/clock.ts';
import { tx } from '../../../shared/db.ts';
import { fail, forbidden, notFound } from '../../../shared/errors.ts';
import type { Notifier } from '../../../shared/notifier.ts';
import { requestCode } from '../../../shared/sequence.ts';
import { actorDepartmentIds, actsAsHr, createApprovalFlow, has, requestMachine, type CoreApi } from '../../core/index.ts';
import { criteriaProblem, REQUEST_SUB_LABELS, requestSubMachine, type CriterionInput } from '../models/policy.ts';
import * as repo from '../models/rec.repo.ts';
import type { RecRequest } from '../models/schema.ts';
import type { JdAssistPort } from '../ports.ts';

interface Deps {
  core: CoreApi;
  notifier: Notifier;
  jdAssist: JdAssistPort;
}

export type HiringRequestService = ReturnType<typeof createHiringRequestService>;

// Nhu cầu tuyển dụng: trưởng phòng tạo, HR soạn JD, người tạo xác nhận rồi duyệt theo quy trình.
export function createHiringRequestService({ core, notifier, jdAssist }: Deps) {
  async function requestScope(actor: Actor): Promise<repo.RowScope> {
    return actor.perms['rec.request']?.scope === 'ALL' ? undefined : repo.requestsInDepartments(await actorDepartmentIds(actor));
  }

  // Duyệt, từ chối đi qua bộ duyệt chung nên người duyệt cấu hình được ở Danh mục quy trình duyệt (chốt 22/12/2026).
  // Bộ duyệt chỉ nhìn trạng thái chính; hai bước soạn JD, xác nhận (trạng thái phụ) được chặn trước khi gọi bộ duyệt.
  type HiringApproval = RecRequest & { employeeId: number };
  const asApproval = (row: RecRequest): HiringApproval => ({ ...row, employeeId: row.createdById ?? 0 });

  const flow = createApprovalFlow<HiringApproval>(
    {
      type: 'hiring-request',
      fn: 'rec.request',
      title: 'Yêu cầu tuyển dụng',
      link: '/tuyen-dung/vi-tri',
      find: async (id) => {
        const row = await repo.findRequest(id);
        return row && asApproval(row);
      },
      setStatus: (id, status, d) => repo.updateRequest(id, { status, subStatus: null, decisionReason: d.reason ?? null, decidedAt: nowStr() }),
      assertOpen: async () => {},
      canCancel: () => false,
      pending: async () =>
        (await repo.pendingRequests()).map((r) => ({
          id: r.id,
          employeeId: r.createdById ?? 0,
          code: r.code,
          employeeName: '',
          title: t('Yêu cầu tuyển dụng {positionName}', { positionName: r.positionName }),
          detail: t('{departmentName}, {quantity} người, cần trước {neededBy}. {summary}', { departmentName: r.departmentName, quantity: r.quantity, neededBy: r.neededBy, summary: r.summary }),
          reason: null,
          createdAt: r.createdAt,
          link: requestLink(r.id),
        })),
      afterApprove: async (row) => {
        await notifier.toEmployees([row.createdById], () => ({ code: 'NTF-REC-02', title: t('Yêu cầu tuyển dụng {code} đã được duyệt', { code: row.code }), link: requestLink(row.id) }));
      },
      afterReject: async (row, _actor, reason) => {
        await notifier.toEmployees([row.createdById], () => ({ code: 'NTF-REC-02', title: t('Yêu cầu tuyển dụng {code} bị từ chối', { code: row.code }), body: reason, link: requestLink(row.id) }));
      },
    },
    notifier,
  );

  // Mở thẳng nhu cầu trong trang Vị trí (chốt 22/12/2026).
  const requestLink = (id: number) => `/tuyen-dung/vi-tri?nhucau=${id}`;
  const hasJd = (row: { description: string | null; requirements: string | null; benefits: string | null }) => Boolean(row.description?.trim() && row.requirements?.trim() && row.benefits?.trim());
  const JD_MISSING = 'Cần đủ 3 phần JD: Mô tả công việc, Yêu cầu ứng viên, Quyền lợi.';
  const isCreator = (actor: Actor, row: RecRequest) => actor.employeeId !== null && actor.employeeId === row.createdById;
  const loadRequest = async (id: number) => (await repo.findRequest(id)) ?? notFound('Yêu cầu tuyển dụng');

  // JD và tiêu chí sửa được khi HR đang soạn; nhu cầu HR tạo (duyệt ngay, chưa qua xác nhận) sửa được đến khi mở vị trí đầu tiên.
  async function jdEditable(row: RecRequest) {
    return (row.status === 'PENDING' && row.subStatus === 'DRAFTING') || (row.status === 'APPROVED' && !row.confirmedAt && !(await repo.allocatedQuantity(row.id)));
  }
  async function assertJdEditable(row: RecRequest) {
    if (!(await jdEditable(row))) fail('VALIDATION', 'Yêu cầu tuyển dụng không còn ở bước soạn JD nên không sửa được JD và tiêu chí.');
  }

  // BR-REC-01.
  async function assertRequestInput(actor: Actor, data: repo.RequestInput) {
    if (data.neededBy < today()) fail('VALIDATION', 'Hạn cần người phải từ hôm nay trở đi.');
    if (actor.perms['rec.request']?.scope !== 'ALL' && !(await actorDepartmentIds(actor)).includes(data.departmentId)) {
      fail('VALIDATION', 'Manager chỉ tạo yêu cầu tuyển dụng cho phòng ban mình và phòng ban con.');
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
      if (!direct) await notifier.toRole('HR', () => ({ code: 'NTF-REC-01', title: t('Yêu cầu tuyển dụng {code} cần HR soạn JD', { code: row.code }), body: row.summary, link: requestLink(row.id), email: true }));
      await audit(actor, 'Tạo yêu cầu tuyển dụng', 'rec.request', row.id, null, data);
      return row;
    });
  }

  async function updateRequest(actor: Actor, id: number, data: repo.RequestInput) {
    const row = await loadRequest(id);
    if (!isCreator(actor, row) && !actsAsHr(actor)) forbidden();
    await assertJdEditable(row);
    await assertRequestInput(actor, data);
    await repo.updateRequest(id, data);
    await audit(actor, 'Sửa yêu cầu tuyển dụng', 'rec.request', id, null, data);
    return repo.findRequest(id);
  }

  async function saveRequestCriteria(actor: Actor, id: number, items: CriterionInput[]) {
    const row = await loadRequest(id);
    if (!actsAsHr(actor)) forbidden();
    await assertJdEditable(row);
    const problem = criteriaProblem(items);
    if (problem) fail('MSG-REC-01', problem);
    await tx(() => repo.replaceRequestCriteria(id, items));
    await audit(actor, 'Sửa tiêu chí của yêu cầu tuyển dụng', 'rec.request', id, null, items);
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
    await notifier.toEmployees([row.createdById], () => ({ code: 'NTF-REC-13', title: t('Yêu cầu tuyển dụng {code} cần bạn xác nhận JD và tiêu chí', { code: row.code }), link: requestLink(id), email: true }));
    return repo.findRequest(id);
  }

  async function returnRequest(actor: Actor, id: number, reason: string) {
    const row = await loadRequest(id);
    if (!isCreator(actor, row)) forbidden('Chỉ người tạo yêu cầu tuyển dụng được trả lại.');
    if (!reason.trim()) fail('VALIDATION', 'Trả lại bắt buộc nhập lý do.');
    const subStatus = stepOf(row, 'RETURN');
    await repo.updateRequest(id, { subStatus, decisionReason: reason });
    await audit(actor, 'Trả lại JD cho HR', 'rec.request', id, row.subStatus, { subStatus, reason });
    await notifier.toRole('HR', () => ({ code: 'NTF-REC-14', title: t('Yêu cầu tuyển dụng {code} bị trả lại, cần soạn lại JD', { code: row.code }), body: reason, link: requestLink(id), email: true }));
    return repo.findRequest(id);
  }

  // Xác nhận chưa phải duyệt: nhu cầu chuyển sang Chờ duyệt và người duyệt theo quy trình nhận thông báo.
  async function confirmRequest(actor: Actor, id: number) {
    const row = await loadRequest(id);
    if (!isCreator(actor, row)) forbidden('Chỉ người tạo yêu cầu tuyển dụng được xác nhận.');
    if (row.status !== 'PENDING' || row.subStatus !== 'CONFIRMING') fail('INVALID_STATE', 'Yêu cầu tuyển dụng không ở bước chờ người tạo xác nhận.');
    return tx(async () => {
      await repo.updateRequest(id, { subStatus: null, confirmedAt: nowStr(), decisionReason: null });
      const request = asApproval((await repo.findRequest(id))!);
      if (!(await core.currentApprovers('hiring-request', request)).length) fail('VALIDATION', 'Chưa có ai duyệt được yêu cầu tuyển dụng này. Hãy sửa quy trình duyệt yêu cầu tuyển dụng.');
      await audit(actor, 'Xác nhận JD và tiêu chí', 'rec.request', id, row.subStatus, { subStatus: null });
      await flow.notifySubmitted(request, () => ({ code: 'NTF-REC-01', title: t('Yêu cầu tuyển dụng {code} chờ bạn duyệt', { code: row.code }), body: row.summary, link: requestLink(id), email: true }));
      return repo.findRequest(id);
    });
  }

  // Chuyển trạng thái phụ; nhu cầu đã duyệt, từ chối, hủy không còn trạng thái phụ nên báo sai bước.
  function stepOf(row: RecRequest, action: 'SUBMIT' | 'RETURN') {
    if (row.status !== 'PENDING' || !row.subStatus) fail('INVALID_STATE', 'Yêu cầu tuyển dụng không còn ở bước chờ duyệt.');
    return requestSubMachine.next(row.subStatus, action);
  }
  function assertApproving(row: RecRequest) {
    if (row.status !== 'PENDING' || row.subStatus) fail('INVALID_STATE', row.subStatus ? t('Yêu cầu tuyển dụng đang ở bước "{step}", chưa tới người duyệt.', { step: t(REQUEST_SUB_LABELS[row.subStatus]) }) : 'Yêu cầu tuyển dụng không còn chờ duyệt.');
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
    if (row.status === 'APPROVED' && !reason) fail('VALIDATION', 'Hủy yêu cầu tuyển dụng đã duyệt bắt buộc nhập lý do.');
    const status = requestMachine.next(row.status, 'CANCEL');
    // Hủy yêu cầu thì không còn cơ sở để tuyển tiếp, nên phải đóng hết vị trí trước (chủ dự án chốt 02/01/2027).
    const [{ jobs }] = await repo.listRequests(undefined, id);
    const active = jobs.filter((j) => j.status !== 'CLOSED').map((j) => j.title);
    if (active.length) fail('VALIDATION', t('Yêu cầu tuyển dụng còn vị trí chưa đóng: {jobs}. Hãy đóng vị trí trước khi hủy.', { jobs: active.join(', ') }));
    await repo.updateRequest(id, { status, subStatus: null, decisionReason: reason ?? null });
    await audit(actor, 'Hủy yêu cầu tuyển dụng', 'rec.request', id, row.status, { status, reason });
    return repo.findRequest(id);
  }

  // HR nhờ AI làm rõ JD: chỉ trả bản gợi ý, HR xem rồi chọn dùng thì mới lưu qua updateRequest.
  async function clarifyRequestJd(actor: Actor, id: number) {
    const row = await loadRequest(id);
    if (!actsAsHr(actor)) forbidden();
    await assertJdEditable(row);
    const [detail] = await repo.listRequests(undefined, id);
    return jdAssist.clarify({ title: detail.positionName, description: row.description, requirements: row.requirements, benefits: row.benefits });
  }

  async function suggestRequestCriteria(actor: Actor, id: number) {
    const row = await loadRequest(id);
    if (!actsAsHr(actor)) forbidden();
    await assertJdEditable(row);
    const [detail] = await repo.listRequests(undefined, id);
    return jdAssist.suggestCriteria({ title: detail.positionName, description: row.description, requirements: row.requirements });
  }

  async function requestDetail(actor: Actor, id: number) {
    const [row] = await repo.listRequests(await requestScope(actor), id);
    if (!row) notFound('Yêu cầu tuyển dụng');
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
  };
}
