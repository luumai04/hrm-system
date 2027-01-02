import { t } from '../../../shared/i18n/index.ts';
import type { Actor } from '../../../shared/actor.ts';
import { audit } from '../../../shared/audit.ts';
import { addDays, dmy, round2, roundHalf, today } from '../../../shared/clock.ts';
import { tx } from '../../../shared/db.ts';
import type { Notifier } from '../../../shared/notifier.ts';
import { forbidden, notFound } from '../../../shared/errors.ts';
import { setting } from '../../../shared/settings.ts';
import { assertInScope, scopeWhere, type CoreApi } from '../../core/index.ts';
import { employees } from '../../core/models/schema.ts';
import * as repo from '../models/leave.repo.ts';
import { availableBalance, firstGrantMonth, fullYearGrant, GRANT_STRATEGIES, proratedTotal, validCarry, type GrantMethod, type LedgerKind } from '../models/policy.ts';
import type { LeaveBalance } from '../models/schema.ts';

export interface LeaveDay {
  date: string;
  value: number;
}

export type BalanceService = ReturnType<typeof createBalanceService>;

// Hạn dùng phép chuyển năm cấu hình dạng dd/mm.
const carryExpiryOf = (year: number) => {
  const [dd, mm] = setting<string>('lvo.carry_expiry').split('/');
  return `${year}-${mm}-${dd}`;
};

