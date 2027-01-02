import { t } from '../../../shared/i18n/index.ts';
import type { Actor } from '../../../shared/actor.ts';
import { fail } from '../../../shared/errors.ts';
import type { Notifier } from '../../../shared/notifier.ts';
import { REQUEST_BASES } from '../../../shared/request-bases.ts';
import { actsAsHr, employeeIdOf } from './access.ts';
import { createApprovalFlow, pendingPick, requestScopeWhere } from './approval.ts';
import { startSubmission } from './form-submit.ts';
import * as hrServiceRepo from '../models/hr-service.repo.ts';
import * as proposalRepo from '../models/proposal.repo.ts';
import { hrServiceRequests, proposalRequests, type HrServiceRequest, type ProposalRequest, type RequestStatus } from '../models/schema.ts';

const LINK = '/don-tu?xem=cua-toi';

type SimpleRequest = ProposalRequest | HrServiceRequest;

// Phần khác nhau giữa các đơn chỉ đi qua quy trình duyệt, duyệt xong hệ thống không làm gì thêm.
interface SimpleRequestKind {
  type: 'proposal' | 'hr-service';
  fn: string;
  // Tên trong thông báo duyệt, từ chối và nhật ký.
  title: string;
  // Đầu câu báo kết quả cho người gửi: "Đề xuất DX0001 đã được duyệt".
  resultLabel: string;
  notice: string;
  prefix: string;
  table: typeof proposalRequests | typeof hrServiceRequests;
  repo: Pick<typeof proposalRepo | typeof hrServiceRepo, 'find' | 'setStatus' | 'insert' | 'list' | 'pendingFor'>;
}

// Đơn đề xuất: mua thiết bị, công tác phí, đào tạo...
const PROPOSAL: SimpleRequestKind = { type: 'proposal', fn: 'core.proposal', title: 'Đơn đề xuất', resultLabel: 'Đề xuất@@đơn', notice: 'NTF-CORE-10', prefix: 'DX', table: proposalRequests, repo: proposalRepo };
// Dịch vụ nhân sự (chủ dự án chốt 22/12/2026): giấy xác nhận, thiết bị, tài khoản, bảo hiểm, hành chính; HR xử lý việc thật ngoài hệ thống.
const HR_SERVICE: SimpleRequestKind = { type: 'hr-service', fn: 'core.hr_service', title: 'Yêu cầu dịch vụ nhân sự', resultLabel: 'Yêu cầu dịch vụ', notice: 'NTF-CORE-11', prefix: 'DV', table: hrServiceRequests, repo: hrServiceRepo };

export type SimpleRequestService = ReturnType<typeof createSimpleRequestService>;

function createSimpleRequestService(notifier: Notifier, { type, fn, title, resultLabel, notice, prefix, table, repo }: SimpleRequestKind) {
  const lower = title.charAt(0).toLowerCase() + title.slice(1);
  const result = (r: SimpleRequest, outcome: string, body?: string) =>
    notifier.toEmployees([r.employeeId], () => ({ code: notice, title: `${t(resultLabel)} ${r.code} ${t(outcome)}`, body, link: LINK, email: true }));

  const flow = createApprovalFlow<SimpleRequest>(
    {
      type,
      fn,
      title,
      find: repo.find,
      setStatus: repo.setStatus,
      assertOpen: async () => {},
      // Chỉ hủy khi đơn còn chờ: người gửi tự hủy, HR hủy đơn gửi nhầm.
      canCancel: (actor, r) => r.status === 'PENDING' && (actor.employeeId === r.employeeId || actsAsHr(actor)),
      pending: async (ids) => (await repo.pendingFor(ids)).map((r) => ({ ...pendingPick(r.request), employeeName: r.employeeName, title: REQUEST_BASES[type].label, detail: r.request.title })),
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

  // Tiêu đề và nội dung lưu ở cột riêng; các trường còn lại nằm trong bản chụp theo phiên bản form.
  async function create(actor: Actor, input: { requestTypeId: number; answers: Record<string, unknown> }) {
    const employeeId = employeeIdOf(actor);
    const sent = await startSubmission(actor, type, input, ['title', 'reason']);
    const { requestTypeId } = sent;
    const subject = String(sent.params.title).trim();
    const reason = String(sent.params.reason).trim();
    if (subject.length > 150) fail('VALIDATION', 'Tiêu đề tối đa 150 ký tự.');
    if (reason.length > 2000) fail('VALIDATION', 'Nội dung tối đa 2000 ký tự.');
    return flow.submit(actor, sent, {
      prefix,
      insert: (code) => repo.insert({ title: subject, reason, requestTypeId, code, employeeId }),
      notice: () => () => ({ code: notice, title: t('Có {title} chờ duyệt', { title: t(title).toLowerCase() }), body: `${actor.name}: ${subject}`, link: '/don-tu', email: true }),
      log: { action: `Gửi ${lower}`, detail: { title: subject } },
    });
  }

  const list = async (actor: Actor, filter: { status?: RequestStatus }) => repo.list(await requestScopeWhere(actor, type, table.employeeId, table.id), filter);

  async function cancelAfterResignation(employeeId: number) {
    for (const { request } of await repo.pendingFor([employeeId])) await flow.cancelForResignation(request);
  }

  return { ...flow, create, list, cancelAfterResignation };
}

export const createProposalService = (notifier: Notifier) => createSimpleRequestService(notifier, PROPOSAL);
export const createHrServiceService = (notifier: Notifier) => createSimpleRequestService(notifier, HR_SERVICE);
