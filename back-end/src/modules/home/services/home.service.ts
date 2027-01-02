import { t } from '../../../shared/i18n/index.ts';
import type { Actor } from '../../../shared/actor.ts';
import { addDays, dm, dmy, my, today, weekday } from '../../../shared/clock.ts';
import { forbidden } from '../../../shared/errors.ts';
import { firstTime } from '../../../shared/once.ts';
import { isRequestKind } from '../../../shared/request-bases.ts';
import { setting } from '../../../shared/settings.ts';
import type { Notifier } from '../../../shared/notifier.ts';
import { has, hasRole, scopeIds, type ApprovalType, type CoreApi } from '../../core/index.ts';
import type { AttApi } from '../../att/index.ts';
import type { LvoApi } from '../../lvo/index.ts';
import type { RecApi } from '../../rec/index.ts';
import { alignedPrevious, overloadAlerts, workFigures } from '../models/policy.ts';

interface Deps {
  core: CoreApi;
  att: AttApi;
  lvo: LvoApi;
  rec: RecApi;
  notifier: Notifier;
}

export interface InboxItem {
  type: ApprovalType;
  id: number;
  code: string;
  employeeName: string;
  title: string;
  detail: string;
  reason: string | null;
  createdAt: string;
  employeeId: number;
  // Duyệt nhiều cấp: cấp hiện tại / tổng số cấp, và đơn có đang chờ người gửi bổ sung không.
  level?: number;
  levels?: number;
  needsInfo?: boolean;
  // Mở trang chi tiết khi cần xem thêm trước khi duyệt, vd. đề nghị cập nhật hồ sơ kèm file minh chứng.
  link?: string;
  // LVO-05: duyệt xong thì có ca dưới ngưỡng nhân sự tối thiểu. Chỉ cảnh báo, không chặn duyệt.
  warning?: string | null;
}

