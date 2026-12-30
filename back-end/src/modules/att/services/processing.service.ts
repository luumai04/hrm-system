import { t } from '../../../shared/i18n/index.ts';
import { dm, nowTime, round2, toMin, today } from '../../../shared/clock.ts';
import type { Notifier } from '../../../shared/notifier.ts';
import { setting } from '../../../shared/settings.ts';
import type { CalendarService } from './calendar.service.ts';
import * as periods from '../models/period.repo.ts';
import type { CoreApi } from '../../core/index.ts';
import { dedupePunches, evaluateShift, OT_STRATEGIES, otTypeOf, shiftCount, windowOf } from '../models/policy.ts';
import type { AbsencePort } from '../ports.ts';
import * as punches from '../models/punch.repo.ts';
import * as lateEarly from '../models/late-early.repo.ts';
import * as requests from '../models/request.repo.ts';
import * as schedule from '../models/schedule.repo.ts';
import type { Shift } from '../models/schema.ts';

export type ProcessingService = ReturnType<typeof createProcessingService>;

interface Deps {
  core: CoreApi;
  absence: AbsencePort;
  calendar: CalendarService;
  notifier: Notifier;
}

export function createProcessingService({ core, absence, calendar, notifier }: Deps) {
  const isFinal = (date: string, shift: Shift) => date < today() || (date === today() && toMin(nowTime()) > windowOf(shift).to);

  // Đánh giá các ca trong ngày. credit: phút OT làm bù cho ngày này, trừ vào phút đi muộn trước rồi về sớm, lần lượt từng ca.
  async function evaluateDay(employeeId: number, date: string, credit: number) {
    const shifts = await schedule.effectiveShifts(employeeId, date);
    const dayType = await calendar.dayType(date);
    const dayPunches = dedupePunches(await punches.punchesOfDay(employeeId, date), setting('att.dedupe_minutes'));
    const absences = await absence.absencesOn(employeeId, date);
    const onsite = await absence.hasOnsite(employeeId, date);
    const partTime = (await core.employee(employeeId))?.workType === 'PART_TIME';
    const context = { holiday: dayType === 'HOLIDAY', suspended: await core.isSuspended(employeeId, date), partTime, absences, onsite, deductByMinutes: setting<boolean>('att.deduct_minutes') };
    const excuses = await lateEarly.approvedOfDay(employeeId, date);
    const excused = (shiftId: number, kind: 'LATE' | 'EARLY') => excuses.filter((x) => x.shiftId === shiftId && x.kind === kind).reduce((sum, x) => sum + x.minutes, 0);

    const evaluations = shifts.map((shift) => {
      const covered = { late: excused(shift.id, 'LATE'), early: excused(shift.id, 'EARLY') };
      let evaluation = evaluateShift(shift, dayPunches, { ...context, excused: covered });
      for (const [kind, minutes] of [['late', 'lateMinutes'], ['early', 'earlyMinutes']] as const) {
        const used = Math.min(credit, evaluation[minutes]);
        if (!used) continue;
        credit -= used;
        covered[kind] += used;
        evaluation = evaluateShift(shift, dayPunches, { ...context, excused: covered });
      }
      return { shift, evaluation };
    });
    return { shifts, dayType, dayPunches, partTime, evaluations };
  }

  // Phút đi muộn, về sớm của một ngày khi chưa có OT làm bù.
  const lateEarlyMinutes = async (employeeId: number, date: string) =>
    (await evaluateDay(employeeId, date, 0)).evaluations.reduce((sum, { evaluation }) => sum + evaluation.lateMinutes + evaluation.earlyMinutes, 0);

  // ATT mục 6.3, bước 2 và 3. Chạy lại mỗi khi dữ liệu nguồn của ngày thay đổi.
  // cascade: tính lại cả ngày làm thêm bù cho ngày này và ngày được bù; lượt tính lại đó không lan tiếp.
  async function processDay(employeeId: number, date: string, cascade = true) {
    if (cascade) for (const otDate of await requests.otDatesForMakeup(employeeId, date)) if (otDate !== date) await processDay(employeeId, otDate, false);

    const { shifts, dayType, dayPunches } = await evaluateDay(employeeId, date, 0);
    const approved = await requests.approvedOtOfDay(employeeId, date);
    const strategy = OT_STRATEGIES[setting<boolean>('att.ot_pre_approval') ? 'PRE_APPROVED' : 'PRESENCE'];
    // Ngày lễ công đã tính đủ mà không cần chấm, nên giờ đi làm trong ca cũng là làm thêm (chủ dự án chốt 30/12/2026).
    const gross = strategy({ punches: dayPunches, shifts: dayType === 'HOLIDAY' ? [] : shifts, approved, roundStep: setting('att.ot_round'), minMinutes: setting('att.ot_min') });
    // OT làm bù: phần bù không quá số phút đi muộn, về sớm còn lại của ngày được bù; phần còn lại mới tính OT.
    const left = new Map<string, number>();
    const actuals = [];
    for (const a of gross) {
      const target = approved.find((r) => r.id === a.requestId)?.makeupDate;
      let makeupMinutes = 0;
      if (target) {
        if (!left.has(target)) {
          const others = (await requests.makeupCredits(employeeId, target)).filter((c) => c.date !== date).reduce((sum, c) => sum + c.minutes, 0);
          left.set(target, Math.max(0, (await lateEarlyMinutes(employeeId, target)) - others));
        }
        makeupMinutes = Math.min(a.minutes, left.get(target)!);
        left.set(target, left.get(target)! - makeupMinutes);
      }
      actuals.push({ ...a, minutes: a.minutes - makeupMinutes, makeupMinutes, otType: otTypeOf(dayType) });
    }
    await punches.replaceOtActuals(employeeId, date, actuals);

    const credit = (await requests.makeupCredits(employeeId, date)).reduce((sum, c) => sum + c.minutes, 0);
    const { evaluations, partTime } = await evaluateDay(employeeId, date, credit);
    for (const { shift, evaluation } of evaluations) await punches.upsertResult({ ...evaluation, employeeId, date, shiftId: shift.id, final: isFinal(date, shift) });
    if (shifts.length) await punches.deleteStaleResults(employeeId, date, shifts.map((s) => s.id));
    else await punches.deleteResultsOfDay(employeeId, date);
    if (cascade) for (const target of left.keys()) if (target !== date) await processDay(employeeId, target, false);

    // BR-ATT-18: giá trị hệ thống đổi thì giữ số sửa tay và gắn cờ cần xem lại.
    const results = (await punches.resultsOfDay(employeeId, date)).map((r) => r.result);
    const systemValues = {
      WORK: partTime ? shiftCount(results) : round2(results.reduce((sum, r) => sum + r.workValue, 0)),
      OT: round2(actuals.reduce((sum, a) => sum + a.minutes, 0) / 60),
    };
    if ((await periods.editsOfDay(employeeId, date)).some((e) => e.systemValue !== systemValues[e.field])) await periods.flagEdits(employeeId, date);
  }

  async function processDays(employeeId: number, dates: string[]) {
    for (const date of dates) if (date <= today()) await processDay(employeeId, date);
  }

  // ATT mục 6.3, bước 4: hết cửa sổ chấm công thì kết quả chốt, báo nếu thiếu công.
  // Quét mọi ngày của kỳ chưa chốt, vì máy chủ có thể đã tắt nhiều ngày liền.
  async function finalizeDue() {
    const pending = await punches.notFinalUntil(today());
    const missing = await punches.scheduledWithoutResult(today());
    for (const { employeeId, date } of [...pending, ...missing]) await processDay(employeeId, date);
    for (const row of await punches.unnotifiedAttentionDays()) {
      if (!row.alreadyNotified) await notifier.toEmployees([row.employeeId], () => ({
        code: 'NTF-ATT-03',
        title: t('Công ngày {date} cần kiểm tra', { date: dm(row.date) }),
        body: t('Ca của bạn đang thiếu chấm công hoặc vắng mặt. Nếu có sai sót, hãy tạo yêu cầu điều chỉnh.'),
        link: '/cham-cong/cua-toi',
      }));
      await punches.markDayNotified(row.employeeId, row.date);
    }
  }

  return { processDay, processDays, finalizeDue, lateEarlyMinutes };
}
