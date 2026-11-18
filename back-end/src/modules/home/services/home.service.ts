import type { Actor } from '../../../shared/actor.ts';
import { addDays, dm, dmy, my, round2, today, weekday } from '../../../shared/clock.ts';
import { forbidden } from '../../../shared/errors.ts';
import { firstTime } from '../../../shared/once.ts';
import { setting } from '../../../shared/settings.ts';
import type { Notifier } from '../../../shared/notifier.ts';
import { has, hasRole, scopeIds, type ApprovalType, type CoreApi } from '../../core/index.ts';
import type { AttApi } from '../../att/index.ts';
import type { LvoApi } from '../../lvo/index.ts';
import type { RecApi } from '../../rec/index.ts';
import { overloadAlerts } from '../models/policy.ts';

interface Deps {
  core: CoreApi;
  att: AttApi;
  lvo: LvoApi;
  rec: RecApi;
  notifier: Notifier;
}

export interface InboxItem {
  type: 'leave' | 'onsite' | 'ot' | 'adjustment' | 'shift-change' | 'recruit' | 'profile';
  id: number;
  code: string;
  employeeName: string;
  title: string;
  detail: string;
  reason: string | null;
  createdAt: string;
  employeeId?: number;
  // Duyệt nhiều cấp: cấp hiện tại / tổng số cấp, và đơn có đang chờ người gửi bổ sung không.
  level?: number;
  levels?: number;
  needsInfo?: boolean;
  // Mở trang chi tiết khi cần xem thêm trước khi duyệt, vd. đề nghị cập nhật hồ sơ kèm file minh chứng.
  link?: string;
  // LVO-05: duyệt xong thì có ca dưới ngưỡng nhân sự tối thiểu. Chỉ cảnh báo, không chặn duyệt.
  warning?: string | null;
}

type SheetRow = Awaited<ReturnType<AttApi['timesheetRows']>>[number];
type Staff = Awaited<ReturnType<CoreApi['staffing']>>[number];

// Cộng dồn bảng công; dùng chung cho toàn công ty, từng phòng ban và kỳ trước.
function sheetTotals(rows: SheetRow[]) {
  const sum = (pick: (r: SheetRow) => number) => round2(rows.reduce((total, r) => total + pick(r), 0));
  return {
    standard: sum((r) => r.standard),
    actual: sum((r) => r.actual),
    late: sum((r) => r.lateCount),
    early: sum((r) => r.earlyCount),
    missing: sum((r) => r.missing),
    absent: sum((r) => r.absent),
    paidLeave: sum((r) => r.paidLeave),
    unpaidLeave: sum((r) => r.unpaidLeave),
    ot: sum((r) => r.ot.WORKDAY + r.ot.WEEKEND + r.ot.HOLIDAY),
  };
}

// Quân số tính tại cuối kỳ, kỳ đang chạy thì tính tới hôm nay.
function headcount(staff: Staff[], from: string, to: string) {
  const at = to < today() ? to : today();
  const onRoll = staff.filter((s) => s.joinDate <= at && (!s.resignDate || s.resignDate >= at));
  const official = onRoll.filter((s) => s.employeeType === 'OFFICIAL' && (!s.officialDate || s.officialDate <= at)).length;
  return {
    active: onRoll.length,
    official,
    probation: onRoll.length - official,
    joined: staff.filter((s) => s.joinDate >= from && s.joinDate <= to).length,
    left: staff.filter((s) => s.resignDate && s.resignDate >= from && s.resignDate <= to).length,
  };
}

