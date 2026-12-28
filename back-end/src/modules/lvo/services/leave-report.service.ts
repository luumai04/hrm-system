import { t } from '../../../shared/i18n/index.ts';
import type { Actor } from '../../../shared/actor.ts';
import { addDays, eachDay, round2, today } from '../../../shared/clock.ts';
import { setting } from '../../../shared/settings.ts';
import { departmentTree, scopeIds, type CoreApi } from '../../core/index.ts';
import type { AttApi } from '../../att/index.ts';
import type { WorkType } from '../../core/models/schema.ts';
import * as leaveRepo from '../models/leave.repo.ts';
import * as onsiteRepo from '../models/onsite.repo.ts';
import type { BalanceService } from './balance.service.ts';

export type LeaveReportService = ReturnType<typeof createLeaveReportService>;

// Cộng số ngày theo tháng và loại đơn, kèm dữ liệu chi tiết cho pivot: một người, một tháng, một loại đơn.
function tally(year: number) {
  const months = Array.from({ length: 12 }, (_, i) => ({ month: `${year}-${String(i + 1).padStart(2, '0')}`, total: 0, byType: {} as Record<string, number> }));
  const types = new Map<string, string>();
  const detail = new Map<string, { month: string; typeCode: string; type: string; employeeId: number; days: number }>();
  function add(month: number, code: string, name: string, days: number, employeeId: number) {
    const key = `${month}:${code}:${employeeId}`;
    const row = detail.get(key) ?? { month: months[month - 1].month, typeCode: code, type: name, employeeId, days: 0 };
    row.days = round2(row.days + days);
    detail.set(key, row);
    const m = months[month - 1];
    m.byType[code] = round2((m.byType[code] ?? 0) + days);
    m.total = round2(m.total + days);
    types.set(code, name);
  }
  return { months, types, detail, add };
}

const ONSITE = { code: 'ONSITE', name: 'Công tác' };

// Báo cáo Phép và vắng mặt: số dư từng người và số ngày nghỉ theo tháng, loại đơn. Phạm vi theo quyền lvo.report.
export function createLeaveReportService({ core, att, balance }: { core: CoreApi; att: AttApi; balance: BalanceService }) {
  async function report(actor: Actor, year: number, departmentId?: number, workType?: WorkType) {
    const inDepartment = departmentId ? new Set(await core.activeIdsInDepartments(await departmentTree(departmentId))) : null;
    const ofType = workType ? new Set((await core.activeEmployees()).filter((e) => e.workType === workType).map((e) => e.id)) : null;
    const rows = (await balance.listAll(actor, year, 'lvo.report')).filter((r) => (!inDepartment || inDepartment.has(r.balance.employeeId)) && (!ofType || ofType.has(r.balance.employeeId)));
    const now = today();
    const warnUntil = addDays(now, setting<number>('alerts.carry_days'));

    const balances = rows.map((r) => {
      const b = r.balance;
      const carryLeft = round2(b.carryValid);
      return {
        employeeId: b.employeeId,
        code: r.code,
        fullName: r.fullName,
        departmentName: r.departmentName,
        granted: round2(b.granted + b.adjusted),
        carry: round2(b.carry),
        used: round2(b.used + b.carryUsed),
        held: round2(b.held),
        available: round2(b.available),
        carryLeft,
        carryExpiry: carryLeft > 0 ? b.carryExpiry : null,
        carryExpiring: carryLeft > 0 && Boolean(b.carryExpiry) && b.carryExpiry! <= warnUntil,
      };
    });

    // Biểu đồ: người trong phạm vi quyền (và phòng ban nếu lọc), kể cả người chưa có dòng số dư.
    const scope = await scopeIds(actor, 'lvo.report');
    const inDepartmentIds = inDepartment ? (scope ?? [...inDepartment]).filter((id) => inDepartment.has(id)) : scope;
    const ids = ofType ? (inDepartmentIds ?? [...ofType]).filter((id) => ofType.has(id)) : inDepartmentIds;
    // Nghỉ thật và làm việc ngoài văn phòng (loại tính là đi làm như làm từ xa, đào tạo; Onsite) là hai mục riêng.
    const leave = tally(year);
    const away = tally(year);
    for (const r of await leaveRepo.approvedDaysByMonth(year, ids)) (r.work ? away : leave).add(Number(r.month), r.code, t(r.name), r.days, r.employeeId);

    // Onsite tính theo ngày làm việc của từng người tham gia (ngày nghỉ, lễ không tính).
    const typeOf = await att.dayTypeResolver(`${year}-01-01`, `${year}-12-31`);
    for (const m of await onsiteRepo.approvedMembersInYear(year, ids)) {
      const from = m.fromDate < `${year}-01-01` ? `${year}-01-01` : m.fromDate;
      const to = m.toDate > `${year}-12-31` ? `${year}-12-31` : m.toDate;
      for (const date of eachDay(from, to)) {
        if (typeOf(date) === 'WORK' || typeOf(date) === 'MAKEUP') away.add(Number(date.slice(5, 7)), ONSITE.code, t(ONSITE.name), 1, m.employeeId);
      }
    }

    const detailIds = [...new Set([...leave.detail.values(), ...away.detail.values()].map((d) => d.employeeId))];
    const people = new Map((detailIds.length ? await core.employeesByIds(detailIds) : []).map((e) => [e.id, e]));
    const present = (t: ReturnType<typeof tally>) => ({
      types: [...t.types].map(([code, name]) => ({ code, name })).sort((a, b) => (a.code === ONSITE.code ? 1 : b.code === ONSITE.code ? -1 : a.code.localeCompare(b.code))),
      months: t.months,
      facts: [...t.detail.values()].map(({ employeeId, ...row }) => ({ ...row, department: people.get(employeeId)?.departmentName ?? '', employee: people.has(employeeId) ? `${people.get(employeeId)!.fullName} (${people.get(employeeId)!.code})` : '' })),
    });
    const sum = (pick: (b: (typeof balances)[number]) => number) => round2(balances.reduce((total, b) => total + pick(b), 0));
    return {
      year,
      balances,
      totals: { granted: sum((b) => b.granted), used: sum((b) => b.used), available: sum((b) => b.available), carryExpiring: balances.filter((b) => b.carryExpiring).length },
      ...present(leave),
      away: present(away),
    };
  }

  return { report };
}
