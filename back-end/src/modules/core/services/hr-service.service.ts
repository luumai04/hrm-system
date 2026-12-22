import type { Actor } from '../../../shared/actor.ts';
import { audit } from '../../../shared/audit.ts';
import { tx } from '../../../shared/db.ts';
import { fail } from '../../../shared/errors.ts';
import type { Notifier } from '../../../shared/notifier.ts';
import { requestCode } from '../../../shared/sequence.ts';
import { actsAsHr, employeeIdOf, scopeWhere } from './access.ts';
import { createApprovalFlow, pendingPick as pick, requestTypeFor, workflowOfType } from './approval.ts';
import { prepareSubmission } from './form-submit.ts';
import * as repo from '../models/hr-service.repo.ts';
import { employees, type HrServiceRequest, type RequestStatus } from '../models/schema.ts';

const FN = 'core.hr_service';
const NOTICE = 'NTF-CORE-11';
const LINK = '/don-tu?xem=cua-toi';

export type HrServiceService = ReturnType<typeof createHrServiceService>;

// Yêu cầu dịch vụ nhân sự (chủ dự án chốt 22/12/2026): giấy xác nhận, thiết bị, tài khoản, đào tạo, bảo hiểm, hành chính.
// Duyệt là xong; HR xử lý việc thật ngoài hệ thống.
export function createHrServiceService({ notifier }: { notifier: Notifier }) {
  const result = (r: HrServiceRequest, outcome: string, body?: string) =>
    notifier.toEmployees([r.employeeId], { code: NOTICE, title: `Yêu cầu dịch vụ ${r.code} ${outcome}`, body, link: LINK, email: true });

  const flow = createApprovalFlow<HrServiceRequest>(
    {
      type: 'hr-service',
      fn: FN,
      title: 'Yêu cầu dịch vụ nhân sự',
      find: repo.find,
      workflowOf: (r) => workflowOfType('hr-service', r.requestTypeId),
      setStatus: repo.setStatus,
      assertOpen: async () => {},
      // Chỉ hủy khi đơn còn chờ: người gửi tự hủy, HR hủy đơn gửi nhầm.
      canCancel: (actor, r) => r.status === 'PENDING' && (actor.employeeId === r.employeeId || actsAsHr(actor)),
      pending: async (ids) => (await repo.pendingFor(ids)).map((r) => ({ ...pick(r.request), employeeName: r.employeeName, title: 'Dịch vụ nhân sự', detail: r.request.title })),
      afterApprove: async (r) => {
        await result(r, 'đã được duyệt');
      },
      afterReject: async (r, _actor, reason) => {
        await result(r, 'bị từ chối', reason);
      },
      afterCancel: async (r, actor, reason) => {
        if (actor.employeeId !== r.employeeId) await result(r, 'đã bị hủy', reason ?? undefined);
      },
    },
    notifier,
  );

  // Tiêu đề và nội dung lưu ở cột riêng; chi tiết từng việc nằm trong bản chụp theo phiên bản form.
  async function create(actor: Actor, input: { requestTypeId: number; answers: Record<string, unknown> }) {
    const employeeId = employeeIdOf(actor);
    const requestTypeId = await requestTypeFor('hr-service', input.requestTypeId);
    return tx(async () => {
      const sent = await prepareSubmission(actor, input.requestTypeId, input.answers, ['title', 'reason']);
      const title = String(sent.params.title).trim();
      const reason = String(sent.params.reason).trim();
      if (title.length > 150) fail('VALIDATION', 'Tiêu đề tối đa 150 ký tự.');
      if (reason.length > 2000) fail('VALIDATION', 'Nội dung tối đa 2000 ký tự.');
      const row = await repo.insert({ title, reason, requestTypeId, code: await requestCode('DV'), employeeId });
      await sent.save('hr-service', row.id);
      await flow.notifySubmitted(row, { code: NOTICE, title: 'Có yêu cầu dịch vụ nhân sự chờ duyệt', body: `${actor.name}: ${title}`, link: '/don-tu', email: true });
      await audit(actor, 'Gửi yêu cầu dịch vụ nhân sự', FN, row.id, null, { requestTypeId, version: sent.version, title });
      return row;
    });
  }

  const list = async (actor: Actor, filter: { status?: RequestStatus }) => repo.list(await scopeWhere(actor, FN, employees.id), filter);

  async function cancelAfterResignation(employeeId: number) {
    for (const { request } of await repo.pendingFor([employeeId])) await flow.cancelForResignation(request);
  }

  return { ...flow, create, list, cancelAfterResignation };
}
