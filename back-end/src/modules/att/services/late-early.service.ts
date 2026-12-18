import type { Actor } from '../../../shared/actor.ts';
import { diffDays, dm, dmy, today, toMin } from '../../../shared/clock.ts';
import { tx } from '../../../shared/db.ts';
import type { Notifier } from '../../../shared/notifier.ts';
import { assertRules, type Rule } from '../../../shared/rules.ts';
import { requestCode } from '../../../shared/sequence.ts';
import { setting } from '../../../shared/settings.ts';
import { createApprovalFlow, employeeIdOf, pendingPick, prepareSubmission, requestTypeFor, scopeWhere, workflowOfType, type CoreApi, type RequestStatus } from '../../core/index.ts';
import * as repo from '../models/late-early.repo.ts';
import type { LateEarlyKind } from '../models/policy.ts';
import * as schedule from '../models/schedule.repo.ts';
import { attLateEarly, type LateEarly } from '../models/schema.ts';
import type { PeriodService } from './period.service.ts';
import type { ProcessingService } from './processing.service.ts';

interface Deps {
  core: CoreApi;
  periods: PeriodService;
  processing: ProcessingService;
  notifier: Notifier;
}

// Tham số nghiệp vụ của đơn, lấy từ câu trả lời theo form của loại đơn.
export interface LateEarlyInput {
  date: string;
  shiftId: number;
  kind: LateEarlyKind;
  minutes: number;
  reason: string;
}

const NATIVE = ['date', 'shiftId', 'kind', 'minutes', 'reason'];

const KIND_LABEL: Record<LateEarlyKind, string> = { LATE: 'Đi muộn', EARLY: 'Về sớm' };
const TITLE = 'Đơn đi muộn, về sớm';
const summaryOf = (r: { kind: LateEarlyKind; minutes: number }) => `${KIND_LABEL[r.kind]} ${r.minutes} phút`;

export type LateEarlyService = ReturnType<typeof createLateEarlyService>;

// Đơn đi muộn, về sớm (chủ dự án chốt 13/12/2026): duyệt xong thì ca đó không tính muộn / sớm trong số phút đăng ký.
export function createLateEarlyService({ core, periods, processing, notifier }: Deps) {
  const result = (r: LateEarly, approved: boolean, reason?: string | null) =>
    notifier.toEmployees([r.employeeId], { code: 'NTF-ATT-02', title: `${TITLE} ngày ${dm(r.date)} ${approved ? 'được duyệt' : 'bị từ chối'}`, body: reason, link: '/don-tu' });

  const flow = createApprovalFlow<LateEarly>({
    type: 'late-early',
    fn: 'att.late_early',
    title: TITLE,
    find: repo.find,
    workflowOf: (r) => workflowOfType('late-early', r.requestTypeId),
    setStatus: repo.setStatus,
    assertOpen: (r) => periods.assertOpen(r.date),
    // Người gửi hủy khi còn chờ, hoặc khi đã duyệt mà chưa tới ngày.
    canCancel: (actor, r) => actor.employeeId === r.employeeId && (r.status === 'PENDING' || r.date > today()),
    pending: async (ids) =>
      (await repo.pendingFor(ids)).map((r) => ({
        ...pendingPick(r.request),
        employeeName: r.employeeName,
        title: summaryOf(r.request),
        summary: summaryOf(r.request),
        detail: `${dmy(r.request.date)}, ca ${r.shiftCode}`,
      })),
    pendingInRange: repo.pendingInRange,
    async afterApprove(r) {
      await processing.processDays(r.employeeId, [r.date]);
      await result(r, true);
    },
    async afterReject(r, _actor, reason) {
      await result(r, false, reason);
    },
    async afterCancel(r) {
      await processing.processDays(r.employeeId, [r.date]);
    },
  }, notifier);

  type Context = LateEarlyInput & { employeeId: number };
  // Xét theo thứ tự, dừng ở vi phạm đầu tiên. Hạn tạo như điều chỉnh chấm công (BR-ATT-14), được tạo trước cho ngày tới.
  const rules: Rule<Context>[] = [
    (c) => {
      const max = setting<number>('att.late_early_minutes');
      return c.minutes < 1 || c.minutes > max ? { code: 'VALIDATION', message: `Số phút mỗi đơn từ 1 đến ${max}.` } : null;
    },
    async (c) =>
      diffDays(c.date, today()) > setting<number>('att.adjust_deadline') && !(await periods.inConfirmation(c.date)) ? { code: 'VALIDATION', message: `Đã quá hạn tạo đơn cho ngày ${dm(c.date)}.` } : null,
    async (c) => {
      const shift = (await schedule.effectiveShifts(c.employeeId, c.date)).find((s) => s.id === c.shiftId);
      if (!shift) return { code: 'VALIDATION', message: `Ngày ${dm(c.date)} bạn không có ca này.` };
      return c.minutes >= toMin(shift.endTime) - toMin(shift.startTime) ? { code: 'VALIDATION', message: `Số phút phải ít hơn thời lượng ca ${shift.code}; nghỉ cả ca thì tạo đơn nghỉ.` } : null;
    },
    async (c) => ((await repo.openOfShift(c.employeeId, c.date, c.shiftId, c.kind)) ? { code: 'VALIDATION', message: `Ca này đã có đơn ${KIND_LABEL[c.kind].toLowerCase()} đang chờ hoặc đã duyệt.` } : null),
    async (c) => {
      const max = setting<number>('att.late_early_max');
      const { start, end } = periods.rangeOf(c.date);
      return max && (await repo.countInRange(c.employeeId, start, end)) >= max ? { code: 'VALIDATION', message: `Bạn đã dùng hết ${max} lần đi muộn, về sớm trong kỳ.` } : null;
    },
  ];

  // Form hợp lệ rồi mới xét nghiệp vụ; các trường HR thêm nằm trong bản chụp theo phiên bản form.
  async function create(actor: Actor, input: { requestTypeId: number; answers: Record<string, unknown> }) {
    const employeeId = employeeIdOf(actor);
    const requestTypeId = await requestTypeFor('late-early', input.requestTypeId);
    const sent = await prepareSubmission(actor, input.requestTypeId, input.answers, NATIVE);
    const data = sent.params as unknown as LateEarlyInput;
    await periods.assertOpen(data.date);
    await assertRules(rules, { ...data, employeeId });
    return tx(async () => {
      const row = await repo.insert({ code: await requestCode('MS'), employeeId, requestTypeId, date: data.date, shiftId: data.shiftId, kind: data.kind, minutes: data.minutes, reason: data.reason });
      await sent.save('late-early', row.id);
      const employee = await core.employee(employeeId);
      await flow.notifySubmitted(row, { code: 'NTF-ATT-01', title: `Có ${TITLE.toLowerCase()} mới`, body: `${employee?.fullName} vừa gửi đơn.`, link: '/don-tu', email: true });
      return row;
    });
  }

  const list = async (actor: Actor, from: string, to: string, status?: RequestStatus) => repo.list(await scopeWhere(actor, 'att.late_early', attLateEarly.employeeId), from, to, status);

  async function cancelAfterResignation(employeeId: number, resignDate: string) {
    for (const r of await repo.openOf(employeeId)) if (r.status === 'PENDING' || r.date > resignDate) await flow.cancelForResignation(r);
  }

  return { ...flow, create, list, cancelAfterResignation };
}
