import type { Actor } from '../../../shared/actor.ts';
import { audit } from '../../../shared/audit.ts';
import { tx } from '../../../shared/db.ts';
import type { Notifier } from '../../../shared/notifier.ts';
import { requestCode } from '../../../shared/sequence.ts';
import { actsAsHr, employeeIdOf, scopeWhere } from './access.ts';
import { createApprovalFlow, pendingPick as pick, requestTypeFor, workflowOfType } from './approval.ts';
import { fail } from '../../../shared/errors.ts';
import { prepareSubmission } from './form-submit.ts';
import * as repo from '../models/proposal.repo.ts';
import { employees, type ProposalRequest, type RequestStatus } from '../models/schema.ts';

const FN = 'core.proposal';
const NOTICE = 'NTF-CORE-10';
const LINK = '/don-tu?xem=cua-toi';

export type ProposalService = ReturnType<typeof createProposalService>;

// Đơn đề xuất (mua thiết bị, công tác phí, đào tạo...) chỉ đi qua quy trình duyệt; duyệt xong không làm gì thêm.
export function createProposalService({ notifier }: { notifier: Notifier }) {
  const result = (r: ProposalRequest, outcome: string, body?: string) =>
    notifier.toEmployees([r.employeeId], { code: NOTICE, title: `Đề xuất ${r.code} ${outcome}`, body, link: LINK, email: true });

  const flow = createApprovalFlow<ProposalRequest>(
    {
      type: 'proposal',
      fn: FN,
      title: 'Đơn đề xuất',
      find: repo.find,
      workflowOf: (r) => workflowOfType('proposal', r.requestTypeId),
      setStatus: repo.setStatus,
      assertOpen: async () => {},
      // Chỉ hủy khi đơn còn chờ: người gửi tự hủy, HR hủy đơn gửi nhầm.
      canCancel: (actor, r) => r.status === 'PENDING' && (actor.employeeId === r.employeeId || actsAsHr(actor)),
      pending: async (ids) => (await repo.pendingFor(ids)).map((r) => ({ ...pick(r.request), employeeName: r.employeeName, title: 'Đơn đề xuất', detail: r.request.title })),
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

  // Tiêu đề và nội dung do nghiệp vụ lưu ở cột riêng; các trường còn lại nằm trong bản chụp theo phiên bản form.
  async function create(actor: Actor, input: { requestTypeId: number; answers: Record<string, unknown> }) {
    const employeeId = employeeIdOf(actor);
    const requestTypeId = await requestTypeFor('proposal', input.requestTypeId);
    return tx(async () => {
      const sent = await prepareSubmission(actor, input.requestTypeId, input.answers, ['title', 'reason']);
      const title = String(sent.params.title).trim();
      const reason = String(sent.params.reason).trim();
      if (title.length > 150) fail('VALIDATION', 'Tiêu đề tối đa 150 ký tự.');
      if (reason.length > 2000) fail('VALIDATION', 'Nội dung tối đa 2000 ký tự.');
      const row = await repo.insert({ title, reason, requestTypeId, code: await requestCode('DX'), employeeId });
      // Lưu trường trước khi báo người duyệt vì số tiền quyết định cấp duyệt.
      await sent.save('proposal', row.id);
      await flow.notifySubmitted(row, { code: NOTICE, title: 'Có đơn đề xuất chờ duyệt', body: `${actor.name}: ${title}`, link: '/don-tu', email: true });
      await audit(actor, 'Gửi đơn đề xuất', FN, row.id, null, { requestTypeId, version: sent.version, title });
      return row;
    });
  }

  const list = async (actor: Actor, filter: { status?: RequestStatus }) => repo.list(await scopeWhere(actor, FN, employees.id), filter);

  async function cancelAfterResignation(employeeId: number) {
    for (const { request } of await repo.pendingFor([employeeId])) await flow.cancelForResignation(request);
  }

  return { ...flow, create, list, cancelAfterResignation };
}
