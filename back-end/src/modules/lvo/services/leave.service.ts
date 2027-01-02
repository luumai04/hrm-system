import { t } from '../../../shared/i18n/index.ts';
import type { Actor } from '../../../shared/actor.ts';
import { audit } from '../../../shared/audit.ts';
import { addDays, dm, dmy, eachDay, today } from '../../../shared/clock.ts';
import { tx } from '../../../shared/db.ts';
import { fail, forbidden, notFound } from '../../../shared/errors.ts';
import { deleteFile, filesOf } from '../../../shared/files.ts';
import type { EventBus } from '../../../shared/events.ts';
import type { Notifier } from '../../../shared/notifier.ts';
import { assertRules, type Rule } from '../../../shared/rules.ts';
import { setting } from '../../../shared/settings.ts';
import { sessionOf, type AttApi, type DayType } from '../../att/index.ts';
import { answersOf, createApprovalFlow, defaultWorkflowId, submissionOf, pendingPick, employeeIdOf, has, actsAsHr, isApproverOf, requestScopeWhere, scopeIds, seesEverything, type CoreApi } from '../../core/index.ts';
import type { BalanceService } from './balance.service.ts';
import * as forms from '../models/leave-form.repo.ts';
import * as repo from '../models/leave.repo.ts';
import * as onsite from '../models/onsite.repo.ts';
import { overQuota, periodEnd, periodStart, sessionsClash, usedByPeriod, type DaySession, type QuotaPeriod } from '../models/policy.ts';
import { leaveRequests, type LeaveRequest, type LeaveType } from '../models/schema.ts';

export interface LeaveInput {
  typeId: number;
  fromDate: string;
  toDate: string;
  firstSession: DaySession;
  lastSession: DaySession;
  reason: string;
}

// Khoảng ngày, buổi, lý do và file đính kèm lưu ở cột, bảng riêng của đơn nghỉ; trường HR thêm nằm trong bản chụp theo phiên bản form.
const NATIVE = ['period', 'firstSession', 'lastSession', 'reason', 'files'];

const inputOf = (typeId: number, params: Record<string, unknown>): LeaveInput => {
  const period = params.period as { from: string; to: string };
  return {
    typeId,
    fromDate: period.from,
    toDate: period.to,
    // Bỏ trống buổi (hoặc form không có ô buổi) là nghỉ cả ngày.
    firstSession: (params.firstSession as DaySession | undefined) ?? 'ALL',
    lastSession: (params.lastSession as DaySession | undefined) ?? 'ALL',
    reason: String(params.reason).trim(),
  };
};

// Tham số của đơn nghỉ theo tên tham số effect, để dựng câu trả lời cho trợ lý AI và dữ liệu mẫu.
const paramsOf = (input: LeaveInput) => ({ period: { from: input.fromDate, to: input.toDate }, firstSession: input.firstSession, lastSession: input.lastSession, reason: input.reason });

interface LeaveContext extends LeaveInput {
  employeeId: number;
  type: LeaveType;
  days: { date: string; session: DaySession; value: number }[];
  total: number;
  fileCount: number;
  onBehalf: boolean;
}

interface Deps {
  core: CoreApi;
  att: AttApi;
  balance: BalanceService;
  events: EventBus;
  notifier: Notifier;
}

export type LeaveService = ReturnType<typeof createLeaveService>;

