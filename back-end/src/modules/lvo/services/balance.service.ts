import { t } from '../../../shared/i18n/index.ts';
import type { Actor } from '../../../shared/actor.ts';
import { audit } from '../../../shared/audit.ts';
import { addDays, dmy, today } from '../../../shared/clock.ts';
import { tx } from '../../../shared/db.ts';
import type { Notifier } from '../../../shared/notifier.ts';
import { notFound } from '../../../shared/errors.ts';
import { setting } from '../../../shared/settings.ts';
import { assertInScope, scopeWhere, type CoreApi } from '../../core/index.ts';
import { employees } from '../../core/models/schema.ts';
import * as repo from '../models/leave.repo.ts';
import { availableBalance, firstGrantMonth, fullYearGrant, GRANT_STRATEGIES, proratedTotal, validCarry, type GrantMethod, type LedgerKind } from '../models/policy.ts';
import type { LeaveBalance } from '../models/schema.ts';

export type BalanceService = ReturnType<typeof createBalanceService>;

// Hạn dùng phép chuyển năm cấu hình dạng dd/mm.
const carryExpiryOf = (year: number) => {
  const [dd, mm] = setting<string>('lvo.carry_expiry').split('/');
  return `${year}-${mm}-${dd}`;
};

export function createBalanceService({ core, notifier }: { core: CoreApi; notifier: Notifier }) {
  const yearOf = (date: string) => Number(date.slice(0, 4));

  async function available(balance: LeaveBalance) {
    return availableBalance(balance, await repo.heldDays(balance.employeeId, balance.year), today());
  }

  async function record(balance: LeaveBalance, kind: LedgerKind, delta: number, reference?: string | null, note?: string | null) {
    const fresh = (await repo.findBalance(balance.employeeId, balance.year))!;
    await repo.insertLedger({ employeeId: balance.employeeId, year: balance.year, kind, delta, balanceAfter: await available(fresh), reference, note });
  }

  // Tạo số dư năm mới; đầu năm tính luôn phép chuyển từ năm trước (BR-LVO-03).
  async function ensureBalance(employeeId: number, year: number) {
    const existing = await repo.findBalance(employeeId, year);
    if (existing) return existing;
    const employee = (await core.employee(employeeId)) ?? notFound('Nhân viên');
    const base = setting('lvo.annual_days');
    const fullYear = fullYearGrant(employee.joinDate, year, base, setting('lvo.seniority_days'), setting('lvo.seniority_years'));
    // Bán thời gian không được cấp phép năm.
    const yearTotal = employee.workType === 'PART_TIME' ? 0 : proratedTotal(fullYear, firstGrantMonth(employee.joinDate, year));
    const previous = await repo.findBalance(employeeId, year - 1);
    const carry = previous ? Math.min(Math.max(0, availableBalance(previous, 0, `${year - 1}-12-31`)), setting('lvo.carry_max')) : 0;
    const balance = await repo.insertBalance({ employeeId, year, yearTotal, carry, carryExpiry: carry ? carryExpiryOf(year) : null });
    if (carry) await record(balance, 'CARRY', carry, null, `Chuyển từ năm ${year - 1}`);
    return balance;
  }

  // F03.4: cấp phép đến tháng hiện tại, chạy bù được nếu bỏ lỡ.
  async function accrue(employeeId: number, year: number, month: number) {
    const balance = await ensureBalance(employeeId, year);
    if (balance.accruedMonth >= month) return;
    const employee = (await core.employee(employeeId))!;
    if (employee.workType === 'PART_TIME') {
      await repo.updateBalance(balance.id, { accruedMonth: month, partTimeUntil: month, grantBase: balance.granted });
      return;
    }
    const method = setting<GrantMethod>('lvo.grant_method');
    let { yearTotal } = balance;
    let first = firstGrantMonth(employee.joinDate, year);
    // Từng là bán thời gian trong năm: phần đã cấp giữ nguyên, cấp thêm từ tháng sau tháng chuyển như người mới vào.
    if (balance.partTimeUntil) {
      first = Math.max(first, balance.partTimeUntil + 1);
      yearTotal = proratedTotal(fullYearGrant(employee.joinDate, year, setting('lvo.annual_days'), setting('lvo.seniority_days'), setting('lvo.seniority_years')), first);
    }
    const target = balance.grantBase + GRANT_STRATEGIES[method](yearTotal, first, month);
    const delta = target - balance.granted;
    await repo.updateBalance(balance.id, { granted: target, accruedMonth: month, ...(balance.partTimeUntil ? { yearTotal: balance.grantBase + yearTotal } : {}) });
    if (delta > 0) await record(balance, 'GRANT', delta, null, `Cấp phép đến tháng ${month}`);
  }

  async function expireCarry(balance: LeaveBalance) {
    const remaining = balance.carry - balance.carryUsed - balance.carryExpired;
    if (remaining <= 0) return;
    await repo.updateBalance(balance.id, { carryExpired: balance.carryExpired + remaining });
    await record(balance, 'EXPIRE', -remaining, null, 'Phép năm trước chuyển sang hết hạn');
    await notifier.toEmployees([balance.employeeId], () => ({ code: 'NTF-LVO-04', title: t('{remaining} ngày phép năm trước chuyển sang đã hết hạn', { remaining }), link: '/phep-cua-toi' }));
  }

  // Việc 00:00 hằng ngày của System (LVO mục 6.3). Dừng cấp với nhân viên đã nghỉ việc.
  async function runDailyJobs() {
    const now = today();
    const year = yearOf(now);
    const month = Number(now.slice(5, 7));
    for (const employee of await core.activeEmployees()) await tx(() => accrue(employee.id, year, month));
    for (const balance of await repo.balancesWithCarry(year)) {
      const { carryExpiry } = balance;
      if (!carryExpiry) continue;
      if (carryExpiry < now) await tx(() => expireCarry(balance));
      if (carryExpiry === addDays(now, 30)) {
        await notifier.toEmployees([balance.employeeId], () => ({ code: 'NTF-LVO-04', title: t('Phép năm trước chuyển sang sắp hết hạn'), body: t('Hạn dùng đến {carryExpiry}.', { carryExpiry: dmy(carryExpiry) }), link: '/phep-cua-toi' }));
      }
    }
  }

  // BR-LVO-03: duyệt đơn trừ phép chuyển năm còn hạn trước.
  async function consume(employeeId: number, date: string, days: number, reference: string) {
    const balance = await ensureBalance(employeeId, yearOf(date));
    const carryDays = Math.min(days, Math.max(0, validCarry(balance, today())));
    await repo.updateBalance(balance.id, { carryUsed: balance.carryUsed + carryDays, used: balance.used + days - carryDays });
    await record(balance, 'APPROVE', -days, reference);
    return carryDays;
  }

  async function refund(employeeId: number, date: string, days: number, carryDays: number, reference: string) {
    const balance = await ensureBalance(employeeId, yearOf(date));
    await repo.updateBalance(balance.id, { carryUsed: balance.carryUsed - carryDays, used: balance.used - (days - carryDays) });
    await record(balance, 'CANCEL', days, reference);
  }

  // F03.3: HR điều chỉnh được làm số dư âm, bắt buộc lý do (BR-LVO-04).
  function adjust(actor: Actor, input: { employeeId: number; year: number; delta: number; reason: string }) {
    return tx(async () => {
      const balance = await ensureBalance(input.employeeId, input.year);
      await repo.updateBalance(balance.id, { adjusted: balance.adjusted + input.delta });
      await record(balance, 'ADJUST', input.delta, null, input.reason);
      await audit(actor, 'Điều chỉnh số dư phép', 'lvo.balance', input.employeeId, balance.adjusted, input);
      await notifier.toEmployees([input.employeeId], () => ({ code: 'NTF-LVO-04', title: t('HR đã điều chỉnh số dư phép của bạn'), body: input.reason, link: '/phep-cua-toi' }));
      return repo.findBalance(input.employeeId, input.year);
    });
  }

  async function view(balance: LeaveBalance) {
    const held = await repo.heldDays(balance.employeeId, balance.year);
    return {
      ...balance,
      held,
      carryValid: validCarry(balance, today()),
      available: availableBalance(balance, held, today()),
    };
  }

  async function myBalance(actor: Actor, employeeId: number, year: number) {
    await assertInScope(actor, 'lvo.balance', employeeId);
    return view(await ensureBalance(employeeId, year));
  }

  // Báo cáo Phép và vắng mặt dùng lại bảng này nhưng phạm vi theo quyền lvo.report.
  async function listAll(actor: Actor, year: number, perm = 'lvo.balance') {
    const rows = await repo.listBalances(await scopeWhere(actor, perm, employees.id), year);
    return Promise.all(rows.map(async (r) => ({ ...r, balance: await view(r.balance) })));
  }

  async function ledger(actor: Actor, employeeId: number, year: number) {
    await assertInScope(actor, 'lvo.balance', employeeId);
    return repo.ledgerOf(employeeId, year);
  }

  return { ensureBalance, accrue, available, consume, refund, adjust, myBalance, listAll, ledger, runDailyJobs };
}
