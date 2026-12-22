import type { Actor } from '../../../shared/actor.ts';
import { audit } from '../../../shared/audit.ts';
import { addDays, diffDays, dm, dmy, fromMin, lastDayOfMonth, minutesBetween, nowStr, toMin, today } from '../../../shared/clock.ts';
import { tx } from '../../../shared/db.ts';
import { fail, forbidden } from '../../../shared/errors.ts';
import type { Notifier } from '../../../shared/notifier.ts';
import { assertRules, type Rule } from '../../../shared/rules.ts';
import { requestCode } from '../../../shared/sequence.ts';
import { setting } from '../../../shared/settings.ts';
import { actsAsHr, answersFromParams, assertInScope, createApprovalFlow, employeeIdOf, pendingPick as pick, prepareSubmission, requestTypeFor, scopeWhere, workflowOfType, type CoreApi, type RequestStatus } from '../../core/index.ts';
import type { CalendarService } from './calendar.service.ts';
import type { PeriodService } from './period.service.ts';
import { windowOf, type AdjustmentKind } from '../models/policy.ts';
import type { AbsencePort } from '../ports.ts';
import type { ProcessingService } from './processing.service.ts';
import * as punches from '../models/punch.repo.ts';
import * as repo from '../models/request.repo.ts';
import * as schedule from '../models/schedule.repo.ts';
import { attAdjustments, attOtRequests, attShiftChanges, type Adjustment, type OtRequest, type ShiftChange } from '../models/schema.ts';
import type { ScheduleService } from './schedule.service.ts';
import { otLimitsFor } from './ot-limits.ts';
import * as shifts from '../models/shift.repo.ts';

interface Deps {
  core: CoreApi;
  absence: AbsencePort;
  calendar: CalendarService;
  periods: PeriodService;
  processing: ProcessingService;
  scheduleService: ScheduleService;
  notifier: Notifier;
}

const NOTICE_NEW = 'NTF-ATT-01';
const NOTICE_RESULT = 'NTF-ATT-02';

// Báo người duyệt cấp đầu theo quy trình duyệt đã thiết lập (core/approval.ts).
async function newRequestNotice(core: CoreApi, employeeId: number, title: string) {
  const employee = await core.employee(employeeId);
  return { code: NOTICE_NEW, title, body: `${employee?.fullName} vừa gửi yêu cầu.`, link: '/don-tu', email: true };
}

const resultNotice = (title: string, approved: boolean, reason?: string | null) => ({
  code: NOTICE_RESULT,
  title: `${title} ${approved ? 'được duyệt' : 'bị từ chối'}`,
  body: reason,
  link: '/don-tu',
});

