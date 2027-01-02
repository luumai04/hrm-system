import { t } from '../../../shared/i18n/index.ts';
import type { Actor } from '../../../shared/actor.ts';
import { addDays, dm, today } from '../../../shared/clock.ts';
import { fail } from '../../../shared/errors.ts';
import type { Notifier } from '../../../shared/notifier.ts';
import { assertRules, type Rule } from '../../../shared/rules.ts';
import { setting } from '../../../shared/settings.ts';
import { createApprovalFlow, employeeIdOf, pendingPick as pick, requestScopeWhere, startSubmission, type CoreApi, type RequestStatus } from '../../core/index.ts';
import type { PeriodService } from './period.service.ts';
import type { AbsencePort } from '../ports.ts';
import type { ProcessingService } from './processing.service.ts';
import * as repo from '../models/request.repo.ts';
import * as schedule from '../models/schedule.repo.ts';
import { attShiftChanges, type ShiftChange } from '../models/schema.ts';
import type { ScheduleService } from './schedule.service.ts';
import { newRequestNotice, resultNotice } from './request-notice.ts';

interface Deps {
  core: CoreApi;
  absence: AbsencePort;
  periods: PeriodService;
  processing: ProcessingService;
  scheduleService: ScheduleService;
  notifier: Notifier;
}

export type ShiftChangeService = ReturnType<typeof createShiftChangeService>;

export function createShiftChangeService({ core, absence, periods, processing, scheduleService, notifier }: Deps) {
  const flow = createApprovalFlow<ShiftChange>({
    type: 'shift-change',
    fn: 'att.shift_change',
    title: 'Yêu cầu đổi ca',
    find: repo.findShiftChange,
    setStatus: repo.setShiftChangeStatus,
    assertOpen: async (r) => periods.assertOpen((await repo.shiftChangeDays(r.id)).map((d) => d.date)),
    canCancel: async (actor, r) => {
      if (actor.employeeId !== r.employeeId) return false;
      if (r.status === 'PENDING') return true;
      return (await repo.shiftChangeDays(r.id)).every((d) => d.date > today());
    },
    pending: async (ids) => (await repo.pendingShiftChangesFor(ids)).map((r) => ({ ...pick(r.request), employeeName: r.employeeName, title: 'Đổi ca', detail: r.dates.map(dm).join(', ') })),
    pendingInRange: repo.pendingShiftChangesInRange,
    // ATT-F08: lịch gốc giữ nguyên, ghi đè từng ngày được duyệt.
    async afterApprove(r) {
      const days = await repo.shiftChangeDays(r.id);
      for (const day of days) {
        const next = await scheduleService.shiftsFromInput({ dayTemplateId: day.dayTemplateId, shiftIds: day.shiftId ? [day.shiftId] : [] });
        await schedule.insertOverrides(next.map((s) => ({ requestId: r.id, employeeId: r.employeeId, date: day.date, shiftId: s.id })));
      }
      await processing.processDays(r.employeeId, days.map((d) => d.date));
      await notifier.toEmployees([r.employeeId], resultNotice('Yêu cầu đổi ca', true));
    },
    async afterReject(r, _actor, reason) {
      await notifier.toEmployees([r.employeeId], resultNotice('Yêu cầu đổi ca', false, reason));
    },
    async afterCancel(r) {
      await schedule.deleteOverridesOfRequest(r.id);
      await processing.processDays(r.employeeId, (await repo.shiftChangeDays(r.id)).map((d) => d.date));
    },
  }, notifier);

  // BR-ATT-06, xét từng ngày đổi theo thứ tự, dừng ở vi phạm đầu tiên.
  const dayRules: Rule<{ employeeId: number; date: string }>[] = [
    (c) => (c.date < addDays(today(), setting('att.shift_change_deadline')) ? { code: 'VALIDATION', message: t('Ngày {date} đã quá hạn tạo yêu cầu đổi ca.', { date: dm(c.date) }) } : null),
    async (c) => ((await repo.shiftChangeOnDate(c.employeeId, c.date)) ? { code: 'MSG-ATT-05', message: t('Ngày {date} đã có yêu cầu đổi ca đang chờ hoặc đã duyệt.', { date: dm(c.date) }) } : null),
    async (c) => (!(await schedule.effectiveShifts(c.employeeId, c.date)).length ? { code: 'VALIDATION', message: t('Ngày {date} chưa có lịch làm việc.', { date: dm(c.date) }) } : null),
    async (c) => ((await absence.absencesOn(c.employeeId, c.date)).some((a) => a.session === 'ALL') ? { code: 'VALIDATION', message: t('Ngày {date} đã có đơn nghỉ cả ngày được duyệt.', { date: dm(c.date) }) } : null),
  ];

  // Ngày đổi, mẫu khung giờ mới và lý do lưu ở bảng riêng của đơn; trường HR thêm nằm trong bản chụp theo phiên bản form.
  const NATIVE = ['dates', 'dayTemplateId', 'reason'];

  async function create(actor: Actor, input: { requestTypeId: number; answers: Record<string, unknown> }) {
    const employeeId = employeeIdOf(actor);
    const sent = await startSubmission(actor, 'shift-change', input, NATIVE);
    const dates = sent.params.dates as string[];
    const days = dates.map((date) => ({ date, dayTemplateId: Number(sent.params.dayTemplateId), shiftId: null }));
    if (!days.length || days.length > 31) fail('VALIDATION', 'Yêu cầu đổi ca gồm 1 đến 31 ngày.');
    for (const day of days) await assertRules(dayRules, { employeeId, date: day.date });
    await periods.assertOpen(dates);
    const notice = await newRequestNotice(core, employeeId, 'Có yêu cầu đổi ca mới');
    return flow.submit(actor, sent, {
      prefix: 'DC',
      insert: (code) => repo.insertShiftChange({ code, employeeId, reason: String(sent.params.reason), requestTypeId: sent.requestTypeId }, days),
      notice: () => notice,
    });
  }

  const list = async (actor: Actor, status?: RequestStatus) => repo.listShiftChanges(await requestScopeWhere(actor, 'shift-change', attShiftChanges.employeeId, attShiftChanges.id), status);

  // Đơn chờ duyệt hủy hết; đơn đã duyệt chỉ hủy khi mọi ngày đổi đều sau ngày nghỉ.
  async function cancelAfterResignation(employeeId: number, resignDate: string) {
    for (const r of await repo.openShiftChangesOf(employeeId)) {
      if (r.status === 'PENDING' || (await repo.shiftChangeDays(r.id)).every((d) => d.date > resignDate)) await flow.cancelForResignation(r);
    }
  }

  return { ...flow, create, list, cancelAfterResignation };
}