export function createBalanceService({ core, notifier }: { core: CoreApi; notifier: Notifier }) {
  const yearOf = (date: string) => Number(date.slice(0, 4));
  const thisYear = () => yearOf(today());
  const sumOf = (days: LeaveDay[]) => days.reduce((sum, d) => sum + d.value, 0);
  const splitByYear = (days: LeaveDay[]) =>
    [...Map.groupBy(days, (d) => yearOf(d.date))].map(([year, list]) => ({ year, list, days: sumOf(list) })).sort((a, b) => a.year - b.year);

  // Phép còn lại cuối năm trước được chuyển sang (BR-LVO-03); vào làm trong năm (kể cả tuyển lại) thì không có gì để chuyển.
  async function carryInto(employeeId: number, year: number, held: number): Promise<number> {
    const previous = await repo.findBalance(employeeId, year - 1);
    const employee = (await core.employee(employeeId)) ?? notFound('Nhân viên');
    if (!previous || yearOf(employee.joinDate) >= year) return 0;
    return Math.min(Math.max(0, availableBalance(await figures(previous), held, `${year - 1}-12-31`)), setting<number>('lvo.carry_max'));
  }

  // Năm chưa tới: phép chuyển chỉ là số tạm tính theo hiện tại, chưa chốt. taken: ngày của năm trước nằm trong chính đơn đang xét.
  async function figures(balance: LeaveBalance, taken = 0): Promise<LeaveBalance> {
    if (balance.year <= thisYear()) return balance;
    const carry = await carryInto(balance.employeeId, balance.year, (await repo.heldDays(balance.employeeId, balance.year - 1)) + taken);
    return { ...balance, carry, carryExpiry: carryExpiryOf(balance.year) };
  }

  // BR-LVO-03: phép chuyển năm trừ trước, nhưng chỉ cho ngày nghỉ đến hết hạn dùng, không kể đơn duyệt lúc nào (chủ dự án chốt 02/01/2027).
  // Phần đã ghi hết hạn mà ngày nghỉ trước hạn cần đến thì được tính lại.
  async function allocate(balance: LeaveBalance, total: number) {
    const { joinDate } = (await core.employee(balance.employeeId)) ?? notFound('Nhân viên');
    const from = joinDate > `${balance.year}-01-01` ? joinDate : `${balance.year}-01-01`;
    const covered = balance.carry && balance.carryExpiry ? await repo.annualDaysBetween(balance.employeeId, 'APPROVED', from, balance.carryExpiry) : 0;
    const carryUsed = Math.max(0, Math.min(balance.carry, total, covered));
    return { carryUsed, used: total - carryUsed, carryExpired: Math.min(balance.carryExpired, balance.carry - carryUsed) };
  }

  // Năm chưa tới chưa chốt phép chuyển, nên số đã dùng cũng phải chia tạm.
  async function allocated(balance: LeaveBalance, taken = 0): Promise<LeaveBalance> {
    const shown = await figures(balance, taken);
    return balance.year <= thisYear() ? shown : { ...shown, ...(await allocate(shown, shown.used + shown.carryUsed)) };
  }

  // Ngày nghỉ năm sau đã đăng ký bằng phép sắp chuyển sang: giữ lại ở năm nay để không dùng hai lần.
  async function heldOf(balance: LeaveBalance) {
    const held = await repo.heldDays(balance.employeeId, balance.year);
    const next = balance.year === thisYear() ? await repo.findBalance(balance.employeeId, balance.year + 1) : undefined;
    if (!next) return held;
    return held + Math.max(0, next.used + (await repo.heldDays(next.employeeId, next.year)) - next.adjusted - next.granted);
  }

  async function available(balance: LeaveBalance, taken = 0) {
    return availableBalance(await figures(balance, taken), await heldOf(balance), today());
  }

  async function record(balance: LeaveBalance, kind: LedgerKind, delta: number, reference?: string | null, note?: string | null, offset = 0) {
    const fresh = (await repo.findBalance(balance.employeeId, balance.year))!;
    await repo.insertLedger({ employeeId: balance.employeeId, year: balance.year, kind, delta, balanceAfter: (await available(fresh)) + offset, reference, note });
  }

  // Tổng phép cả năm theo ngày vào làm; bán thời gian như toàn thời gian (chủ dự án chốt 30/12/2026).
  const totalFor = (joinDate: string, year: number) =>
    proratedTotal(fullYearGrant(joinDate, year, setting('lvo.annual_days'), setting('lvo.seniority_days'), setting('lvo.seniority_years')), firstGrantMonth(joinDate, year));

  // Chốt phép chuyển khi đã sang năm. Chốt lại được khi số dư năm trước đổi sau đó, không thấp hơn phần đã dùng.
  async function settleCarry(employeeId: number, year: number) {
    const balance = await repo.findBalance(employeeId, year);
    if (!balance || year > thisYear()) return;
    const carry = Math.max(await carryInto(employeeId, year, 0), balance.carryUsed + balance.carryExpired);
    // Đơn của năm nay duyệt từ năm trước đã ghi vào phép năm: chuyển sang trừ phép năm trước còn hạn trước.
    const settled = { ...balance, carry, carryExpiry: carry === balance.carry ? balance.carryExpiry : carry ? carryExpiryOf(year) : null };
    const split = await allocate(settled, balance.used + balance.carryUsed);
    if (carry === balance.carry && split.carryUsed === balance.carryUsed) return;
    await repo.updateBalance(balance.id, { carry, carryExpiry: settled.carryExpiry, ...split });
    if (carry !== balance.carry) await record(balance, 'CARRY', carry - balance.carry, null, `Chuyển từ năm ${year - 1}`);
  }

  async function ensureBalance(employeeId: number, year: number) {
    const existing = await repo.findBalance(employeeId, year);
    if (existing) return existing;
    const employee = (await core.employee(employeeId)) ?? notFound('Nhân viên');
    await repo.insertBalance({ employeeId, year, yearTotal: totalFor(employee.joinDate, year) });
    await settleCarry(employeeId, year);
    return (await repo.findBalance(employeeId, year))!;
  }

  // Phép tích lũy đến hết tháng month; tháng tạm nghỉ trọn không được cấp (chủ dự án chốt 30/12/2026).
  async function grantedBy(balance: LeaveBalance, joinDate: string, month: number, method: GrantMethod) {
    const first = firstGrantMonth(joinDate, balance.year);
    if (month < first) return 0;
    const suspended = await core.suspendedMonths(balance.employeeId, balance.year, first, month);
    return Math.max(0, GRANT_STRATEGIES[method](balance.yearTotal, first, month) - suspended * roundHalf(balance.yearTotal / (13 - first)));
  }

  // F03.4: cấp phép đến tháng hiện tại, chạy bù được nếu bỏ lỡ.
  async function accrue(employeeId: number, year: number, month: number) {
    let balance = await ensureBalance(employeeId, year);
    if (balance.accruedMonth >= month) return;
    const employee = (await core.employee(employeeId))!;
    if (!balance.accruedMonth) {
      await repo.updateBalance(balance.id, { yearTotal: totalFor(employee.joinDate, year) });
      await settleCarry(employeeId, year);
      balance = (await repo.findBalance(employeeId, year))!;
    }
    const target = await grantedBy(balance, employee.joinDate, month, setting<GrantMethod>('lvo.grant_method'));
    const delta = target - balance.granted;
    await repo.updateBalance(balance.id, { granted: target, accruedMonth: month });
    if (delta) await record(balance, 'GRANT', delta, null, `Cấp phép đến tháng ${month}`);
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

  // Ngày thuộc năm nào trừ phép năm đó (chủ dự án chốt 30/12/2026).
  async function consume(employeeId: number, days: LeaveDay[], reference: string) {
    for (const part of splitByYear(days)) {
      const balance = await ensureBalance(employeeId, part.year);
      const split = await allocate(balance, balance.used + balance.carryUsed + part.days);
      await repo.updateBalance(balance.id, split);
      const restored = balance.carryExpired - split.carryExpired;
      if (restored) await record(balance, 'CARRY', restored, reference, 'Ngày nghỉ trước hạn, được dùng lại phép năm trước', part.days);
      await record(balance, 'APPROVE', -part.days, reference);
      await settleCarry(employeeId, part.year + 1);
    }
  }

  async function refund(employeeId: number, days: LeaveDay[], reference: string) {
    for (const part of splitByYear(days)) {
      const balance = await ensureBalance(employeeId, part.year);
      await repo.updateBalance(balance.id, await allocate(balance, balance.used + balance.carryUsed - part.days));
      await record(balance, 'CANCEL', part.days, reference);
      await settleCarry(employeeId, part.year + 1);
    }
  }

  // Số ngày một đơn cần và số còn dùng được của từng năm. Ngày nghỉ sau hạn không dùng được phép năm trước.
  async function freeFor(employeeId: number, year: number, days: LeaveDay[], taken: number) {
    const balance = await ensureBalance(employeeId, year);
    const b = await allocated(balance, taken);
    const early = b.carryExpiry ? sumOf(days.filter((d) => d.date <= b.carryExpiry!)) : 0;
    const heldEarly = b.carryExpiry ? await repo.annualDaysBetween(employeeId, 'PENDING', `${year}-01-01`, b.carryExpiry) : 0;
    const carry = b.carry - b.carryUsed;
    const annual = b.granted + b.adjusted - b.used - (await heldOf(balance)) + Math.min(heldEarly, carry);
    const left = Math.max(0, carry - heldEarly);
    const allEarly = early === sumOf(days) && b.carryExpiry && today() <= b.carryExpiry;
    return annual + (allEarly ? left : Math.min(left, early));
  }

  async function quote(employeeId: number, days: LeaveDay[]) {
    const parts = [];
    let taken = 0;
    for (const part of splitByYear(days)) {
      const free = await freeFor(employeeId, part.year, part.list, taken);
      parts.push({ year: part.year, days: part.days, available: free, afterLeave: free - part.days });
      taken = part.days;
    }
    return parts;
  }

  // Số ngày phép chưa nghỉ tính đến ngày nghỉ việc, để HR thanh toán: phép theo số tháng đã làm (làm đến ngày 15 trở đi tính đủ tháng).
  async function leftOnResign(employeeId: number, date: string) {
    const balance = await allocated(await ensureBalance(employeeId, yearOf(date)));
    const employee = (await core.employee(employeeId))!;
    const months = Number(date.slice(5, 7)) - (Number(date.slice(8, 10)) < 15 ? 1 : 0);
    const earned = await grantedBy(balance, employee.joinDate, months, 'MONTHLY');
    return round2(earned + validCarry(balance, date) + balance.adjusted - balance.used + (await repo.annualDaysBetween(employeeId, 'APPROVED', addDays(date, 1), `${yearOf(date)}-12-31`)));
  }

  // Tuyển lại: phép tính lại từ ngày vào làm mới, phần của lần làm trước đã thanh toán khi nghỉ.
  async function restart(employeeId: number) {
    const balance = await repo.findBalance(employeeId, thisYear());
    if (balance) {
      const left = await available(balance);
      await repo.updateBalance(balance.id, { granted: 0, accruedMonth: 0, carry: 0, carryExpiry: null, carryUsed: 0, carryExpired: 0, adjusted: 0, used: 0 });
      if (left) await record(balance, 'ADJUST', -left, null, 'Tiếp nhận lại, phép tính lại từ ngày vào làm mới');
    }
    await accrue(employeeId, thisYear(), Number(today().slice(5, 7)));
  }

  // F03.3: HR điều chỉnh được làm số dư âm, bắt buộc lý do (BR-LVO-04).
  function adjust(actor: Actor, input: { employeeId: number; year: number; delta: number; reason: string }) {
    if (actor.employeeId === input.employeeId) forbidden('Không ai được tự điều chỉnh số dư phép của chính mình.');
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
    const held = await heldOf(balance);
    const shown = await figures(balance);
    return { ...shown, held, carryValid: validCarry(shown, today()), available: availableBalance(shown, held, today()) };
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

  return { ensureBalance, accrue, available, consume, refund, quote, leftOnResign, restart, adjust, myBalance, listAll, ledger, runDailyJobs };
}
