import { t } from '../../../shared/i18n/index.ts';
import type { Actor } from '../../../shared/actor.ts';
import { diffDays, dmy, lastDayOfMonth, minutesBetween, nowStr, toMin, today } from '../../../shared/clock.ts';
import { tx } from '../../../shared/db.ts';
import { fail, forbidden } from '../../../shared/errors.ts';
import type { Notifier } from '../../../shared/notifier.ts';
import { assertRules, type Rule } from '../../../shared/rules.ts';
import { setting } from '../../../shared/settings.ts';
import { answersFromParams, assertInScope, createApprovalFlow, employeeIdOf, pendingPick as pick, prepareSubmission, requestScopeWhere, requestTypeFor, startSubmission, type CoreApi, type RequestStatus } from '../../core/index.ts';
import type { AbsencePort } from '../ports.ts';
import type { CalendarService } from './calendar.service.ts';
import type { PeriodService } from './period.service.ts';
import type { ProcessingService } from './processing.service.ts';
import * as repo from '../models/request.repo.ts';
import * as schedule from '../models/schedule.repo.ts';
import { attOtRequests, type OtRequest } from '../models/schema.ts';
import { otLimitsFor } from './ot-limits.ts';
import { newRequestNotice, resultNotice } from './request-notice.ts';

interface Deps {
  core: CoreApi;
  absence: AbsencePort;
  calendar: CalendarService;
  periods: PeriodService;
  processing: ProcessingService;
  notifier: Notifier;
}

export type OtService = ReturnType<typeof createOtService>;

