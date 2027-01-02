import { t } from '../../../shared/i18n/index.ts';
import type { Actor } from '../../../shared/actor.ts';
import { diffDays, dm, dmy, today, toMin } from '../../../shared/clock.ts';
import type { Notifier } from '../../../shared/notifier.ts';
import { assertRules, type Rule } from '../../../shared/rules.ts';
import { setting } from '../../../shared/settings.ts';
import { createApprovalFlow, employeeIdOf, pendingPick, requestScopeWhere, startSubmission, type CoreApi, type RequestStatus } from '../../core/index.ts';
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
const summaryOf = (r: { kind: LateEarlyKind; minutes: number }) => t('{kind} {n} phút', { kind: t(KIND_LABEL[r.kind]), n: r.minutes });

export type LateEarlyService = ReturnType<typeof createLateEarlyService>;

// Đơn đi muộn, về sớm (chủ dự án chốt 13/12/2026): duyệt xong thì ca đó không tính muộn / sớm trong số phút đăng ký.
export function createLateEarlyService({ core, periods, processing, notifier }: Deps) {
  const result = (r: LateEarly, approved: boolean, reason?: string | null) =>
    notifier.toEmployees([r.employeeId], () => ({ code: 'NTF-ATT-02', title: t('{title} ngày {date} {result}', { title: t(TITLE), date: dm(r.date), result: approved ? t('được duyệt') : t('bị từ chối') }), body: reason, link: '/don-tu' }));

  const flow = createApprovalFlow<LateEarly>({
    type: 'late-early',
    fn: 'att.late_early',
    title: TITLE,
    find: repo.find,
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
        detail: t('{date}, ca {shiftCode}', { date: dmy(r.request.date), shiftCode: r.shiftCode }),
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
      return c.minutes < 1 || c.minutes > max ? { code: 'VALIDATION', message: t('Số phút mỗi đơn từ 1 đến {max}.', { max }) } : null;
    },
    async (c) =>
      diffDays(c.date, today()) > setting<number>('att.adjust_deadline') && !(await periods.inConfirmation(c.date)) ? { code: 'VALIDATION', message: t('Đã quá hạn tạo đơn cho ngày {date}.', { date: dm(c.date) }) } : null,
    async (c) => {
      const shift = (await schedule.effectiveShifts(c.employeeId, c.date)).find((s) => s.id === c.shiftId);
      if (!shift) return { code: 'VALIDATION', message: t('Ngày {date} bạn không có ca này.', { date: dm(c.date) }) };
      return c.minutes >= toMin(shift.endTime) - toMin(shift.startTime) ? { code: 'VALIDATION', message: t('Số phút phải ít hơn thời lượng ca {code}; nghỉ cả ca thì tạo đơn nghỉ.', { code: shift.code }) } : null;
    },
    async (c) => ((await repo.openOfShift(c.employeeId, c.date, c.shiftId, c.kind)) ? { code: 'VALIDATION', message: t('Ca này đã có đơn {kind} đang chờ hoặc đã duyệt.', { kind: t(KIND_LABEL[c.kind]).toLowerCase() }) } : null),
    async (c) => {
      const max = setting<number>('att.late_early_max');
      const { start, end } = periods.rangeOf(c.date);
      return max && (await repo.countInRange(c.employeeId, start, end)) >= max ? { code: 'VALIDATION', message: t('Bạn đã dùng hết {max} lần đi muộn, về sớm trong kỳ.', { max }) } : null;
    },
  ];

  // Form hợp lệ rồi mới xét nghiệp vụ; các trường HR thêm nằm trong bản chụp theo phiên bản form.
  async function create(actor: Actor, input: { requestTypeId: number; answers: Record<string, unknown> }) {
    const employeeId = employeeIdOf(actor);
    const sent = await startSubmission(actor, 'late-early', input, NATIVE);
    const data = sent.params as unknown as LateEarlyInput;
    await periods.assertOpen(data.date);
    await assertRules(rules, { ...data, employeeId });
    const { date, shiftId, kind, minutes, reason } = data;
    const employee = await core.employee(employeeId);
    return flow.submit(actor, sent, {
      prefix: 'MS',
      insert: (code) => repo.insert({ code, employeeId, requestTypeId: sent.requestTypeId, date, shiftId, kind, minutes, reason }),
      notice: () => () => ({ code: 'NTF-ATT-01', title: t('Có {title} mới', { title: t(TITLE).toLowerCase() }), body: t('{fullName} vừa gửi đơn.', { fullName: employee?.fullName }), link: '/don-tu', email: true }),
    });
  }

  const list = async (actor: Actor, from: string, to?: string, status?: RequestStatus) => repo.list(await requestScopeWhere(actor, 'late-early', attLateEarly.employeeId, attLateEarly.id), from, to, status);

  async function cancelAfterResignation(employeeId: number, resignDate: string) {
    for (const r of await repo.openOf(employeeId)) if (r.status === 'PENDING' || r.date > resignDate) await flow.cancelForResignation(r);
  }

  return { ...flow, create, list, cancelAfterResignation };
}