export function createHomeService({ core, att, lvo, rec, notifier }: Deps) {
  // Ứng viên người duyệt: mọi nhân viên đang làm việc trừ chính mình; lọc lại theo quy trình duyệt ở inbox().
  async function othersIds(actor: Actor) {
    return (await core.activeEmployees()).filter((e) => e.id !== actor.employeeId).map((e) => e.id);
  }

  const collect = async (ids: number[]): Promise<InboxItem[]> => {
    const [leave, onsite, ot, adjustments, changes] = await Promise.all([
      lvo.pendingFor.leave(ids),
      lvo.pendingFor.onsite(ids),
      att.pendingFor.ot(ids),
      att.pendingFor.adjustments(ids),
      att.pendingFor.shiftChanges(ids),
    ]);
    return [
      ...leave.map((r) => ({
        type: 'leave' as const,
        id: r.request.id,
        employeeId: r.request.employeeId,
        code: r.request.code,
        employeeName: r.employeeName,
        title: r.typeName,
        detail: `${dmy(r.request.fromDate)} đến ${dmy(r.request.toDate)}, ${r.request.days} ngày`,
        reason: r.request.reason,
        createdAt: r.request.createdAt,
      })),
      ...onsite.map((r) => ({
        type: 'onsite' as const,
        id: r.onsite.id,
        employeeId: r.onsite.employeeId,
        code: r.onsite.code,
        employeeName: r.employeeName,
        title: `Onsite: ${r.onsite.title}`,
        detail: `${dmy(r.onsite.fromDate)} đến ${dmy(r.onsite.toDate)}, ${r.locationName}`,
        reason: r.onsite.purpose,
        createdAt: r.onsite.createdAt,
      })),
      ...ot.map((r) => ({
        type: 'ot' as const,
        id: r.request.id,
        employeeId: r.request.employeeId,
        code: r.request.code,
        employeeName: r.employeeName,
        title: 'Làm thêm giờ',
        detail: `${dmy(r.request.date)}, ${r.request.startTime}–${r.request.endTime}`,
        reason: r.request.reason,
        createdAt: r.request.createdAt,
      })),
      ...adjustments.map((r) => ({
        type: 'adjustment' as const,
        id: r.request.id,
        employeeId: r.request.employeeId,
        code: r.request.code,
        employeeName: r.employeeName,
        title: `Điều chỉnh chấm công ca ${r.shiftCode}`,
        detail: `${dmy(r.request.date)}, vào ${r.request.checkIn ?? '–'}, ra ${r.request.checkOut ?? '–'}`,
        reason: r.request.reason,
        createdAt: r.request.createdAt,
      })),
      ...changes.map((r) => ({
        type: 'shift-change' as const,
        id: r.request.id,
        employeeId: r.request.employeeId,
        code: r.request.code,
        employeeName: r.employeeName,
        title: 'Đổi ca',
        detail: r.dates.map(dm).join(', '),
        reason: r.request.reason,
        createdAt: r.request.createdAt,
      })),
    ].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  };

  // Hộp thư duyệt: đơn đang chờ mà người dùng là người duyệt ở cấp hiện tại (core/approval.ts).
  async function inbox(actor: Actor): Promise<InboxItem[]> {
    const items: InboxItem[] = [];
    for (const item of await collect(await othersIds(actor))) {
      const request = { id: item.id, employeeId: item.employeeId!, status: 'PENDING' as const };
      if (!(await core.isCurrentApprover(actor, item.type as ApprovalType, request))) continue;
      const warning = item.type === 'leave' || item.type === 'onsite' || item.type === 'shift-change' ? await lvo.staffingWarning(item.type, item.id) : null;
      items.push({ ...item, ...(await core.approvalSummary(item.type as ApprovalType, request)), warning });
    }
    // CORE-05: HR duyệt đề nghị cập nhật hồ sơ, không ai duyệt của chính mình.
    const profiles = has(actor, 'core.profile_request', 'approve') ? (await core.pendingProfileRequests()).filter((r) => r.employeeId !== actor.employeeId) : [];
    items.push(
      ...profiles.map((r) => ({
        type: 'profile' as const,
        id: r.id,
        employeeId: r.employeeId,
        code: r.employeeCode,
        employeeName: r.employeeName,
        title: 'Cập nhật hồ sơ',
        detail: `Thay đổi: ${r.fields}`,
        reason: r.note,
        createdAt: r.createdAt,
        link: `/nhan-vien/${r.employeeId}`,
      })),
    );
    if (!has(actor, 'rec.request', 'approve')) return items;
    const recruit = await rec.pendingRequests();
    return [
      ...items,
      ...recruit.map((r) => ({
        type: 'recruit' as const,
        id: r.id,
        code: r.code,
        employeeName: r.departmentName,
        title: `Nhu cầu tuyển ${r.quantity} ${r.positionName}`,
        detail: `Hạn cần người ${dmy(r.neededBy)}`,
        reason: r.summary,
        createdAt: r.createdAt,
      })),
    ];
  }

  // Trang đầu theo vai trò: mỗi khối chỉ có mặt khi người dùng có quyền tương ứng.
  async function summary(actor: Actor) {
    const year = Number(today().slice(0, 4));
    const canReview = has(actor, 'att.result') && actor.perms['att.result'].scope !== 'SELF';
    const isHr = hasRole(actor, 'HR');
    return {
      today: today(),
      me: actor.employeeId ? await att.myToday(actor) : null,
      balance: actor.employeeId ? await lvo.balance(actor, actor.employeeId, year) : null,
      attendance: canReview ? await att.todaySummary(actor) : null,
      inboxCount: (await inbox(actor)).length,
      interviews: has(actor, 'rec.interview') ? (await rec.listInterviews(actor, today(), addDays(today(), 7))).slice(0, 5) : [],
      jobs: isHr ? (await rec.listJobs(actor)).filter((j) => j.status === 'OPEN').slice(0, 5) : [],
    };
  }

  // Trang số liệu của Ban giám đốc: tổng công ty, so với kỳ trước, chia theo phòng ban.
  async function board(actor: Actor, from: string, to: string) {
    const previous = att.previousPeriod(from);
    const staff = await core.staffing();
    const rows = await att.timesheetRows(actor, { from, to });
    const before = await att.timesheetRows(actor, { from: previous.start, to: previous.end });
    const contracts = await core.contracts(actor);
    const openJobs = (await rec.listJobs(actor)).filter((j) => j.status === 'OPEN');
    const pending = (await collect((await core.activeEmployees()).map((e) => e.id))).length + (await rec.pendingRequests()).length;
    const staffOf = Map.groupBy(staff, (s) => s.departmentName);
    const rowsOf = Map.groupBy(rows, (r) => r.departmentName);
    const countOf = (status: string) => contracts.filter((c) => c.status === status).length;
    return {
      from,
      to,
      previous: { from: previous.start, to: previous.end },
      people: { ...headcount(staff, from, to), before: headcount(staff, previous.start, previous.end) },
      work: { ...sheetTotals(rows), before: sheetTotals(before) },
      pending,
      contracts: { expiring: countOf('EXPIRING'), expired: countOf('EXPIRED') },
      hiring: { openJobs: openJobs.length, target: openJobs.reduce((sum, j) => sum + j.quantity, 0), hired: openJobs.reduce((sum, j) => sum + (j.stageCounts.HIRED ?? 0), 0) },
      departments: [...staffOf.keys()]
        .sort((a, b) => a.localeCompare(b, 'vi'))
        .map((name) => ({ name, ...headcount(staffOf.get(name)!, from, to), ...sheetTotals(rowsOf.get(name) ?? []) }))
        .filter((d) => d.active || d.joined || d.left),
    };
  }

  // NTF-ATT-06, NTF-LVO-08: yêu cầu chờ quá 2 ngày làm việc thì nhắc người duyệt.
  async function remindOverdue() {
    const workdaysAgo = (count: number) => {
      let date = today();
      for (let left = count; left > 0; date = addDays(date, -1)) if (weekday(addDays(date, -1)) <= 5) left -= 1;
      return date;
    };
    const cutoff = `${workdaysAgo(2)} 00:00:00`;
    // Gom đơn quá hạn theo người duyệt cấp hiện tại; cấp của nhóm HR, Ban giám đốc thì nhắc cả nhóm.
    const overdue = (await collect((await core.activeEmployees()).map((e) => e.id))).filter((item) => item.createdAt < cutoff);
    const byApprover = new Map<number | string, number>();
    for (const item of overdue) {
      const approver = await core.currentApprover(item.type as ApprovalType, { id: item.id, employeeId: item.employeeId!, status: 'PENDING' });
      const key = approver.employeeId ?? approver.kind;
      byApprover.set(key, (byApprover.get(key) ?? 0) + 1);
    }
    for (const [key, count] of byApprover) {
      const notice = { code: 'NTF-ATT-06', title: `${count} yêu cầu chờ duyệt quá 2 ngày làm việc`, link: '/don-tu', email: true };
      if (typeof key === 'number') await notifier.toEmployees([key], notice);
      else await notifier.toRole(key, notice);
    }
  }

  // --- Trang Tổng quan theo vai trò -------------------------------------------------

  // HOME-02: việc của chính người dùng đang treo; đơn của người khác chờ duyệt nằm ở inbox().
  async function todos(actor: Actor) {
    const items: { kind: string; title: string; detail: string; link: string }[] = [];
    const id = actor.employeeId;
    if (!id) return items;
    if (has(actor, 'att.adjustment', 'create')) {
      const missing = await att.missingShifts(id);
      if (missing.length) {
        const shown = missing.slice(0, 4).map((m) => `${dm(m.date)} ca ${m.shiftCode}`).join(', ');
        items.push({ kind: 'missing', title: `${missing.length} ca thiếu chấm công chưa điều chỉnh`, detail: missing.length > 4 ? `${shown} và ${missing.length - 4} ca khác` : shown, link: '/cham-cong/cua-toi' });
      }
    }
    if (has(actor, 'att.timesheet')) {
      for (const c of (await att.myConfirmations(actor)).filter((c) => c.windowOpen && c.status === 'WAITING')) {
        items.push({ kind: 'confirm', title: `Xác nhận bảng công kỳ ${my(c.period.startDate)}`, detail: `Hạn ${dmy(c.deadline!)}; quá hạn coi như đồng ý`, link: '/cham-cong/cua-toi' });
      }
    }
    for (const item of await collect([id])) {
      const progress = await core.approvalSummary(item.type as ApprovalType, { id: item.id, employeeId: id, status: 'PENDING' });
      if (progress.needsInfo) items.push({ kind: 'supplement', title: `${item.title} cần bổ sung thông tin`, detail: item.detail, link: '/don-tu?xem=cua-toi' });
    }
    if (has(actor, 'rec.evaluation', 'create')) {
      const cards = await rec.pendingScorecards(id);
      if (cards.length) items.push({ kind: 'scorecard', title: `${cards.length} phiếu đánh giá phỏng vấn chưa nộp`, detail: cards.slice(0, 3).map((c) => `${c.candidateName}, ${c.name}`).join('; '), link: '/tuyen-dung/phong-van' });
    }
    return items;
  }

  // HOME-03: chỉ người xem được kết quả chấm công của người khác (Manager, HR, Ban giám đốc, Admin).
  async function absentToday(actor: Actor) {
    if (actor.perms['att.result']?.scope === 'SELF' || !has(actor, 'att.result')) forbidden();
    return att.todayPeople(actor);
  }

  async function computeAlerts(employeeIds: number[]) {
    const now = today();
    return overloadAlerts({
      employeeIds,
      today: now,
      otMonth: await att.otMinutes(`${now.slice(0, 8)}01`, now),
      otYear: await att.otMinutes(`${now.slice(0, 4)}-01-01`, now),
      limits: { month: setting<number>('att.ot_limit_month'), year: setting<number>('att.ot_limit_year'), percent: setting<number>('alerts.ot_percent') },
      workedDates: await att.workedDates(addDays(now, -40), now),
      streakDays: setting<number>('alerts.streak_days'),
      carry: await lvo.expiringCarry(Number(now.slice(0, 4)), now, addDays(now, setting<number>('alerts.carry_days'))),
    });
  }

  // SHR-04: nhân viên thấy của mình, Manager cả team, HR và Ban giám đốc cả công ty.
  async function alerts(actor: Actor) {
    if (!has(actor, 'att.result')) return [];
    const scope = await scopeIds(actor, 'att.result');
    const active = (await core.activeEmployees()).filter((e) => !scope || scope.includes(e.id));
    const people = new Map((await core.employeesByIds(active.map((e) => e.id))).map((e) => [e.id, e]));
    return (await computeAlerts(active.map((e) => e.id))).map(({ key: _key, ...a }) => ({ ...a, fullName: people.get(a.employeeId)?.fullName ?? '', departmentName: people.get(a.employeeId)?.departmentName ?? '' }));
  }

  // Báo nhân viên và quản lý trực tiếp một lần khi vừa chạm ngưỡng (quyết định của chủ dự án).
  async function runAlerts() {
    const active = await core.activeEmployees();
    const byId = new Map(active.map((e) => [e.id, e]));
    for (const alert of await computeAlerts(active.map((e) => e.id))) {
      if (!(await firstTime(alert.key))) continue;
      const person = byId.get(alert.employeeId)!;
      await notifier.toEmployees([alert.employeeId], { code: 'NTF-SHR-04', title: `Cảnh báo: ${alert.text}`, link: '/' });
      if (person.managerId) await notifier.toEmployees([person.managerId], { code: 'NTF-SHR-04', title: `${person.fullName}: ${alert.text}`, link: '/' });
    }
  }

  // Việc của HR ngoài hộp duyệt: hợp đồng, đề nghị sửa hồ sơ, xác nhận bảng công, offer chờ ứng viên.
  async function hrTasks(actor: Actor) {
    const contracts = await core.contracts(actor);
    return {
      contractsExpiring: contracts.filter((c) => c.status === 'EXPIRING').length,
      contractsExpired: contracts.filter((c) => c.status === 'EXPIRED').length,
      profileRequests: (await core.pendingProfileRequests()).filter((r) => r.employeeId !== actor.employeeId).length,
      confirmations: has(actor, 'att.closing') ? await att.openConfirmations(actor) : [],
      offersWaiting: has(actor, 'rec.pipeline') ? await rec.sentOffersCount() : 0,
    };
  }

  return { inbox, summary, board, remindOverdue, todos, absentToday, alerts, runAlerts, hrTasks, celebrations: core.celebrations, adminOverview: core.adminOverview };
}