export function createOtService({ core, absence, calendar, periods, processing, notifier }: Deps) {
  const minutesOf = (r: { startTime: string; endTime: string }) => toMin(r.endTime) - toMin(r.startTime);

  const flow = createApprovalFlow<OtRequest>({
    type: 'ot',
    fn: 'att.ot',
    title: 'Đơn làm thêm giờ',
    find: repo.findOt,
    setStatus: repo.setOtStatus,
    assertOpen: (r) => periods.assertOpen(r.date),
    canCancel(actor, r) {
      if (actor.employeeId !== r.createdById) return false;
      return r.status === 'PENDING' || `${r.date} ${r.startTime}:00` > nowStr();
    },
    pending: async (ids) =>
      (await repo.pendingOtFor(ids)).map((r) => ({ ...pick(r.request), employeeName: r.employeeName, title: t('Làm thêm giờ'), detail: `${dmy(r.request.date)}, ${r.request.startTime}–${r.request.endTime}${r.request.makeupDate ? t(', làm bù cho ngày {makeupDate}', { makeupDate: dmy(r.request.makeupDate) }) : ''}` })),
    pendingInRange: repo.pendingOtInRange,
    async afterApprove(r) {
      await processing.processDays(r.employeeId, [r.date]);
      await notifier.toEmployees([r.employeeId], resultNotice('Đơn làm thêm giờ', true));
    },
    async afterReject(r, _actor, reason) {
      await notifier.toEmployees([r.employeeId], resultNotice('Đơn làm thêm giờ', false, reason));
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
    used + extra > maxHours * 60 ? { code: 'MSG-ATT-04', message: t('Vượt giới hạn giờ làm thêm {scope}: đã có {used} giờ, tối đa {maxHours} giờ', { scope, used: hours(used), maxHours }) } : null;

  // BR-ATT-15.
  const rules: Rule<OtContext>[] = [
    (c) => (toMin(c.endTime) <= toMin(c.startTime) ? { code: 'VALIDATION', message: 'Giờ kết thúc phải sau giờ bắt đầu.' } : null),
    (c) => (minutesOf(c) < setting<number>('att.ot_min') ? { code: 'VALIDATION', message: t('Thời lượng làm thêm tối thiểu {n} phút.', { n: setting('att.ot_min') }) } : null),
    (c) => {
      if (!setting<boolean>('att.ot_pre_approval')) return null;
      const late = minutesBetween(`${c.date} ${c.startTime}:00`, nowStr()) > 0 && diffDays(c.date, today()) > setting<number>('att.ot_late_days');
      return late ? { code: 'VALIDATION', message: t('Đơn làm thêm giờ phải tạo trước giờ bắt đầu hoặc tối đa {n} ngày sau.', { n: setting('att.ot_late_days') }) } : null;
    },
    async (c) => {
      if (await core.isSuspended(c.employeeId, c.date)) return { code: 'MSG-ATT-04', message: t('Ngày {date} đang trong thời gian tạm nghỉ, không đăng ký làm thêm giờ được.', { date: dmy(c.date) }) };
      const sessions = (await absence.absencesOn(c.employeeId, c.date)).filter((a) => !a.work).map((a) => a.session);
      const wholeDay = sessions.includes('ALL') || (sessions.includes('AM') && sessions.includes('PM'));
      return wholeDay ? { code: 'MSG-ATT-04', message: t('Ngày {date} đã nghỉ phép cả ngày, không đăng ký làm thêm giờ được.', { date: dmy(c.date) }) } : null;
    },
    async (c) => {
      // Ngày lễ không phải đi làm nên giờ làm trong ca vẫn là làm thêm giờ ngày lễ.
      if ((await calendar.dayType(c.date)) === 'HOLIDAY') return null;
      const overlaps = (s: { startTime: string; endTime: string }) => c.startTime < s.endTime && s.startTime < c.endTime;
      const shift = (await schedule.effectiveShifts(c.employeeId, c.date)).find(overlaps);
      return shift ? { code: 'MSG-ATT-04', message: t('Thời gian làm thêm trùng ca {code} ({startTime}–{endTime}).', { code: shift.code, startTime: shift.startTime, endTime: shift.endTime }) } : null;
    },
    async (c) => {
      const clash = (await repo.otOfDay(c.employeeId, c.date)).find((r) => c.startTime < r.endTime && r.startTime < c.endTime);
      return clash ? { code: 'MSG-ATT-04', message: t('Thời gian làm thêm trùng đơn {code}.', { code: clash.code }) } : null;
    },
    async (c) => {
      const type = await calendar.dayType(c.date);
      const key = type === 'WORK' || type === 'MAKEUP' ? 'att.ot_limit_workday' : 'att.ot_limit_offday';
      return limitViolation(t('ngày@@giới hạn'), await repo.otMinutesInRange(c.employeeId, c.date, c.date), minutesOf(c), setting(key));
    },
    async (c) => {
      const year = Number(c.date.slice(0, 4));
      const month = Number(c.date.slice(5, 7));
      const start = `${c.date.slice(0, 7)}-01`;
      const end = `${c.date.slice(0, 7)}-${String(lastDayOfMonth(year, month)).padStart(2, '0')}`;
      return limitViolation(t('tháng@@giới hạn'), await repo.otMinutesInRange(c.employeeId, start, end), minutesOf(c), (await limitsOf(c.employeeId)).month);
    },
    async (c) => {
      const year = c.date.slice(0, 4);
      return limitViolation(t('năm@@giới hạn'), await repo.otMinutesInRange(c.employeeId, `${year}-01-01`, `${year}-12-31`), minutesOf(c), (await limitsOf(c.employeeId)).year);
    },
  ];

  // OT làm bù (chốt 22/12/2026): loại đơn bật hoặc tắt riêng, bỏ trống thì theo cấu hình công ty; chỉ bù cho chính người tạo,
  // một ngày có đi muộn, về sớm trong cùng kỳ công với ngày làm thêm.
  async function assertMakeup(input: OtInput, config: Record<string, string>, targets: number[], self: number) {
    const date = input.makeupDate!;
    const enabled = config.makeup ? config.makeup === 'ON' : setting<boolean>('att.ot_makeup');
    if (!enabled) fail('VALIDATION', 'Loại đơn làm thêm giờ này không dùng để làm bù đi muộn, về sớm. Hãy bỏ trống ô Làm bù cho ngày.');
    if (targets.some((id) => id !== self)) fail('VALIDATION', 'Làm bù chỉ dùng khi tạo đơn làm thêm giờ cho chính bạn.');
    if (periods.rangeOf(date).start !== periods.rangeOf(input.date).start) fail('VALIDATION', 'Ngày làm bù phải cùng kỳ công với ngày làm thêm.');
    if (date > today()) fail('VALIDATION', 'Ngày làm bù phải là ngày đã qua.');
    await periods.assertOpen(date);
    if (!(await processing.lateEarlyMinutes(self, date))) fail('VALIDATION', t('Ngày {date} không có phút đi muộn, về sớm để làm bù.', { date: dmy(date) }));
  }

  // F15.1: Manager tạo cho nhân viên Team thì duyệt luôn; tạo cho mình vẫn chờ người duyệt.
  async function create(actor: Actor, form: { requestTypeId: number; answers: Record<string, unknown> }) {
    const self = employeeIdOf(actor);
    const sent = await startSubmission(actor, 'ot', form, NATIVE);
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
        const { date, startTime, endTime, reason, makeupDate = null } = input;
        const insert = (code: string) => repo.insertOt({ code, employeeId, date, startTime, endTime, reason, makeupDate, requestTypeId: sent.requestTypeId, createdById: self });
        if (employeeId === self) {
          const notice = await newRequestNotice(core, employeeId, 'Có đơn làm thêm giờ mới');
          rows.push(await flow.submit(actor, sent, { prefix: 'OT', insert, notice: () => notice }));
        } else {
          const row = await flow.record(sent, 'OT', insert);
          rows.push(await flow.approveOnBehalf(actor, row.id, 'Quản lý tạo cho nhân viên, duyệt luôn'));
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
    const requestTypeId = (await requestTypeFor('ot', null)) ?? fail('VALIDATION', 'Chưa có loại đơn làm thêm giờ.');
    await prepareSubmission(actor, requestTypeId, await answersFromParams(requestTypeId, input), NATIVE);
  }

  // Trợ lý AI và dữ liệu mẫu gửi bằng loại hệ thống, câu trả lời dựng từ giá trị đã biết.
  async function createDefault(actor: Actor, input: OtInput) {
    const requestTypeId = (await requestTypeFor('ot', null)) ?? fail('VALIDATION', 'Chưa có loại đơn làm thêm giờ.');
    return create(actor, { requestTypeId, answers: await answersFromParams(requestTypeId, input) });
  }

  const list = async (actor: Actor, from: string, to?: string, status?: RequestStatus) =>
    repo.listOt(await requestScopeWhere(actor, 'ot', attOtRequests.employeeId, attOtRequests.id), from, to, status);

  async function cancelAfterResignation(employeeId: number, resignDate: string) {
    for (const r of await repo.otToCancel(employeeId, resignDate)) await flow.cancelForResignation(r);
  }

  return { ...flow, check, create, createDefault, list, cancelAfterResignation, limitsOf };
}
