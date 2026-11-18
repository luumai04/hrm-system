import type { Actor } from '../../../shared/actor.ts';
import { audit } from '../../../shared/audit.ts';
import { my, today } from '../../../shared/clock.ts';
import { tx } from '../../../shared/db.ts';
import { fail, notFound } from '../../../shared/errors.ts';
import type { Notifier } from '../../../shared/notifier.ts';
import { setting } from '../../../shared/settings.ts';
import { requestMachine } from '../../core/index.ts';
import * as repo from '../models/period.repo.ts';
import { confirmationOpen, NEEDS_ATTENTION, periodRange } from '../models/policy.ts';
import type { AbsencePort } from '../ports.ts';
import * as requests from '../models/request.repo.ts';

export type PeriodService = ReturnType<typeof createPeriodService>;

export function createPeriodService({ absence, notifier, activeEmployeeIds }: { absence: AbsencePort; notifier: Notifier; activeEmployeeIds: () => Promise<number[]> }) {
  const rangeOf = (date: string) => periodRange(date, setting('att.period_start'));

  async function ensurePeriod(date: string) {
    const { start, end } = rangeOf(date);
    return (await repo.findByStart(start)) ?? repo.insertPeriod(start, end);
  }

  const isDateClosed = async (date: string) => Boolean(await repo.closedOverlapping(date, date));

  // ATT-06: trong đợt xác nhận, ngày của kỳ đó được điều chỉnh dù đã quá hạn BR-ATT-14 (quyết định của chủ dự án).
  async function inConfirmation(date: string) {
    const period = await repo.findByStart(rangeOf(date).start);
    return Boolean(period && confirmationOpen(period, today()));
  }

  // BR-ATT-19.
  async function assertOpen(dates: string | string[]) {
    for (const date of [dates].flat()) {
      if (await isDateClosed(date)) fail('MSG-ATT-01', `Kỳ công ${my(date)} đã chốt, không thể thay đổi.`);
    }
  }

  async function list() {
    await ensurePeriod(today());
    return repo.listPeriods();
  }

  async function pendingCounts(from: string, to: string) {
    const [changes, adjustments, ot] = await Promise.all([
      requests.pendingShiftChangesInRange(from, to),
      requests.pendingAdjustmentsInRange(from, to),
      requests.pendingOtInRange(from, to),
    ]);
    return { shiftChanges: changes.length, adjustments: adjustments.length, ot: ot.length, leaveOnsite: await absence.countPendingInRange(from, to) };
  }

  async function preview(id: number) {
    const period = (await repo.findPeriod(id)) ?? notFound('Kỳ công');
    return {
      period,
      pending: await pendingCounts(period.startDate, period.endDate),
      missingShifts: await repo.countResultsWithStatus(period.startDate, period.endDate, NEEDS_ATTENTION),
    };
  }

  async function assertClosable(period: { startDate: string; endDate: string; status: string }) {
    if (period.status === 'CLOSED') fail('VALIDATION', 'Kỳ công đã chốt.');
    if (period.endDate >= today()) fail('VALIDATION', 'Chỉ chốt được kỳ công đã kết thúc.');
    const previous = await repo.previousPeriod(period.startDate);
    if (previous && previous.status !== 'CLOSED') fail('VALIDATION', 'Phải chốt kỳ công trước đó trước.');
  }

  // F18.1 và ATT mục 6.6: yêu cầu còn chờ có ngày trong kỳ chuyển Hết hạn.
  function close(actor: Actor, id: number) {
    return tx(async () => {
      const period = (await repo.findPeriod(id)) ?? notFound('Kỳ công');
      await assertClosable(period);
      const expire = requestMachine.next('PENDING', 'EXPIRE');
      for (const r of await requests.pendingShiftChangesInRange(period.startDate, period.endDate)) await requests.setShiftChangeStatus(r.id, expire, {});
      for (const r of await requests.pendingAdjustmentsInRange(period.startDate, period.endDate)) await requests.setAdjustmentStatus(r.id, expire, {});
      for (const r of await requests.pendingOtInRange(period.startDate, period.endDate)) await requests.setOtStatus(r.id, expire, {});
      await absence.expirePendingInRange(period.startDate, period.endDate);
      await repo.closePeriod(id, actor.name);
      await audit(actor, 'Chốt kỳ công', 'att.closing', id, period.status, 'CLOSED');
      await notifier.toEmployees(await activeEmployeeIds(), { code: 'NTF-ATT-04', title: `Kỳ công ${my(period.startDate)} đã chốt` });
      return repo.findPeriod(id);
    });
  }

  // BR-ATT-20.
  function reopen(actor: Actor, id: number, reason: string) {
    return tx(async () => {
      const period = (await repo.findPeriod(id)) ?? notFound('Kỳ công');
      if ((await repo.latestClosed())?.id !== id) fail('VALIDATION', 'Chỉ mở chốt kỳ đã chốt gần nhất.');
      await repo.reopenPeriod(id, reason);
      await audit(actor, 'Mở chốt kỳ công', 'att.closing', id, period.status, { status: 'OPEN', reason });
      const notice = { code: 'NTF-ATT-04', title: `Kỳ công ${my(period.startDate)} đã mở chốt`, body: reason };
      await notifier.toRole('HR', notice);
      await notifier.toRole('MANAGER', notice);
      return repo.findPeriod(id);
    });
  }

  return { rangeOf, ensurePeriod, isDateClosed, inConfirmation, assertOpen, list, preview, close, reopen };
}