export function createShiftChangeService({ core, absence, periods, processing, scheduleService, notifier }: Deps) {
  const flow = createApprovalFlow<ShiftChange>({
    type: 'shift-change',
    fn: 'att.shift_change',
    title: 'Yêu cầu đổi ca',
    find: repo.findShiftChange,
    workflowOf: (r) => workflowOfType('shift-change', r.requestTypeId),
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
    (c) => (c.date < addDays(today(), setting('att.shift_change_deadline')) ? { code: 'VALIDATION', message: `Ngày ${dm(c.date)} đã quá hạn tạo yêu cầu đổi ca.` } : null),
    async (c) => ((await repo.shiftChangeOnDate(c.employeeId, c.date)) ? { code: 'MSG-ATT-05', message: `Ngày ${dm(c.date)} đã có yêu cầu đổi ca đang chờ hoặc đã duyệt.` } : null),
    async (c) => (!(await schedule.effectiveShifts(c.employeeId, c.date)).length ? { code: 'VALIDATION', message: `Ngày ${dm(c.date)} chưa có lịch làm việc.` } : null),
    async (c) => ((await absence.absencesOn(c.employeeId, c.date)).some((a) => a.session === 'ALL') ? { code: 'VALIDATION', message: `Ngày ${dm(c.date)} đã có đơn nghỉ cả ngày được duyệt.` } : null),
  ];

  // Ngày đổi, mẫu khung giờ mới và lý do lưu ở bảng riêng của đơn; trường HR thêm nằm trong bản chụp theo phiên bản form.
  const NATIVE = ['dates', 'dayTemplateId', 'reason'];

  async function create(actor: Actor, input: { requestTypeId: number; answers: Record<string, unknown> }) {
    const employeeId = employeeIdOf(actor);
    const requestTypeId = (await requestTypeFor('shift-change', input.requestTypeId)) ?? fail('VALIDATION', 'Loại đơn không đúng.');
    const sent = await prepareSubmission(actor, requestTypeId, input.answers, NATIVE);
    const dates = sent.params.dates as string[];
    const days = dates.map((date) => ({ date, dayTemplateId: Number(sent.params.dayTemplateId), shiftId: null }));
    if (!days.length || days.length > 31) fail('VALIDATION', 'Yêu cầu đổi ca gồm 1 đến 31 ngày.');
    for (const day of days) await assertRules(dayRules, { employeeId, date: day.date });
    await periods.assertOpen(dates);
    return tx(async () => {
      const row = await repo.insertShiftChange({ code: await requestCode('DC'), employeeId, reason: String(sent.params.reason), requestTypeId }, days);
      await sent.save('shift-change', row.id);
      await flow.notifySubmitted(row, await newRequestNotice(core, employeeId, 'Có yêu cầu đổi ca mới'));
      return row;
    });
  }

  const list = async (actor: Actor, status?: RequestStatus) => repo.listShiftChanges(await scopeWhere(actor, 'att.shift_change', attShiftChanges.employeeId), status);

  // Đơn chờ duyệt hủy hết; đơn đã duyệt chỉ hủy khi mọi ngày đổi đều sau ngày nghỉ.
  async function cancelAfterResignation(employeeId: number, resignDate: string) {
    for (const r of await repo.openShiftChangesOf(employeeId)) {
      if (r.status === 'PENDING' || (await repo.shiftChangeDays(r.id)).every((d) => d.date > resignDate)) await flow.cancelForResignation(r);
    }
  }

  return { ...flow, create, list, cancelAfterResignation };
}

export function createAdjustmentService({ core, periods, processing, notifier }: Deps) {
  async function applyPunches(r: Adjustment, actorName: string) {
    const addPunch = (time: string, kind: 'IN' | 'OUT') =>
      punches.insertPunch({ employeeId: r.employeeId, at: `${r.date} ${time}:00`, source: 'ADJUST', kind, refType: 'adjustment', refId: r.id, device: actorName });
    if (r.checkIn) await addPunch(r.checkIn, 'IN');
    if (r.checkOut) await addPunch(r.checkOut, 'OUT');
    await processing.processDays(r.employeeId, [r.date]);
  }

  const flow = createApprovalFlow<Adjustment>({
    type: 'adjustment',
    fn: 'att.adjustment',
    title: 'Yêu cầu điều chỉnh',
    find: repo.findAdjustment,
    workflowOf: (r) => workflowOfType('adjustment', r.requestTypeId),
    setStatus: repo.setAdjustmentStatus,
    assertOpen: (r) => periods.assertOpen(r.date),
    // Đơn đã duyệt: người duyệt hoặc HR hủy khi kỳ công chưa chốt (assertOpen), bắt buộc lý do (chủ dự án chốt 22/12/2026).
    canCancel: (actor, r) => (r.status === 'PENDING' ? actor.employeeId === r.employeeId : actsAsHr(actor) || (actor.employeeId !== null && actor.employeeId === r.deciderId)),
    pending: async (ids) =>
      (await repo.pendingAdjustmentsFor(ids)).map((r) => ({
        ...pick(r.request),
        employeeName: r.employeeName,
        title: `Điều chỉnh chấm công ca ${r.shiftCode}`,
        detail: `${dmy(r.request.date)}, vào ${r.request.checkIn ?? '–'}, ra ${r.request.checkOut ?? '–'}`,
      })),
    pendingInRange: repo.pendingAdjustmentsInRange,
    async afterApprove(r, actor) {
      await applyPunches(r, actor.name);
      await notifier.toEmployees([r.employeeId], resultNotice('Yêu cầu điều chỉnh', true));
    },
    async afterReject(r, _actor, reason) {
      await notifier.toEmployees([r.employeeId], resultNotice('Yêu cầu điều chỉnh', false, reason));
    },
    async afterCancel(r, _actor, reason) {
      if (r.status !== 'APPROVED') return;
      if (!reason?.trim()) fail('VALIDATION', 'Hủy đơn điều chỉnh đã duyệt bắt buộc nhập lý do.');
      await punches.deletePunchesOf('adjustment', r.id);
      await processing.processDays(r.employeeId, [r.date]);
      await notifier.toEmployees([r.employeeId], { code: NOTICE_RESULT, title: 'Yêu cầu điều chỉnh đã bị hủy', body: reason, link: '/don-tu' });
    },
  }, notifier);

  type AdjustmentInput = {
    date: string;
    shiftId: number;
    kind: AdjustmentKind;
    checkIn: string | null;
    checkOut: string | null;
    reason: string;
    requestTypeId?: number | null;
  };

  // Tham số nghiệp vụ lưu ở cột riêng của đơn; trường HR thêm nằm trong bản chụp theo phiên bản form.
  const NATIVE = ['date', 'shiftId', 'kind', 'checkIn', 'checkOut', 'reason'];
  const inputOf = (p: Record<string, unknown>): AdjustmentInput => ({ date: String(p.date), shiftId: Number(p.shiftId), kind: p.kind as AdjustmentKind, checkIn: (p.checkIn as string | undefined) ?? null, checkOut: (p.checkOut as string | undefined) ?? null, reason: String(p.reason) });

  async function assertTimes(input: AdjustmentInput) {
    const shift = await shifts.findShift(input.shiftId);
    if (!shift) fail('VALIDATION', 'Ca không tồn tại.');
    if (input.kind !== 'OUT' && !input.checkIn) fail('VALIDATION', 'Vui lòng nhập giờ vào.');
    if (input.kind !== 'IN' && !input.checkOut) fail('VALIDATION', 'Vui lòng nhập giờ ra.');
    const { from, to } = windowOf(shift);
    for (const time of [input.checkIn, input.checkOut]) {
      if (time && (toMin(time) < from || toMin(time) > to)) fail('MSG-ATT-03', `Giờ đề nghị phải trong khoảng ${fromMin(from)}–${fromMin(to)}.`);
    }
  }

  // BR-ATT-14.
  const limits: Rule<AdjustmentInput & { employeeId: number }>[] = [
    async (c) =>
      diffDays(c.date, today()) > setting<number>('att.adjust_deadline') && !(await periods.inConfirmation(c.date)) ? { code: 'MSG-ATT-03', message: `Đã quá hạn điều chỉnh ngày ${dm(c.date)}` } : null,
    (c) => (c.date > today() ? { code: 'VALIDATION', message: 'Không điều chỉnh cho ngày tương lai.' } : null),
    async (c) => {
      const max = setting('att.adjust_max');
      const { start, end } = periods.rangeOf(c.date);
      return max && (await repo.countAdjustmentsInRange(c.employeeId, start, end)) >= max ? { code: 'MSG-ATT-03', message: `Bạn đã dùng hết ${max} lần điều chỉnh trong kỳ` } : null;
    },
    async (c) => ((await repo.pendingAdjustmentOfShift(c.employeeId, c.date, c.shiftId)) ? { code: 'VALIDATION', message: 'Ca này đã có yêu cầu điều chỉnh đang chờ duyệt.' } : null),
  ];

  // Dùng chung cho tạo yêu cầu và thẻ xác nhận của trợ lý (AGT-02).
  async function validate(actor: Actor, input: AdjustmentInput) {
    const employeeId = employeeIdOf(actor);
    await periods.assertOpen(input.date);
    await assertRules(limits, { ...input, employeeId });
    await assertTimes(input);
    return employeeId;
  }

  // AGT-02: kiểm tra trước khi trợ lý hiện thẻ xác nhận. Loại hệ thống có trường bắt buộc mà trợ lý không điền được thì báo ngay.
  async function check(actor: Actor, input: AdjustmentInput) {
    const employeeId = await validate(actor, input);
    const requestTypeId = (await requestTypeFor('adjustment', null)) ?? fail('VALIDATION', 'Chưa có loại đơn điều chỉnh chấm công.');
    await prepareSubmission(actor, requestTypeId, await answersFromParams(requestTypeId, input), NATIVE);
    return employeeId;
  }

  // Gửi theo câu trả lời của form loại đơn: form hợp lệ rồi mới xét hạn, số lần, giờ trong cửa sổ ca.
  async function create(actor: Actor, input: { requestTypeId: number; answers: Record<string, unknown> }) {
    const requestTypeId = (await requestTypeFor('adjustment', input.requestTypeId)) ?? fail('VALIDATION', 'Loại đơn không đúng.');
    const sent = await prepareSubmission(actor, requestTypeId, input.answers, NATIVE);
    const data = inputOf(sent.params);
    const employeeId = await validate(actor, data);
    return tx(async () => {
      const row = await repo.insertAdjustment({ ...data, requestTypeId, code: await requestCode('DCC'), employeeId, createdBy: actor.name });
      await sent.save('adjustment', row.id);
      await flow.notifySubmitted(row, await newRequestNotice(core, employeeId, 'Có yêu cầu điều chỉnh chấm công mới'));
      return row;
    });
  }

  // Trợ lý AI và dữ liệu mẫu gửi bằng loại hệ thống, câu trả lời dựng từ giá trị đã biết.
  async function createDefault(actor: Actor, input: AdjustmentInput) {
    const requestTypeId = (await requestTypeFor('adjustment', null)) ?? fail('VALIDATION', 'Chưa có loại đơn điều chỉnh chấm công.');
    return create(actor, { requestTypeId, answers: await answersFromParams(requestTypeId, input) });
  }

  // F13.3: HR điều chỉnh trực tiếp, không bị giới hạn hạn và số lần; ghi duyệt thay ở mọi cấp qua quy trình duyệt.
  async function createDirect(actor: Actor, employeeId: number, input: AdjustmentInput) {
    await periods.assertOpen(input.date);
    await assertTimes(input);
    return tx(async () => {
      const row = await repo.insertAdjustment({ ...input, requestTypeId: await requestTypeFor('adjustment', input.requestTypeId), code: await requestCode('DCC'), employeeId, createdBy: actor.name, direct: true });
      await audit(actor, 'HR điều chỉnh trực tiếp', 'att.adjustment', row.id, null, input);
      return flow.approveOnBehalf(actor, row.id, 'HR điều chỉnh trực tiếp');
    });
  }

  const list = async (actor: Actor, from: string, to: string, status?: RequestStatus) =>
    repo.listAdjustments(await scopeWhere(actor, 'att.adjustment', attAdjustments.employeeId), from, to, status);

  async function history(actor: Actor, employeeId: number, date: string) {
    await assertInScope(actor, 'att.adjustment', employeeId);
    return repo.adjustmentsOfDay(employeeId, date);
  }

  async function cancelAfterResignation(employeeId: number) {
    for (const r of await repo.pendingAdjustmentsOf(employeeId)) await flow.cancelForResignation(r);
  }

  return { ...flow, check, create, createDefault, createDirect, list, history, cancelAfterResignation };
}

export function createOtService({ core, calendar, periods, processing, notifier }: Deps) {
  const minutesOf = (r: { startTime: string; endTime: string }) => toMin(r.endTime) - toMin(r.startTime);

  const flow = createApprovalFlow<OtRequest>({
    type: 'ot',
    fn: 'att.ot',
    title: 'Yêu cầu OT',
    find: repo.findOt,
    workflowOf: (r) => workflowOfType('ot', r.requestTypeId),
    setStatus: repo.setOtStatus,
    assertOpen: (r) => periods.assertOpen(r.date),
    canCancel(actor, r) {
      if (actor.employeeId !== r.createdById) return false;
      return r.status === 'PENDING' || `${r.date} ${r.startTime}:00` > nowStr();
    },
    pending: async (ids) =>
      (await repo.pendingOtFor(ids)).map((r) => ({ ...pick(r.request), employeeName: r.employeeName, title: 'Làm thêm giờ', detail: `${dmy(r.request.date)}, ${r.request.startTime}–${r.request.endTime}${r.request.makeupDate ? `, làm bù cho ngày ${dmy(r.request.makeupDate)}` : ''}` })),
    pendingInRange: repo.pendingOtInRange,
    async afterApprove(r) {
      await processing.processDays(r.employeeId, [r.date]);
      await notifier.toEmployees([r.employeeId], resultNotice('Yêu cầu OT', true));
    },
    async afterReject(r, _actor, reason) {
      await notifier.toEmployees([r.employeeId], resultNotice('Yêu cầu OT', false, reason));
    },
    async afterCancel(r) {
      await processing.processDays(r.employeeId, r.makeupDate ? [r.date, r.makeupDate] : [r.date]);
    },
  }, notifier);

  type OtInput = {
    date: string;
    startTime: string;
    endTime: string;
    reason: string;
    employeeIds?: number[];
    makeupDate?: string;
  };
  // Giờ OT, ngày, lý do, người làm thêm và ngày làm bù lưu ở cột riêng của đơn; trường HR thêm nằm trong bản chụp theo phiên bản form.
  const NATIVE = ['date', 'startTime', 'endTime', 'reason', 'employeeIds', 'makeupDate'];
  type OtContext = OtInput & { employeeId: number };

  const limitsOf = async (employeeId: number) => otLimitsFor((await core.employee(employeeId))?.workType);

  const hours = (minutes: number) => Math.round((minutes / 60) * 10) / 10;

  const limitViolation = (scope: string, used: number, extra: number, maxHours: number) =>
    used + extra > maxHours * 60 ? { code: 'MSG-ATT-04', message: `Vượt giới hạn OT ${scope}: đã có ${hours(used)} giờ, tối đa ${maxHours} giờ` } : null;

  // BR-ATT-15.
  const rules: Rule<OtContext>[] = [
    (c) => (toMin(c.endTime) <= toMin(c.startTime) ? { code: 'VALIDATION', message: 'Giờ kết thúc phải sau giờ bắt đầu.' } : null),
    (c) => (minutesOf(c) < setting<number>('att.ot_min') ? { code: 'VALIDATION', message: `Thời lượng OT tối thiểu ${setting('att.ot_min')} phút.` } : null),
    (c) => {
      if (!setting<boolean>('att.ot_pre_approval')) return null;
      const late = minutesBetween(`${c.date} ${c.startTime}:00`, nowStr()) > 0 && diffDays(c.date, today()) > setting<number>('att.ot_late_days');
      return late ? { code: 'VALIDATION', message: `Yêu cầu OT phải tạo trước giờ bắt đầu hoặc tối đa ${setting('att.ot_late_days')} ngày sau.` } : null;
    },
    async (c) => {
      const overlaps = (s: { startTime: string; endTime: string }) => c.startTime < s.endTime && s.startTime < c.endTime;
      const shift = (await schedule.effectiveShifts(c.employeeId, c.date)).find(overlaps);
      return shift ? { code: 'MSG-ATT-04', message: `Thời gian OT trùng ca ${shift.code} (${shift.startTime}–${shift.endTime}).` } : null;
    },
    async (c) => {
      const clash = (await repo.otOfDay(c.employeeId, c.date)).find((r) => c.startTime < r.endTime && r.startTime < c.endTime);
      return clash ? { code: 'MSG-ATT-04', message: `Thời gian OT trùng yêu cầu ${clash.code}.` } : null;
    },
    async (c) => {
      const type = await calendar.dayType(c.date);
      const key = type === 'WORK' || type === 'MAKEUP' ? 'att.ot_limit_workday' : 'att.ot_limit_offday';
      return limitViolation('ngày', await repo.otMinutesInRange(c.employeeId, c.date, c.date), minutesOf(c), setting(key));
    },
    async (c) => {
      const year = Number(c.date.slice(0, 4));
      const month = Number(c.date.slice(5, 7));
      const start = `${c.date.slice(0, 7)}-01`;
      const end = `${c.date.slice(0, 7)}-${String(lastDayOfMonth(year, month)).padStart(2, '0')}`;
      return limitViolation('tháng', await repo.otMinutesInRange(c.employeeId, start, end), minutesOf(c), (await limitsOf(c.employeeId)).month);
    },
    async (c) => {
      const year = c.date.slice(0, 4);
      return limitViolation('năm', await repo.otMinutesInRange(c.employeeId, `${year}-01-01`, `${year}-12-31`), minutesOf(c), (await limitsOf(c.employeeId)).year);
    },
  ];

  // OT làm bù (chốt 22/12/2026): loại đơn bật hoặc tắt riêng, bỏ trống thì theo cấu hình công ty; chỉ bù cho chính người tạo,
  // một ngày có đi muộn, về sớm trong cùng kỳ công với ngày làm thêm.
  async function assertMakeup(input: OtInput, config: Record<string, string>, targets: number[], self: number) {
    const date = input.makeupDate!;
    const enabled = config.makeup ? config.makeup === 'ON' : setting<boolean>('att.ot_makeup');
    if (!enabled) fail('VALIDATION', 'Loại đơn OT này không dùng để làm bù đi muộn, về sớm. Hãy bỏ trống ô Làm bù cho ngày.');
    if (targets.some((id) => id !== self)) fail('VALIDATION', 'Làm bù chỉ dùng khi tạo OT cho chính bạn.');
    if (periods.rangeOf(date).start !== periods.rangeOf(input.date).start) fail('VALIDATION', 'Ngày làm bù phải cùng kỳ công với ngày làm thêm.');
    if (date > today()) fail('VALIDATION', 'Ngày làm bù phải là ngày đã qua.');
    await periods.assertOpen(date);
    if (!(await processing.lateEarlyMinutes(self, date))) fail('VALIDATION', `Ngày ${dmy(date)} không có phút đi muộn, về sớm để làm bù.`);
  }

  // F15.1: Manager tạo cho nhân viên Team thì duyệt luôn; tạo cho mình vẫn chờ người duyệt.
  async function create(actor: Actor, form: { requestTypeId: number; answers: Record<string, unknown> }) {
    const self = employeeIdOf(actor);
    const requestTypeId = (await requestTypeFor('ot', form.requestTypeId)) ?? fail('VALIDATION', 'Loại đơn không đúng.');
    const sent = await prepareSubmission(actor, requestTypeId, form.answers, NATIVE);
    const input = sent.params as unknown as OtInput;
    const targets = input.employeeIds?.length ? input.employeeIds : [self];
    await periods.assertOpen(input.date);
    if (input.makeupDate) await assertMakeup(input, sent.effectConfig, targets, self);
    return tx(async () => {
      const rows: OtRequest[] = [];
      for (const employeeId of targets) {
        if (employeeId !== self) {
          await assertInScope(actor, 'att.ot', employeeId);
          if ((await core.employee(employeeId))?.managerId !== self) forbidden();
        }
        await assertRules(rules, { ...input, employeeId });
        const forTeam = employeeId !== self;
        const row = await repo.insertOt({
          code: await requestCode('OT'),
          employeeId,
          date: input.date,
          startTime: input.startTime,
          endTime: input.endTime,
          reason: input.reason,
          makeupDate: input.makeupDate ?? null,
          requestTypeId,
          createdById: self,
        });
        await sent.save('ot', row.id);
        if (forTeam) {
          rows.push(await flow.approveOnBehalf(actor, row.id, 'Quản lý tạo cho nhân viên, duyệt luôn'));
        } else {
          rows.push(row);
          await flow.notifySubmitted(row, await newRequestNotice(core, employeeId, 'Có yêu cầu OT mới'));
        }
      }
      return rows;
    });
  }

  // AGT-02: trợ lý chỉ tạo OT cho chính người hỏi; kiểm tra đủ BR-ATT-15 trước khi hiện thẻ xác nhận.
  // Loại hệ thống có trường bắt buộc mà trợ lý không điền được thì báo ngay.
  async function check(actor: Actor, input: OtInput) {
    await periods.assertOpen(input.date);
    await assertRules(rules, { ...input, employeeId: employeeIdOf(actor) });
    const requestTypeId = (await requestTypeFor('ot', null)) ?? fail('VALIDATION', 'Chưa có loại đơn OT.');
    await prepareSubmission(actor, requestTypeId, await answersFromParams(requestTypeId, input), NATIVE);
  }

  // Trợ lý AI và dữ liệu mẫu gửi bằng loại hệ thống, câu trả lời dựng từ giá trị đã biết.
  async function createDefault(actor: Actor, input: OtInput) {
    const requestTypeId = (await requestTypeFor('ot', null)) ?? fail('VALIDATION', 'Chưa có loại đơn OT.');
    return create(actor, { requestTypeId, answers: await answersFromParams(requestTypeId, input) });
  }

  const list = async (actor: Actor, from: string, to: string, status?: RequestStatus) =>
    repo.listOt(await scopeWhere(actor, 'att.ot', attOtRequests.employeeId), from, to, status);

  async function cancelAfterResignation(employeeId: number, resignDate: string) {
    for (const r of await repo.otToCancel(employeeId, resignDate)) await flow.cancelForResignation(r);
  }

  return { ...flow, check, create, createDefault, list, cancelAfterResignation, limitsOf };
}