export function createLeaveService({ core, att, balance, events, notifier }: Deps) {
  // BR-LVO-05: chỉ tính ngày Làm việc, Làm bù có ca theo lịch hiệu lực.
  // Bán thời gian: mỗi ngày nghỉ là một ngày có ca của họ, kể cả ca rơi vào ngày nghỉ hằng tuần (chủ dự án chốt 30/12/2026).
  // Ngày tạm nghỉ đã là nghỉ không lương nên không tính vào đơn (chủ dự án chốt 02/01/2027).
  async function computeDays(employeeId: number, input: Pick<LeaveInput, 'fromDate' | 'toDate' | 'firstSession' | 'lastSession'>) {
    const typeOf = await att.dayTypeResolver(input.fromDate, input.toDate);
    const days: LeaveContext['days'] = [];
    const counted: DayType[] = (await core.employee(employeeId))?.workType === 'PART_TIME' ? ['WORK', 'MAKEUP', 'WEEKLY_OFF'] : ['WORK', 'MAKEUP'];
    for (const date of eachDay(input.fromDate, input.toDate)) {
      if (!counted.includes(typeOf(date))) continue;
      if (!(await att.effectiveShifts(employeeId, date)).length) continue;
      if (await core.isSuspended(employeeId, date)) continue;
      const session: DaySession = date === input.fromDate ? input.firstSession : date === input.toDate ? input.lastSession : 'ALL';
      days.push({ date, session, value: session === 'ALL' ? 1 : 0.5 });
    }
    return { days, total: days.reduce((sum, d) => sum + d.value, 0) };
  }

  const violation = (code: string, message: string) => ({ code, message });

  // Quỹ làm từ xa (chốt 25/12/2026): Tại văn phòng theo tháng dương lịch; Hybrid "Theo lịch và đơn" theo tuần. 0 là không giới hạn.
  async function remoteQuotaOf(employeeId: number, type: LeaveType): Promise<{ period: QuotaPeriod; max: number } | null> {
    if (!type.remoteWork) return null;
    const mode = (await core.employee(employeeId))?.workMode;
    const quota = mode === 'OFFICE' ? { period: 'MONTH' as const, max: setting<number>('att.office_max_days_month') }
      : mode === 'HYBRID' && setting<string>('att.hybrid_mode') === 'SCHEDULE' ? { period: 'WEEK' as const, max: setting<number>('att.hybrid_max_days') }
      : null;
    return quota?.max ? quota : null;
  }

  // Ngày làm từ xa đã đăng ký (đơn chờ duyệt, đã duyệt) trong các kỳ chứa khoảng ngày; nửa ngày tính 0,5.
  const remoteDays = async (employeeId: number, period: QuotaPeriod, from: string, to: string) =>
    (await repo.activeDaysInRange(employeeId, periodStart(period, from), periodEnd(period, to))).filter((d) => d.remote).map((d) => ({ date: d.date, value: d.session === 'ALL' ? 1 : 0.5 }));

  // BR-LVO-04, 05, 06: thứ tự theo mục 6.1, dừng ở lỗi đầu tiên.
  const rules: Rule<LeaveContext>[] = [
    (c) => (c.fromDate > c.toDate ? violation('VALIDATION', t('Từ ngày phải trước hoặc bằng Đến ngày.')) : null),
    async (c) => {
      if (c.days.length) return null;
      const last = await att.lastScheduledDay(c.employeeId);
      return violation('MSG-LVO-04', last && c.fromDate > last ? t('Lịch làm việc mới có đến {date}, chưa tạo được đơn nghỉ sau ngày này.', { date: dmy(last) }) : t('Khoảng ngày đã chọn không có ngày làm việc nào.'));
    },
    (c) => (c.type.status !== 'ACTIVE' ? violation('VALIDATION', t('Loại nghỉ không còn hoạt động.')) : null),
    (c) => (!c.type.allowHalfDay && c.days.some((d) => d.value < 1) ? violation('VALIDATION', t('Loại nghỉ {name} không cho nghỉ nửa ngày.', { name: c.type.name })) : null),
    // Buổi nghỉ phủ trọn ca theo giờ vào (LVO mục 1.4), nên ca cả ngày không chia được và phải có ca đúng buổi đã chọn.
    async (c) => {
      for (const d of c.days.filter((day) => day.session !== 'ALL')) {
        const shifts = await att.effectiveShifts(c.employeeId, d.date);
        if (shifts.some((s) => s.workValue > 0.5)) return violation('VALIDATION', t('Ngày {date} là ca cả ngày nên không nghỉ nửa ngày được. Hãy nghỉ cả ngày hoặc báo HR chia thành ca sáng, ca chiều.', { date: dm(d.date) }));
        if (!shifts.some((s) => sessionOf(s) === d.session)) return violation('VALIDATION', t('Ngày {date} không có ca {x}.', { date: dm(d.date), x: d.session === 'AM' ? t('buổi sáng') : t('buổi chiều') }));
      }
      return null;
    },
    (c) => {
      // HR tạo hộ thường để hợp thức hóa ngày đã nghỉ, nên như HR điều chỉnh trực tiếp (BR-ATT-14) không xét thời hạn.
      if (c.onBehalf) return null;
      const noticed = addDays(today(), c.type.noticeDays);
      if (c.fromDate >= noticed) return null;
      if (c.type.backdateDays && c.fromDate >= addDays(today(), -c.type.backdateDays)) return null;
      if (c.type.backdateDays) return violation('MSG-LVO-02', t('Chỉ được đăng ký ngày đã qua trong {backdateDays} ngày.', { backdateDays: c.type.backdateDays }));
      return violation('MSG-LVO-02', t('Loại nghỉ {name} phải đăng ký trước tối thiểu {noticeDays} ngày', { name: c.type.name, noticeDays: c.type.noticeDays }));
    },
    (c) => (c.type.maxDays && c.total > c.type.maxDays ? violation('VALIDATION', t('Loại nghỉ {name} tối đa {maxDays} ngày mỗi đơn.', { name: c.type.name, maxDays: c.type.maxDays })) : null),
    (c) => (c.type.requireAttachment && !c.fileCount ? violation('VALIDATION', t('Loại nghỉ {name} bắt buộc đính kèm minh chứng.', { name: c.type.name })) : null),
    async (c) => {
      const employee = (await core.employee(c.employeeId))!;
      if (c.fromDate < employee.joinDate || (employee.resignDate && c.toDate > employee.resignDate)) return violation('VALIDATION', t('Ngày nghỉ nằm ngoài thời gian làm việc.'));
      return null;
    },
    async (c) => {
      if (!c.type.remoteWork) return null;
      if (await att.alwaysOnline(c.employeeId)) return violation('VALIDATION', t('Nhân viên đang làm việc từ xa nên chấm công Online, không cần đơn này.'));
      for (const d of c.days) {
        if (await att.isOnlineDay(c.employeeId, d.date)) return violation('VALIDATION', t('Ngày {date} đã được đặt hình thức chấm Online, chấm công Online không cần đơn này.', { date: dm(d.date) }));
      }
      return null;
    },
    async (c) => {
      for (const d of c.days) if (await att.isDateClosed(d.date)) return violation('MSG-ATT-01', t('Kỳ công chứa ngày {date} đã chốt, không thể thay đổi.', { date: dm(d.date) }));
      return null;
    },
    async (c) => {
      const existing = await repo.activeDaysInRange(c.employeeId, c.fromDate, c.toDate);
      for (const d of c.days) {
        const clash = existing.find((e) => e.date === d.date && sessionsClash(e.session, d.session));
        if (clash) return violation('MSG-LVO-03', t('Ngày {date} đã có đơn nghỉ {code} đang chờ duyệt hoặc đã duyệt.', { date: dm(d.date), code: clash.code }));
      }
      const trip = await onsite.activeForMember(c.employeeId, c.fromDate, c.toDate);
      return trip ? violation('MSG-LVO-03', t('Ngày {fromDate} đã có lịch công tác {code} đang chờ duyệt hoặc đã duyệt.', { fromDate: dm(c.fromDate > trip.fromDate ? c.fromDate : trip.fromDate), code: trip.code })) : null;
    },
    // Quỹ làm từ xa (chốt 25/12/2026); HR tạo hộ không áp. Đặt sau kiểm tra trùng để đơn trùng ngày báo đúng MSG-LVO-03.
    async (c) => {
      const quota = c.onBehalf ? null : await remoteQuotaOf(c.employeeId, c.type);
      if (!quota) return null;
      const over = overQuota(await remoteDays(c.employeeId, quota.period, c.fromDate, c.toDate), c.days, quota.max, quota.period);
      if (!over) return null;
      const used = String(over.used).replace('.', ',');
      return violation('VALIDATION', quota.period === 'WEEK'
        ? t('Mỗi tuần được làm từ xa tối đa {max} ngày, tuần từ {start} đã đăng ký {used} ngày.', { max: quota.max, start: dm(over.start), used })
        : t('Tháng {start}/{start2} được làm từ xa tối đa {max} ngày, đã đăng ký {used} ngày.', { start: over.start.slice(5, 7), start2: over.start.slice(0, 4), max: quota.max, used }));
    },
    async (c) => {
      if (!c.type.deductAnnual) return null;
      const employee = (await core.employee(c.employeeId))!;
      if (employee.employeeType === 'PROBATION' && !setting<boolean>('lvo.probation_use')) return violation('MSG-LVO-08', t('Bạn chưa được dùng phép năm trong thời gian thử việc.'));
      if (setting<boolean>('lvo.allow_overdraw')) return null;
      const parts = await balance.quote(c.employeeId, c.days);
      const short = parts.find((p) => p.days > p.available);
      if (!short) return null;
      return violation('MSG-LVO-01', parts.length > 1
        ? t('Số dư phép năm {year} không đủ (còn lại {free} ngày, đơn cần {total} ngày của năm này).', { year: short.year, free: short.available, total: short.days })
        : t('Số dư phép năm không đủ (còn lại {free} ngày, đơn cần {total} ngày).', { free: short.available, total: short.days }));
    },
  ];

  async function buildContext(employeeId: number, input: LeaveInput, fileCount: number, onBehalf: boolean): Promise<LeaveContext> {
    const type = (await repo.findType(input.typeId)) ?? notFound('Loại nghỉ');
    return { ...input, employeeId, type, fileCount, onBehalf, ...(await computeDays(employeeId, input)) };
  }

  // Người nghỉ của đơn: chính mình, hoặc nhân viên HR tạo hộ (Tài liệu nghiệp vụ, tạo đơn US-02).
  async function subjectOf(actor: Actor, employeeId?: number | null) {
    if (!employeeId || employeeId === actor.employeeId) return employeeIdOf(actor);
    if (!has(actor, 'lvo.leave', 'update')) forbidden('Chỉ HR được tạo đơn hộ nhân viên.');
    (await core.employee(employeeId)) ?? notFound('Nhân viên');
    return employeeId;
  }

  // F04.1: tính thử số ngày, số dư sau khi nghỉ và người sẽ duyệt để hiển thị trên form.
  async function preview(actor: Actor, input: LeaveInput, forEmployeeId?: number | null) {
    const employeeId = await subjectOf(actor, forEmployeeId);
    const context = await buildContext(employeeId, input, 0, employeeId !== actor.employeeId);
    const parts = context.type.deductAnnual ? await balance.quote(employeeId, context.days) : [];
    const free = parts[0]?.available ?? (await balance.available(await balance.ensureBalance(employeeId, Number(input.fromDate.slice(0, 4)))));
    const last = await att.lastScheduledDay(employeeId);
    const workflowId = context.type.workflowId ?? (await defaultWorkflowId('leave'));
    const quota = await remoteQuotaOf(employeeId, context.type);
    const remoteQuota = quota ? { ...quota, periods: usedByPeriod(await remoteDays(employeeId, quota.period, input.fromDate, input.toDate), context.days, quota.period) } : null;
    return { days: context.days, total: context.total, available: free, afterLeave: parts[0]?.afterLeave ?? free, byYear: parts.length > 1 ? parts : [], scheduledUntil: last && last < input.toDate ? last : null, remoteQuota, approvers: await core.approverNames(workflowId, employeeId, undefined, { days: context.total }) };
  }

  // AGT-02: kiểm tra đủ BR trước khi trợ lý hiện thẻ xác nhận. Trợ lý không đính kèm được file,
  // nên loại nghỉ bắt buộc minh chứng bị chặn ngay ở đây (LVO mục 9.1).
  async function check(actor: Actor, input: LeaveInput) {
    const context = await buildContext(employeeIdOf(actor), input, 0, false);
    await assertRules(rules, context);
    const row = await formOf(input.typeId);
    await submissionOf(actor, row, answersOf(row.binding, paramsOf(input)), NATIVE, null);
    return preview(actor, input);
  }

  const formOf = async (typeId: number) => (await forms.current(typeId)) ?? fail('VALIDATION', 'Loại nghỉ này chưa có biểu mẫu. Hãy báo HR thiết lập biểu mẫu cho loại nghỉ.');

  const dates = async (r: LeaveRequest) => (await repo.requestDays(r.id)).map((d) => d.date);

  const flow = createApprovalFlow<LeaveRequest>({
    type: 'leave',
    fn: 'lvo.leave',
    title: 'Đơn nghỉ',
    find: repo.findRequest,
    // LVO-04: quy trình duyệt theo loại nghỉ.
    workflowOf: async (r, once) => (await once(`leave-type:${r.typeId}`, async () => repo.findType(r.typeId)))?.workflowId ?? defaultWorkflowId('leave'),
    values: (r) => ({ days: r.days }),
    // Trường riêng của đơn nghỉ kín như lý do nghỉ.
    canSeeFields: (actor: Actor, r: LeaveRequest): Promise<boolean> => canSeeReason(actor, r),
    setStatus: repo.setRequestStatus,
    assertOpen: async (r) => att.assertOpen(await dates(r)),
    hrCancelsApproved: true,
    hrCancelsPending: (r) => repo.createdOnBehalf(r.id),
    // BR-LVO-08.
    async canCancel(actor, r) {
      // Đơn của chính mình đã duyệt và đã đến ngày nghỉ thì HR, Admin cũng không tự hủy (chủ dự án chốt 02/01/2027).
      if (actor.employeeId === r.employeeId) return r.status === 'PENDING' || r.fromDate > today();
      // Đơn còn chờ duyệt thì HR chỉ hủy đơn tạo hộ nhầm; đơn nhân viên tự gửi do người duyệt xử lý (chủ dự án chốt 02/01/2027).
      return actsAsHr(actor) && (r.status !== 'PENDING' || (await repo.createdOnBehalf(r.id)));
    },
    pending: async (ids) =>
      (await repo.pendingFor(ids)).map((r) => ({ ...pendingPick(r.request), employeeName: r.employeeName, title: r.typeName, detail: t('{fromDate} đến {toDate}, {days} ngày', { fromDate: dmy(r.request.fromDate), toDate: dmy(r.request.toDate), days: r.request.days }) })),
    // ATT mục 6.6 và nhánh 3b của LVO mục 6.1: chốt kỳ thì đơn còn chờ hết hạn.
    pendingInRange: repo.pendingInRange,
    async afterApprove(r, actor) {
      const type = (await repo.findType(r.typeId))!;
      if (type.deductAnnual) await balance.consume(r.employeeId, await repo.requestDays(r.id), r.code);
      await repo.addHistory(r.id, actor.name, 'Duyệt');
      await events.emit('leave.changed', { employeeId: r.employeeId, dates: await dates(r) });
      await notifier.toEmployees([r.employeeId], () => ({ code: 'NTF-LVO-02', title: t('Đơn nghỉ {code} đã được duyệt', { code: r.code }), link: '/don-tu', email: true }));
    },
    async afterReject(r, actor, reason) {
      await repo.addHistory(r.id, actor.name, 'Từ chối', reason);
      await notifier.toEmployees([r.employeeId], () => ({ code: 'NTF-LVO-02', title: t('Đơn nghỉ {code} bị từ chối', { code: r.code }), body: reason, link: '/don-tu', email: true }));
    },
    async afterCancel(r, actor, reason) {
      const type = (await repo.findType(r.typeId))!;
      if (r.status === 'APPROVED' && type.deductAnnual) await balance.refund(r.employeeId, await repo.requestDays(r.id), r.code);
      await repo.addHistory(r.id, actor.name, 'Hủy', reason);
      if (r.status === 'APPROVED') await events.emit('leave.changed', { employeeId: r.employeeId, dates: await dates(r) });
      // Đơn chờ duyệt chỉ báo khi HR hủy đơn tạo hộ: nhân viên và quản lý đã nhận thông báo lúc tạo.
      else if (actor.employeeId === r.employeeId || !actsAsHr(actor)) return;
      const notice = () => ({ code: 'NTF-LVO-03', title: t('Đơn nghỉ {code} đã bị hủy', { code: r.code }), body: reason, link: '/don-tu' });
      const employee = await core.employee(r.employeeId);
      await notifier.toEmployees([r.deciderId, actor.employeeId === r.employeeId ? null : r.employeeId, employee?.managerId], notice);
    },
    async afterExpire(r) {
      await repo.addHistory(r.id, 'Hệ thống', 'Hết hạn', 'Kỳ công đã chốt');
      await notifier.toEmployees([r.employeeId], () => ({ code: 'NTF-LVO-02', title: t('Đơn nghỉ {code} đã hết hạn', { code: r.code }), link: '/don-tu', email: true }));
    },
  }, notifier);

  // HR tạo hộ: options.employeeId; file đính kèm là trường File của form, tải lên trước như mọi đơn.
  async function create(actor: Actor, form: { typeId: number; answers: Record<string, unknown> }, options: { employeeId?: number | null; autoApprove?: boolean } = {}) {
    const employeeId = await subjectOf(actor, options.employeeId);
    const onBehalf = employeeId !== actor.employeeId;
    const version = await formOf(form.typeId);
    const sent = await submissionOf(actor, version, form.answers, NATIVE, null);
    const input = inputOf(form.typeId, sent.params);
    const files = (sent.params.files as unknown[] | undefined) ?? [];
    const context = await buildContext(employeeId, input, files.length, onBehalf);
    await assertRules(rules, context);
    return tx(async () => {
      const row = await flow.record(sent, 'NP', (code) =>
        repo.insertRequest({ ...input, code, employeeId, days: context.total, requirePunch: context.type.countsAsWork && context.type.requirePunch, formVersionId: version.id }, context.days),
      );
      await repo.addHistory(row.id, actor.name, onBehalf ? 'Tạo hộ' : 'Gửi đơn');
      await audit(actor, onBehalf ? 'Tạo hộ đơn nghỉ' : 'Tạo đơn nghỉ', 'lvo.leave', row.id, null, { ...input, employeeId });
      const employee = await core.employee(employeeId);
      if (onBehalf && options.autoApprove) {
        const approved = await flow.approveOnBehalf(actor, row.id, 'HR duyệt thay khi tạo hộ');
        await notifier.toEmployees([employee?.managerId], () => ({ code: 'NTF-LVO-02', title: t('HR đã tạo và duyệt đơn nghỉ {code} của {fullName}', { code: row.code, fullName: employee?.fullName }), link: '/don-tu' }));
        return approved;
      }
      await flow.notifySubmitted(row, () => ({ code: 'NTF-LVO-01', title: t('Có đơn nghỉ mới chờ duyệt'), body: t('{fullName} xin nghỉ {total} ngày.', { fullName: employee?.fullName, total: context.total }), link: '/don-tu', email: true }));
      if (onBehalf) await notifier.toEmployees([employeeId], () => ({ code: 'NTF-LVO-02', title: t('HR đã tạo hộ đơn nghỉ {code} cho bạn', { code: row.code }), link: '/don-tu' }));
      return row;
    });
  }

  // Trợ lý AI và dữ liệu mẫu gửi bằng tham số đã biết, câu trả lời dựng theo form hiện hành của loại nghỉ.
  async function createDefault(actor: Actor, input: LeaveInput, options: { employeeId?: number | null; autoApprove?: boolean } = {}) {
    const row = await formOf(input.typeId);
    return create(actor, { typeId: input.typeId, answers: answersOf(row.binding, paramsOf(input)) }, options);
  }

  // File đính kèm: đơn gửi theo form nằm trong trường File gắn Đính kèm; đơn cũ là file gửi kèm đơn.
  async function attachments(id: number) {
    const attached = (await core.requestValues('leave', id)).find((f) => f.param === 'files')?.files ?? [];
    return [...(await filesOf('leave', id)), ...attached];
  }

  // Lý do chỉ người tạo, người duyệt, HR, Ban giám đốc xem được (LVO mục 2.3, quyết định của chủ dự án).
  async function canSeeReason(actor: Actor, r: LeaveRequest): Promise<boolean> {
    return seesEverything(actor) || actor.employeeId === r.employeeId || (await isApproverOf(actor, 'lvo.leave', r.employeeId)) || (await flow.isApproverIn(actor, r));
  }

  // File minh chứng kín như lý do nghỉ.
  async function canReadFile(actor: Actor, id: number) {
    const request = await repo.findRequest(id);
    return Boolean(request) && (await canSeeReason(actor, request!));
  }

  async function detail(actor: Actor, id: number) {
    const row = (await repo.findRequestView(id)) ?? notFound('Đơn nghỉ');
    if (!(await flow.canView(actor, row.request))) forbidden();
    const showReason = await canSeeReason(actor, row.request);
    return {
      ...row,
      request: { ...row.request, reason: showReason ? row.request.reason : null },
      days: await repo.requestDays(id),
      history: await repo.historyOf(id),
      files: showReason ? await attachments(id) : [],
      canDecide: await flow.isCurrentApprover(actor, row.request),
    };
  }

  async function list(actor: Actor, filter: repo.RequestFilter) {
    const rows = await repo.listRequests(await requestScopeWhere(actor, 'leave', leaveRequests.employeeId, leaveRequests.id), filter);
    return Promise.all(rows.map(async (r) => ({ ...r, request: { ...r.request, reason: (await canSeeReason(actor, r.request)) ? r.request.reason : null } })));
  }

  // F06.2: Employee chỉ thấy tên và ngày của phòng ban mình.
  async function calendar(actor: Actor, from: string, to: string) {
    const scope = await scopeIds(actor, 'lvo.leave');
    if (scope === null) return repo.calendarRows(from, to, null);
    const department = actor.departmentId ? await core.activeIdsInDepartments([actor.departmentId]) : [];
    return repo.calendarRows(from, to, [...new Set([...scope, ...department])]);
  }

  // BR-LVO-09: lịch hoặc ngày lễ đổi, hay lịch sinh thêm (đơn nghỉ dài), có hoặc hủy tạm nghỉ thì tính lại số ngày; đơn đã duyệt hoàn, trừ phần chênh lệch
  // và tính lại công. Ngày thuộc kỳ công đã chốt giữ nguyên, ngày sau khi nghỉ việc không tính.
  async function recalcDays(touched: string[], employeeId?: number) {
    if (!touched.length) return;
    for (const { request: r } of await repo.activeTouching(touched, employeeId)) {
      const before = await repo.requestDays(r.id);
      const resignDate = (await core.employee(r.employeeId))?.resignDate;
      const next = (await computeDays(r.employeeId, r)).days.filter((d) => !resignDate || d.date <= resignDate);
      const added: LeaveContext['days'] = [];
      for (const d of next) if (!before.some((b) => b.date === d.date) && !(await att.isDateClosed(d.date))) added.push(d);
      const removed: typeof before = [];
      for (const b of before) if (!next.some((d) => d.date === b.date) && !(await att.isDateClosed(b.date))) removed.push(b);
      if (!added.length && !removed.length) continue;
      const days = [...before.filter((b) => !removed.includes(b)), ...added].map(({ date, session, value }) => ({ date, session, value }));
      const total = days.reduce((sum, d) => sum + d.value, 0);
      await repo.replaceRequestDays(r.id, days, total);
      if (total !== r.days) await repo.addHistory(r.id, 'Hệ thống', 'Tính lại số ngày', `${r.days} ngày thành ${total} ngày`);
      if (r.status !== 'APPROVED') continue;
      if ((await repo.findType(r.typeId))!.deductAnnual) {
        if (removed.length) await balance.refund(r.employeeId, removed, r.code);
        if (added.length) await balance.consume(r.employeeId, added, r.code);
      }
      await events.emit('leave.changed', { employeeId: r.employeeId, dates: [...removed, ...added].map((d) => d.date) });
    }
  }

  async function cancelAfterResignation(employeeId: number, resignDate: string) {
    for (const r of await repo.toCancelAfterResignation(employeeId, resignDate)) await flow.cancelForResignation(r);
  }

  // Hồ sơ được ẩn danh: bỏ lý do nghỉ và minh chứng (có thể là giấy tờ y tế), giữ ngày nghỉ để số liệu không đổi.
  async function anonymize(employeeId: number) {
    const ids = await repo.eraseReasons(employeeId, 'Đã ẩn danh');
    const files = await core.eraseRequestValues('leave', ids);
    for (const id of ids) files.push(...(await filesOf('leave', id)).map((f) => f.id));
    for (const id of files) await deleteFile(id);
  }

  return {
    ...flow,
    anonymize,
    preview,
    check,
    create,
    createDefault,
    detail,
    canReadFile,
    list,
    calendar,
    recalcDays,
    cancelAfterResignation,
    types: repo.listTypes,
  };
}

