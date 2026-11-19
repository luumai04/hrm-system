import type { Actor } from '../../../shared/actor.ts';
import { audit } from '../../../shared/audit.ts';
import { dmy, today } from '../../../shared/clock.ts';
import { tx } from '../../../shared/db.ts';
import { fail, notFound } from '../../../shared/errors.ts';
import type { Notifier } from '../../../shared/notifier.ts';
import { requestCode } from '../../../shared/sequence.ts';
import { employeeIdOf, hasRole, scopeWhere } from './access.ts';
import { createApprovalFlow } from './approval.ts';
import * as employees from '../models/employee.repo.ts';
import * as repo from '../models/resignation.repo.ts';
import { employees as employeesTable, type RequestStatus, type ResignationRequest } from '../models/schema.ts';

const FN = 'core.resignation';
const NOTICE = 'NTF-CORE-09';

export type ResignationService = ReturnType<typeof createResignationService>;

// Đơn xin nghỉ việc đi qua quy trình duyệt nhiều cấp như các đơn khác. Duyệt xong chưa cho nghỉ việc:
// HR cho nghỉ ở hồ sơ nhân viên (chọn người thay thế theo BR-CORE-12) và lúc đó đơn mới Hoàn thành.
export function createResignationService({ notifier }: { notifier: Notifier }) {
  const result = (r: ResignationRequest, title: string, body?: string) =>
    notifier.toEmployees([r.employeeId], { code: NOTICE, title, body, link: '/don-tu?xem=cua-toi', email: true });

  const flow = createApprovalFlow<ResignationRequest>(
    {
      type: 'resignation',
      fn: FN,
      title: 'Đơn xin nghỉ việc',
      find: repo.find,
      setStatus: repo.setStatus,
      assertOpen: async () => {},
      // Người gửi tự hủy khi đang chờ duyệt; HR hủy được cả đơn đã duyệt khi nhân viên đổi ý.
      canCancel: (actor, r) => (actor.employeeId === r.employeeId && r.status === 'PENDING') || (hasRole(actor, 'HR') && (r.status === 'PENDING' || r.status === 'APPROVED')),
      async afterApprove(r) {
        await result(r, 'Đơn xin nghỉ việc của bạn đã được duyệt', `Ngày nghỉ việc dự kiến ${dmy(r.lastDate)}. HR sẽ hoàn tất thủ tục.`);
        const person = await employees.findLite(r.employeeId);
        await notifier.toRole('HR', {
          code: NOTICE,
          title: `Đơn xin nghỉ việc của ${person?.fullName} đã duyệt xong`,
          body: `Ngày nghỉ dự kiến ${dmy(r.lastDate)}. Hãy cho nghỉ việc ở hồ sơ nhân viên.`,
          link: `/nhan-vien/${r.employeeId}`,
          email: true,
        });
      },
      async afterReject(r, _actor, reason) {
        await result(r, 'Đơn xin nghỉ việc của bạn bị từ chối', reason);
      },
      async afterCancel(r, actor, reason) {
        if (actor.employeeId !== r.employeeId) await result(r, 'Đơn xin nghỉ việc của bạn đã bị hủy', reason ?? undefined);
      },
    },
    notifier,
  );

  async function create(actor: Actor, input: { lastDate: string; reason: string }) {
    const employeeId = employeeIdOf(actor);
    const employee = (await employees.findEmployee(employeeId)) ?? notFound('Nhân viên');
    if (employee.status === 'RESIGNED' || employee.resignDate) fail('VALIDATION', 'Hồ sơ của bạn đã có ngày nghỉ việc.');
    if (input.lastDate < today()) fail('VALIDATION', 'Ngày nghỉ việc dự kiến phải từ hôm nay trở đi.');
    if ((await repo.openOf(employeeId)).length) fail('VALIDATION', 'Bạn đang có đơn xin nghỉ việc chưa xử lý xong. Hãy chờ kết quả hoặc hủy đơn đó trước.');
    return tx(async () => {
      const row = await repo.insert({ ...input, code: await requestCode('NV'), employeeId });
      await flow.notifySubmitted(row, { code: NOTICE, title: 'Có đơn xin nghỉ việc chờ duyệt', body: `${actor.name}: nghỉ việc từ ${dmy(input.lastDate)}.`, link: '/don-tu', email: true });
      await audit(actor, 'Gửi đơn xin nghỉ việc', FN, row.id, null, input);
      return row;
    });
  }

  async function list(actor: Actor, filter: { employeeId?: number; status?: RequestStatus }) {
    return repo.list(await scopeWhere(actor, FN, employeesTable.id), filter);
  }

  return { ...flow, create, list, pendingFor: repo.pendingFor, waitingForHr: async () => (await repo.approvedWaiting()).length };
}
