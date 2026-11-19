import type { Actor } from '../../../shared/actor.ts';
import { audit } from '../../../shared/audit.ts';
import { addDays, diffDays, dm, fromMin, lastDayOfMonth, minutesBetween, nowStr, toMin, today } from '../../../shared/clock.ts';
import { tx } from '../../../shared/db.ts';
import { fail, forbidden } from '../../../shared/errors.ts';
import type { Notifier } from '../../../shared/notifier.ts';
import { assertRules, type Rule } from '../../../shared/rules.ts';
import { requestCode } from '../../../shared/sequence.ts';
import { setting } from '../../../shared/settings.ts';
import { assertInScope, createApprovalFlow, employeeIdOf, scopeWhere, type CoreApi, type RequestStatus } from '../../core/index.ts';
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
    setStatus: repo.setShiftChangeStatus,
    assertOpen: async (r) => periods.assertOpen((await repo.shiftChangeDays(r.id)).map((d) => d.date)),
    canCancel: async (actor, r) => {
      if (actor.employeeId !== r.employeeId) return false;
      if (r.status === 'PENDING') return true;
      return (await repo.shiftChangeDays(r.id)).every((d) => d.date > today());
    },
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

  // BR-ATT-06.
  async function create(actor: Actor, input: { days: { date: string; dayTemplateId: number | null; shiftId: number | null }[]; reason: string }) {
    const employeeId = employeeIdOf(actor);
    if (!input.days.length || input.days.length > 31) fail('VALIDATION', 'Yêu cầu đổi ca gồm 1 đến 31 ngày.');
    const earliest = addDays(today(), setting('att.shift_change_deadline'));
    for (const day of input.days) {
      if (day.date < earliest) fail('VALIDATION', `Ngày ${dm(day.date)} đã quá hạn tạo yêu cầu đổi ca.`);
      if (await repo.shiftChangeOnDate(employeeId, day.date)) fail('MSG-ATT-05', `Ngày ${dm(day.date)} đã có yêu cầu đổi ca đang chờ hoặc đã duyệt.`);
      if (!(await schedule.effectiveShifts(employeeId, day.date)).length) fail('VALIDATION', `Ngày ${dm(day.date)} chưa có lịch làm việc.`);
      if ((await absence.absencesOn(employeeId, day.date)).some((a) => a.session === 'ALL')) fail('VALIDATION', `Ngày ${dm(day.date)} đã có đơn nghỉ cả ngày được duyệt.`);
    }
    await periods.assertOpen(input.days.map((d) => d.date));
    return tx(async () => {
      const row = await repo.insertShiftChange({ code: await requestCode('DC'), employeeId, reason: input.reason }, input.days);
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
    setStatus: repo.setAdjustmentStatus,
    assertOpen: (r) => periods.assertOpen(r.date),
    canCancel: (actor, r) => actor.employeeId === r.employeeId && r.status === 'PENDING',
    async afterApprove(r, actor) {
      await applyPunches(r, actor.name);
      await notifier.toEmployees([r.employeeId], resultNotice('Yêu cầu điều chỉnh', true));
    },
    async afterReject(r, _actor, reason) {
      await notifier.toEmployees([r.employeeId], resultNotice('Yêu cầu điều chỉnh', false, reason));
    },
  }, notifier);

  interface AdjustmentInput {
    date: string;
    shiftId: number;
    kind: AdjustmentKind;
    checkIn: string | null;
    checkOut: string | null;
    reason: string;
  }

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

  async function create(actor: Actor, input: AdjustmentInput) {
    const employeeId = employeeIdOf(actor);
    await periods.assertOpen(input.date);
    await assertRules(limits, { ...input, employeeId });
    await assertTimes(input);
    return tx(async () => {
      const row = await repo.insertAdjustment({ ...input, code: await requestCode('DCC'), employeeId, createdBy: actor.name });
      await flow.notifySubmitted(row, await newRequestNotice(core, employeeId, 'Có yêu cầu điều chỉnh chấm công mới'));
      return row;
    });
  }

  // F13.3: HR điều chỉnh trực tiếp, không bị giới hạn hạn và số lần.
  async function createDirect(actor: Actor, employeeId: number, input: AdjustmentInput) {
    await periods.assertOpen(input.date);
    await assertTimes(input);
    return tx(async () => {
      const row = await repo.insertAdjustment({ ...input, code: await requestCode('DCC'), employeeId, createdBy: actor.name, status: 'APPROVED', direct: true, deciderId: actor.employeeId, decidedAt: nowStr() });
      await applyPunches(row, actor.name);
      await audit(actor, 'HR điều chỉnh trực tiếp', 'att.adjustment', row.id, null, input);
      return row;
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

  return { ...flow, create, createDirect, list, history, cancelAfterResignation };
}

export function createOtService({ core, calendar, periods, processing, notifier }: Deps) {
  const minutesOf = (r: { startTime: string; endTime: string }) => toMin(r.endTime) - toMin(r.startTime);

  const flow = createApprovalFlow<OtRequest>({
    type: 'ot',
    fn: 'att.ot',
    title: 'Yêu cầu OT',
    find: repo.findOt,
    setStatus: repo.setOtStatus,
    assertOpen: (r) => periods.assertOpen(r.date),
    canCancel(actor, r) {
      if (actor.employeeId !== r.createdById) return false;
      return r.status === 'PENDING' || `${r.date} ${r.startTime}:00` > nowStr();
    },
    async afterApprove(r) {
      await processing.processDays(r.employeeId, [r.date]);
      await notifier.toEmployees([r.employeeId], resultNotice('Yêu cầu OT', true));
    },
    async afterReject(r, _actor, reason) {
      await notifier.toEmployees([r.employeeId], resultNotice('Yêu cầu OT', false, reason));
    },
    async afterCancel(r) {
      await processing.processDays(r.employeeId, [r.date]);
    },
  }, notifier);

  interface OtInput {
    date: string;
    startTime: string;
    endTime: string;
    reason: string;
  }
  type OtContext = OtInput & { employeeId: number };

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
      return limitViolation('tháng', await repo.otMinutesInRange(c.employeeId, start, end), minutesOf(c), setting('att.ot_limit_month'));
    },
    async (c) => {
      const year = c.date.slice(0, 4);
      return limitViolation('năm', await repo.otMinutesInRange(c.employeeId, `${year}-01-01`, `${year}-12-31`), minutesOf(c), setting('att.ot_limit_year'));
    },
  ];

  // F15.1: Manager tạo cho nhân viên Team thì duyệt luôn; tạo cho mình vẫn chờ người duyệt.
  async function create(actor: Actor, input: OtInput & { employeeIds?: number[] }) {
    const self = employeeIdOf(actor);
    const targets = input.employeeIds?.length ? input.employeeIds : [self];
    await periods.assertOpen(input.date);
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
          status: forTeam ? 'APPROVED' : 'PENDING',
          deciderId: forTeam ? self : null,
          decidedAt: forTeam ? nowStr() : null,
          createdById: self,
        });
        rows.push(row);
        if (forTeam) {
          await processing.processDays(employeeId, [input.date]);
          await notifier.toEmployees([employeeId], { code: NOTICE_RESULT, title: `Quản lý đã tạo OT ngày ${dm(input.date)} cho bạn`, link: '/don-tu' });
        } else {
          await flow.notifySubmitted(row, await newRequestNotice(core, employeeId, 'Có yêu cầu OT mới'));
        }
      }
      return rows;
    });
  }

  const list = async (actor: Actor, from: string, to: string, status?: RequestStatus) =>
    repo.listOt(await scopeWhere(actor, 'att.ot', attOtRequests.employeeId), from, to, status);

  async function cancelAfterResignation(employeeId: number, resignDate: string) {
    for (const r of await repo.otToCancel(employeeId, resignDate)) await flow.cancelForResignation(r);
  }

  return { ...flow, create, list, cancelAfterResignation };
}
