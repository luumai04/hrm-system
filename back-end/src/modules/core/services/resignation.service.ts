import { t } from '../../../shared/i18n/index.ts';
import type { Actor } from '../../../shared/actor.ts';
import { dmy, today } from '../../../shared/clock.ts';
import { fail, notFound } from '../../../shared/errors.ts';
import type { Notifier } from '../../../shared/notifier.ts';
import { employeeIdOf, actsAsHr } from './access.ts';
import { createApprovalFlow, pendingPick as pick, requestScopeWhere } from './approval.ts';
import { startSubmission } from './form-submit.ts';
import * as employees from '../models/employee.repo.ts';
import * as repo from '../models/resignation.repo.ts';
import { resignationRequests, type RequestStatus, type ResignationRequest } from '../models/schema.ts';

const FN = 'core.resignation';
const NOTICE = 'NTF-CORE-09';

export type ResignationService = ReturnType<typeof createResignationService>;

// Đơn xin nghỉ việc đi qua quy trình duyệt nhiều cấp như các đơn khác. Duyệt xong chưa cho nghỉ việc:
// HR cho nghỉ ở hồ sơ nhân viên (chọn người thay thế theo BR-CORE-12) và lúc đó đơn mới Hoàn thành.
export function createResignationService({ notifier }: { notifier: Notifier }) {
  const result = (r: ResignationRequest, title: string, body?: () => string) =>
    notifier.toEmployees([r.employeeId], () => ({ code: NOTICE, title, body: body?.(), link: '/don-tu?xem=cua-toi', email: true }));

  const flow = createApprovalFlow<ResignationRequest>(
    {
      type: 'resignation',
      fn: FN,
      title: 'Đơn xin nghỉ việc',
      find: repo.find,
      setStatus: repo.setStatus,
      assertOpen: async () => {},
      // Người gửi tự hủy khi đang chờ duyệt; HR hủy được cả đơn đã duyệt khi nhân viên đổi ý.
      hrCancelsApproved: true,
      canCancel: (actor, r) => (actor.employeeId === r.employeeId && r.status === 'PENDING') || (actsAsHr(actor) && (r.status === 'PENDING' || r.status === 'APPROVED')),
      pending: async (ids) =>
        (await repo.pendingFor(ids)).map((r) => ({ ...pick(r.request), employeeName: r.employeeName, title: t('Xin nghỉ việc'), detail: t('Nghỉ việc từ {lastDate}', { lastDate: dmy(r.request.lastDate) }) })),
      async afterApprove(r) {
        await result(r, 'Đơn xin nghỉ việc của bạn đã được duyệt', () => t('Ngày nghỉ việc dự kiến {date}. HR sẽ hoàn tất thủ tục.', { date: dmy(r.lastDate) }));
        const person = await employees.findLite(r.employeeId);
        await notifier.toRole('HR', () => ({
          code: NOTICE,
          title: t('Đơn xin nghỉ việc của {fullName} đã duyệt xong', { fullName: person?.fullName }),
          body: t('Ngày nghỉ dự kiến {lastDate}. Hãy xác nhận nghỉ việc ở hồ sơ nhân viên.', { lastDate: dmy(r.lastDate) }),
          link: `/nhan-vien/${r.employeeId}`,
          email: true,
        }));
      },
      async afterReject(r, _actor, reason) {
        await result(r, 'Đơn xin nghỉ việc của bạn bị từ chối', () => reason);
      },
      async afterCancel(r, actor, reason) {
        if (actor.employeeId !== r.employeeId) await result(r, 'Đơn xin nghỉ việc của bạn đã bị hủy', () => reason ?? '');
      },
    },
    notifier,
  );

  // Ngày nghỉ việc và lý do lưu ở cột riêng; các trường còn lại nằm trong bản chụp theo phiên bản form.
  async function create(actor: Actor, input: { requestTypeId: number; answers: Record<string, unknown> }) {
    const employeeId = employeeIdOf(actor);
    const employee = (await employees.findEmployee(employeeId)) ?? notFound('Nhân viên');
    if (employee.status === 'RESIGNED' || employee.resignDate) fail('VALIDATION', 'Hồ sơ của bạn đã có ngày nghỉ việc.');
    if ((await repo.openOf(employeeId)).length) fail('VALIDATION', 'Bạn đang có đơn xin nghỉ việc chưa xử lý xong. Hãy chờ kết quả hoặc hủy đơn đó trước.');
    const sent = await startSubmission(actor, 'resignation', input, ['lastDate', 'reason']);
    const lastDate = String(sent.params.lastDate);
    if (lastDate < today()) fail('VALIDATION', 'Ngày nghỉ việc dự kiến phải từ hôm nay trở đi.');
    return flow.submit(actor, sent, {
      prefix: 'NV',
      insert: (code) => repo.insert({ lastDate, reason: String(sent.params.reason).trim(), requestTypeId: sent.requestTypeId, code, employeeId }),
      notice: () => () => ({ code: NOTICE, title: t('Có đơn xin nghỉ việc chờ duyệt'), body: t('{name}: nghỉ việc từ {lastDate}.', { name: actor.name, lastDate: dmy(lastDate) }), link: '/don-tu', email: true }),
      log: { action: 'Gửi đơn xin nghỉ việc', detail: { lastDate } },
    });
  }

  async function list(actor: Actor, filter: { employeeId?: number; status?: RequestStatus }) {
    return repo.list(await requestScopeWhere(actor, 'resignation', resignationRequests.employeeId, resignationRequests.id), filter);
  }

  return { ...flow, create, list, waitingForHr: async () => (await repo.approvedWaiting()).length };
}