export function createHomeService({ core, att, lvo, rec, notifier }: Deps) {
  // Ứng viên người duyệt: mọi nhân viên đang làm việc trừ chính mình; lọc lại theo quy trình duyệt ở inbox().
  async function othersIds(actor: Actor) {
    return (await core.activeEmployees()).filter((e) => e.id !== actor.employeeId).map((e) => e.id);
  }

  // Mỗi loại gốc tự dựng dòng hộp duyệt của mình (core/approval.ts).
  const collect = (ids: number[]): Promise<InboxItem[]> => core.pendingRequests(ids);

  // Hộp thư duyệt: đơn đang chờ mà người dùng là người duyệt ở cấp hiện tại (core/approval.ts).
  async function waitingFor(actor: Actor): Promise<InboxItem[]> {
    if (!actor.employeeId) return [];
    const rows = await core.withProgress(await collect(await othersIds(actor)));
    return rows.filter((r) => r.approverIds.includes(actor.employeeId!)).map(({ row, level, levels, needsInfo }) => ({ ...row, level, levels, needsInfo }));
  }

  async function inbox(actor: Actor): Promise<InboxItem[]> {
    const items: InboxItem[] = [];
    for (const item of await waitingFor(actor)) {
      const warning = item.type === 'leave' || item.type === 'onsite' || item.type === 'shift-change' ? await lvo.staffingWarning(item.type, item.id) : null;
      items.push({ ...item, warning });
    }
    return items;
  }

  // Trang đầu theo vai trò: mỗi khối chỉ có mặt khi người dùng có quyền tương ứng.
  async function summary(actor: Actor) {
    const year = Number(today().slice(0, 4));
    const canReview = has(actor, 'att.result') && actor.perms['att.result'].scope !== 'SELF';
    const isHr = hasRole(actor, 'HR');
    // HR xem mọi vòng; người khác chỉ thấy vòng mình được phân phỏng vấn.
    const interviews = has(actor, 'rec.interview') ? await rec.listInterviews(actor, today(), addDays(today(), 7)) : [];
    return {
      today: today(),
      me: actor.employeeId ? await att.myToday(actor) : null,
      balance: actor.employeeId ? await lvo.balance(actor, actor.employeeId, year) : null,
      attendance: canReview ? await att.todaySummary(actor) : null,
      inboxCount: (await waitingFor(actor)).length,
      interviews: interviews.filter((i) => isHr || (actor.employeeId !== null && i.interviewerIds.includes(actor.employeeId))).slice(0, 5),
      jobs: isHr ? (await rec.listJobs(actor)).filter((j) => j.status === 'OPEN').slice(0, 5) : [],
    };
  }

  const collectAll = async () => collect((await core.activeEmployees()).map((e) => e.id));

  // Hạn nhắc: đơn chờ quá 2 ngày làm việc.
  function overdueOf(items: InboxItem[]) {
    let date = today();
    for (let left = 2; left > 0; date = addDays(date, -1)) if (weekday(addDays(date, -1)) <= 5) left -= 1;
    const cutoff = `${date} 00:00:00`;
    return items.filter((item) => item.createdAt < cutoff);
  }

  // Tổng quan điều hành của Ban giám đốc: 8 chỉ số so với kỳ trước và bảng phòng ban × các chỉ số đó.
  // Kỳ đang chạy thì công tính từ đầu kỳ đến hết hôm qua (hôm nay chưa chốt) và so với cùng số ngày đầu kỳ trước.
  async function board(actor: Actor, from: string, to: string) {
    const running = to >= today();
    const through = running ? addDays(today(), -1) : to;
    const previous = att.previousPeriod(from);
    const compare = running ? alignedPrevious(previous, from, through) : { from: previous.start, to: previous.end };
    const compareHeads = running ? alignedPrevious(previous, from, today()) : { from: previous.start, to: previous.end };

    const sheet = async (start: string, end: string) => (end >= start ? att.timesheetRows(actor, { from: start, to: end }) : []);
    const [rows, before] = [await sheet(from, through), await sheet(compare.from, compare.to)];
    const [heads, headsBefore] = [await core.workforce(from, to), await core.workforce(compareHeads.from, compareHeads.to)];

    const staffById = new Map((await core.staffing()).map((s) => [s.id, s.departmentName]));
    const openJobs = (await rec.listJobs(actor)).filter((j) => j.status === 'OPEN');
    const contracts = await core.expiringContracts(actor);
    const expiring = contracts.filter((c) => c.status !== 'EXPIRED');
    const waiting = await collectAll();
    const overdue = overdueOf(waiting);
    const pending = waiting.length;

    // Chỉ số của một phạm vi (cả công ty hoặc một phòng ban).
    const snapshot = (department?: string) => ({
      openJobs: openJobs.filter((j) => !department || j.departmentName === department).length,
      contractsExpiring: expiring.filter((c) => !department || c.departmentName === department).length,
      overdue: overdue.filter((i) => !department || staffById.get(i.employeeId) === department).length,
    });
    const departmentRows = (list: typeof rows, name: string) => list.filter((r) => r.departmentName === name);

    return {
      from,
      to,
      running,
      through: through >= from ? through : null,
      previous: compare,
      company: {
        headcount: heads.total.end,
        turnoverRate: heads.total.turnoverRate,
        ...workFigures(rows),
        ...snapshot(),
        before: { headcount: headsBefore.total.end, turnoverRate: headsBefore.total.turnoverRate, ...workFigures(before) },
      },
      departments: heads.departments.map((d) => ({
        name: d.name,
        headcount: d.end,
        turnoverRate: d.turnoverRate,
        ...workFigures(departmentRows(rows, d.name)),
        ...snapshot(d.name),
      })),
      pending,
      expiredContracts: contracts.length - expiring.length,
    };
  }

  // NTF-ATT-06, NTF-LVO-08: yêu cầu chờ quá 2 ngày làm việc thì nhắc người duyệt.
  async function remindOverdue() {
    const overdue = await core.withProgress(overdueOf(await collectAll()));
    const byApprover = new Map<number, { count: number; offer: boolean }>();
    for (const { row, approverIds } of overdue) {
      for (const id of approverIds) {
        const due = byApprover.get(id) ?? { count: 0, offer: false };
        byApprover.set(id, { count: due.count + 1, offer: due.offer || row.type === 'offer' });
      }
    }
    for (const [id, { count, offer }] of byApprover) {
      // Thư mời nhận việc không nằm ở trang Đơn từ nên mở Trang đầu.
      await notifier.toEmployees([id], () => ({ code: 'NTF-ATT-06', title: t('{count} yêu cầu chờ duyệt quá 2 ngày làm việc', { count }), link: offer ? '/' : '/don-tu', email: true }));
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
        const shown = missing.slice(0, 4).map((m) => t('{date} ca {shiftCode}', { date: dm(m.date), shiftCode: m.shiftCode })).join(', ');
        items.push({ kind: 'missing', title: t('{n} ca thiếu chấm công chưa điều chỉnh', { n: missing.length }), detail: missing.length > 4 ? t('{shown} và {n} ca khác', { shown, n: missing.length - 4 }) : shown, link: '/cham-cong/cua-toi' });
      }
    }
    if (has(actor, 'att.timesheet')) {
      for (const c of (await att.myConfirmations(actor)).filter((c) => c.windowOpen && c.status === 'WAITING')) {
        items.push({ kind: 'confirm', title: t('Xác nhận bảng công kỳ {startDate}', { startDate: my(c.period.startDate) }), detail: t('Hạn {deadline}; quá hạn coi như đồng ý', { deadline: dmy(c.deadline!) }), link: '/cham-cong/cua-toi' });
      }
    }
    for (const { row: item, needsInfo } of await core.withProgress(await collect([id]))) {
      if (needsInfo) items.push({ kind: 'supplement', title: t('{title} cần bổ sung thông tin', { title: item.title }), detail: item.detail, link: '/don-tu?xem=cua-toi' });
    }
    if (has(actor, 'rec.evaluation', 'create')) {
      const cards = await rec.pendingScorecards(id);
      if (cards.length) items.push({ kind: 'scorecard', title: t('{n} phiếu đánh giá phỏng vấn chưa nộp', { n: cards.length }), detail: cards.slice(0, 3).map((c) => `${c.candidateName}, ${c.name}`).join('; '), link: '/tuyen-dung/phong-van' });
    }
    return items;
  }

  // HOME-03: chỉ người xem được kết quả chấm công của người khác (Manager, HR, Ban giám đốc, Admin).
  async function absentToday(actor: Actor) {
    if (actor.perms['att.result']?.scope === 'SELF' || !has(actor, 'att.result')) forbidden();
    return att.todayPeople(actor);
  }

  // Chấm công 14 ngày gần nhất tính cả hôm nay, cùng phạm vi với danh sách ai vắng hôm nay.
  async function attendanceTrend(actor: Actor) {
    if (actor.perms['att.result']?.scope === 'SELF' || !has(actor, 'att.result')) forbidden();
    return att.presenceByDay(actor, addDays(today(), -13), today());
  }

  async function computeAlerts(employeeIds: number[]) {
    const now = today();
    return overloadAlerts({
      employeeIds,
      today: now,
      otMonth: await att.otMinutes(`${now.slice(0, 8)}01`, now),
      otYear: await att.otMinutes(`${now.slice(0, 4)}-01-01`, now),
      limits: { ...att.otLimitsFor('FULL_TIME'), percent: setting<number>('alerts.ot_percent') },
      partTime: new Set((await core.activeEmployees()).filter((e) => e.workType === 'PART_TIME').map((e) => e.id)),
      partLimits: { ...att.otLimitsFor('PART_TIME'), percent: setting<number>('alerts.ot_percent') },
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
    return (await computeAlerts(active.map((e) => e.id))).map(({ key: _key, ...a }) => ({ ...a, text: a.text(), fullName: people.get(a.employeeId)?.fullName ?? '', departmentName: people.get(a.employeeId)?.departmentName ?? '' }));
  }

  // Báo nhân viên và quản lý trực tiếp một lần khi vừa chạm ngưỡng (quyết định của chủ dự án).
  async function runAlerts() {
    const active = await core.activeEmployees();
    const byId = new Map(active.map((e) => [e.id, e]));
    for (const alert of await computeAlerts(active.map((e) => e.id))) {
      if (!(await firstTime(alert.key))) continue;
      const person = byId.get(alert.employeeId)!;
      await notifier.toEmployees([alert.employeeId], () => ({ code: 'NTF-SHR-04', title: t('Cảnh báo: {text}', { text: alert.text() }), link: '/' }));
      if (person.managerId) await notifier.toEmployees([person.managerId], () => ({ code: 'NTF-SHR-04', title: `${person.fullName}: ${alert.text()}`, link: '/' }));
    }
  }

  // Nhân viên chưa đủ hồ sơ để vận hành: thiếu tài khoản, hợp đồng, lịch làm việc hoặc quản lý trực tiếp (chủ dự án chốt 19/11/2026).
  async function incompleteProfiles() {
    const people = await core.setupGaps();
    const unscheduled = new Set(await att.withoutSchedule(people.map((p) => p.id), today()));
    return people
      .map(({ noAccount, noContract, noManager, ...p }) => ({ ...p, missing: [noAccount && 'ACCOUNT', noContract && 'CONTRACT', unscheduled.has(p.id) && 'SCHEDULE', noManager && 'MANAGER'].filter(Boolean) as string[] }))
      .filter((p) => p.missing.length);
  }

  // Việc của HR ngoài hộp duyệt: hợp đồng, đề nghị sửa hồ sơ, xác nhận bảng công, offer chờ ứng viên, hồ sơ chưa đủ, đơn nghỉ việc chờ cho nghỉ.
  async function hrTasks(actor: Actor) {
    const contracts = await core.contracts(actor);
    return {
      headcount: (await core.workforce(today(), today())).total.end,
      openJobs: (await rec.listJobs(actor)).filter((j) => j.status === 'OPEN').length,
      // Chỉ đếm đơn nằm ở trang Đơn từ, để bấm vào số thì thấy đúng danh sách.
      pendingRequests: (await collectAll()).filter((i) => isRequestKind(i.type)).length,
      incompleteProfiles: (await incompleteProfiles()).length,
      resignationsWaiting: await core.resignationsWaiting(),
      contractsExpiring: contracts.filter((c) => c.status === 'EXPIRING').length,
      contractsExpired: contracts.filter((c) => c.status === 'EXPIRED').length,
      profileRequests: (await waitingFor(actor)).filter((i) => i.type === 'profile').length,
      confirmations: has(actor, 'att.closing') ? await att.openConfirmations(actor) : [],
      offersWaiting: has(actor, 'rec.pipeline') ? await rec.sentOffersCount() : 0,
    };
  }

  return { inbox, summary, board, incompleteProfiles, remindOverdue, todos, absentToday, attendanceTrend, alerts, runAlerts, hrTasks, celebrations: core.celebrations, adminOverview: core.adminOverview };
}
