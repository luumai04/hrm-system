import { t } from '../../../shared/i18n/index.ts';
import type { Actor } from '../../../shared/actor.ts';
import { audit } from '../../../shared/audit.ts';
import { dm, dmy, my, today } from '../../../shared/clock.ts';
import { fail, notFound } from '../../../shared/errors.ts';
import type { Notifier } from '../../../shared/notifier.ts';
import { employeeIdOf } from '../../core/index.ts';
import * as repo from '../models/confirmation.repo.ts';
import * as periodRepo from '../models/period.repo.ts';
import { confirmationOpen, confirmationStatus, type ConfirmationStatus } from '../models/policy.ts';
import type { Period } from '../models/schema.ts';
import type { TimesheetService } from './timesheet.service.ts';

const CONFIRM_LINK = '/cham-cong/cua-toi';
const REVIEW_LINK = '/cham-cong/bang-cong?xem=xac-nhan';

export type ConfirmationService = ReturnType<typeof createConfirmationService>;

// ATT-06 (chủ dự án chốt 17/11/2026): HR mở đợt sau khi kỳ kết thúc, nhân viên xác nhận hoặc báo ngày sai;
// không chặn chốt kỳ, quá hạn thì coi như đồng ý.
export function createConfirmationService({ timesheet, notifier }: { timesheet: TimesheetService; notifier: Notifier }) {
  const load = async (id: number) => (await periodRepo.findPeriod(id)) ?? notFound('Kỳ công');
  const passed = (period: Period) => Boolean(period.confirmDeadline) && today() > period.confirmDeadline!;

  // Người cần xác nhận: có lịch làm việc trong kỳ, trong phạm vi Bảng công của người xem.
  const people = async (actor: Actor, period: Period) => (await timesheet.list(actor, { from: period.startDate, to: period.endDate })).filter((r) => r.standard > 0);

  function assertWindow(period: Period) {
    if (period.status === 'CLOSED') fail('VALIDATION', t('Kỳ công {startDate} đã chốt.', { startDate: my(period.startDate) }));
    if (!confirmationOpen(period, today())) fail('VALIDATION', t('Đợt xác nhận bảng công kỳ {startDate} chưa mở hoặc đã hết hạn.', { startDate: my(period.startDate) }));
  }

  async function progress(actor: Actor, periodId: number) {
    const period = await load(periodId);
    const confirmed = new Map((await repo.confirmationsOf(periodId)).map((c) => [c.employeeId, c.confirmedAt]));
    const feedback = Map.groupBy(await repo.feedbackOf(periodId), (f) => f.employeeId);
    const rows = (await people(actor, period)).map((r) => {
      const items = feedback.get(r.employeeId) ?? [];
      return {
        employeeId: r.employeeId,
        code: r.code,
        fullName: r.fullName,
        departmentName: r.departmentName,
        standard: r.standard,
        actual: r.actual,
        confirmedAt: confirmed.get(r.employeeId) ?? null,
        feedback: items,
        status: confirmationStatus(confirmed.has(r.employeeId), items.some((f) => f.status === 'OPEN'), passed(period)),
      };
    });
    const counts = { CONFIRMED: 0, FEEDBACK: 0, WAITING: 0, AUTO: 0 } as Record<ConfirmationStatus, number>;
    for (const row of rows) counts[row.status] += 1;
    return {
      period,
      opened: Boolean(period.confirmOpenedAt),
      windowOpen: confirmationOpen(period, today()),
      deadline: period.confirmDeadline,
      total: rows.length,
      counts,
      openFeedback: rows.reduce((n, r) => n + r.feedback.filter((f) => f.status === 'OPEN').length, 0),
      rows,
    };
  }

  // Mở lần đầu báo mọi người; đổi hạn thì chỉ báo người chưa xác nhận.
  async function open(actor: Actor, periodId: number, deadline: string) {
    const period = await load(periodId);
    if (period.status === 'CLOSED') fail('VALIDATION', 'Kỳ công đã chốt.');
    if (period.endDate >= today()) fail('VALIDATION', 'Chỉ mở xác nhận khi kỳ công đã kết thúc.');
    if (deadline < today()) fail('VALIDATION', 'Hạn xác nhận phải từ hôm nay trở đi.');
    const extend = Boolean(period.confirmOpenedAt);
    await repo.openConfirmation(periodId, deadline, actor.name);
    await audit(actor, extend ? 'Đổi hạn xác nhận bảng công' : 'Mở xác nhận bảng công', 'att.closing', periodId, period.confirmDeadline, { deadline });
    const state = await progress(actor, periodId);
    const targets = state.rows.filter((r) => !extend || r.status === 'WAITING').map((r) => r.employeeId);
    await notifier.toEmployees(targets, () => ({
      code: 'NTF-ATT-07',
      title: t('Bảng công kỳ {startDate} chờ bạn xác nhận', { startDate: my(period.startDate) }),
      body: t('Hạn xác nhận {deadline}. Quá hạn mà chưa xác nhận thì coi như bạn đồng ý.', { deadline: dmy(deadline) }),
      link: CONFIRM_LINK,
      email: true,
    }));
    return state;
  }

  async function remind(actor: Actor, periodId: number) {
    const state = await progress(actor, periodId);
    assertWindow(state.period);
    const targets = state.rows.filter((r) => r.status === 'WAITING').map((r) => r.employeeId);
    await notifier.toEmployees(targets, () => ({
      code: 'NTF-ATT-07',
      title: t('Nhắc: xác nhận bảng công kỳ {startDate}', { startDate: my(state.period.startDate) }),
      body: t('Hạn xác nhận {deadline}.', { deadline: dmy(state.deadline!) }),
      link: CONFIRM_LINK,
      email: true,
    }));
    return { count: targets.length };
  }

  // Các kỳ đang mở xác nhận của chính nhân viên, kèm số công để đối chiếu.
  async function mine(actor: Actor) {
    const employeeId = employeeIdOf(actor);
    const result = [];
    for (const period of await repo.openedPeriods()) {
      const row = (await people(actor, period)).find((r) => r.employeeId === employeeId);
      if (!row) continue;
      const feedback = await repo.feedbackOf(period.id, employeeId);
      const confirmedAt = (await repo.findConfirmation(period.id, employeeId))?.confirmedAt ?? null;
      result.push({
        period,
        deadline: period.confirmDeadline,
        windowOpen: confirmationOpen(period, today()),
        status: confirmationStatus(Boolean(confirmedAt), feedback.some((f) => f.status === 'OPEN'), passed(period)),
        confirmedAt,
        feedback,
        summary: row,
      });
    }
    return result;
  }

  async function confirm(actor: Actor, periodId: number) {
    const employeeId = employeeIdOf(actor);
    const period = await load(periodId);
    assertWindow(period);
    if ((await repo.feedbackOf(periodId, employeeId)).some((f) => f.status === 'OPEN')) {
      fail('VALIDATION', 'Bạn còn phản hồi chưa được HR xử lý. Chờ HR xử lý xong rồi xác nhận.');
    }
    await repo.insertConfirmation(periodId, employeeId);
    await audit(actor, 'Xác nhận bảng công', 'att.timesheet', periodId, null, { employeeId });
    return (await mine(actor)).find((m) => m.period.id === periodId);
  }

  async function sendFeedback(actor: Actor, periodId: number, input: { dates: string[]; content: string }) {
    const employeeId = employeeIdOf(actor);
    const period = await load(periodId);
    assertWindow(period);
    if (await repo.findConfirmation(periodId, employeeId)) fail('VALIDATION', 'Bạn đã xác nhận bảng công kỳ này.');
    const dates = [...new Set(input.dates)].sort();
    if (dates.some((d) => d < period.startDate || d > period.endDate)) fail('VALIDATION', t('Chỉ chọn ngày trong kỳ {startDate} – {endDate}.', { startDate: dmy(period.startDate), endDate: dmy(period.endDate) }));
    const row = await repo.insertFeedback({ periodId, employeeId, dates, content: input.content });
    await audit(actor, 'Báo sai bảng công', 'att.timesheet', row.id, null, { periodId, dates, content: input.content });
    await notifier.toRole('HR', () => ({
      code: 'NTF-ATT-08',
      title: t('{name} báo sai bảng công kỳ {startDate}', { name: actor.name, startDate: my(period.startDate) }),
      body: `${dates.map(dm).join(', ')}: ${input.content}`,
      link: REVIEW_LINK,
    }));
    return row;
  }

  async function resolve(actor: Actor, feedbackId: number, reply: string) {
    const feedback = (await repo.findFeedback(feedbackId)) ?? notFound('Phản hồi');
    if (feedback.status !== 'OPEN') fail('VALIDATION', 'Phản hồi này đã được xử lý.');
    await repo.resolveFeedback(feedbackId, reply, actor.name);
    await audit(actor, 'Xử lý phản hồi bảng công', 'att.closing', feedbackId, 'OPEN', { reply });
    await notifier.toEmployees([feedback.employeeId], () => ({ code: 'NTF-ATT-09', title: t('HR đã xử lý phản hồi bảng công của bạn'), body: reply, link: CONFIRM_LINK }));
    return repo.findFeedback(feedbackId);
  }

  // Cho bước xem trước chốt kỳ: chỉ cảnh báo, không chặn chốt (quyết định của chủ dự án).
  async function summary(actor: Actor, periodId: number) {
    const { opened, total, counts, openFeedback } = await progress(actor, periodId);
    return { opened, total, counts, openFeedback };
  }

  return { progress, open, remind, mine, confirm, sendFeedback, resolve, summary };
}
