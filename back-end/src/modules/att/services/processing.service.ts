import { addDays, dm, nowTime, round2, toMin, today } from '../../../shared/clock.ts';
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

  // ATT mục 6.3, bước 2 và 3. Chạy lại mỗi khi dữ liệu nguồn của ngày thay đổi.
  async function processDay(employeeId: number, date: string) {
    const shifts = await schedule.effectiveShifts(employeeId, date);
    const dayType = await calendar.dayType(date);
    const raw = await punches.punchesOfDay(employeeId, date);
    const dayPunches = dedupePunches(raw, setting('att.dedupe_minutes'));
    const absences = await absence.absencesOn(employeeId, date);
    const onsite = await absence.hasOnsite(employeeId, date);
    const partTime = (await core.employee(employeeId))?.workType === 'PART_TIME';
    const context = { holiday: dayType === 'HOLIDAY', partTime, absences, onsite, deductByMinutes: setting<boolean>('att.deduct_minutes') };
    const excuses = await lateEarly.approvedOfDay(employeeId, date);
    const excused = (shiftId: number, kind: 'LATE' | 'EARLY') => excuses.filter((x) => x.shiftId === shiftId && x.kind === kind).reduce((sum, x) => sum + x.minutes, 0);

    for (const shift of shifts) {
      const evaluation = evaluateShift(shift, dayPunches, { ...context, excused: { late: excused(shift.id, 'LATE'), early: excused(shift.id, 'EARLY') } });
      await punches.upsertResult({ ...evaluation, employeeId, date, shiftId: shift.id, final: isFinal(date, shift) });
    }
    if (shifts.length) await punches.deleteStaleResults(employeeId, date, shifts.map((s) => s.id));
    else await punches.deleteResultsOfDay(employeeId, date);

    const approved = await requests.approvedOtOfDay(employeeId, date);
    const strategy = OT_STRATEGIES[setting<boolean>('att.ot_pre_approval') ? 'PRE_APPROVED' : 'PRESENCE'];
    const actuals = strategy({ punches: dayPunches, shifts, approved, roundStep: setting('att.ot_round'), minMinutes: setting('att.ot_min') });
    await punches.replaceOtActuals(employeeId, date, actuals.map((a) => ({ ...a, otType: otTypeOf(dayType) })));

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
  async function finalizeDue() {
    const yesterday = addDays(today(), -1);
    const pending = await punches.notFinalBetween(yesterday, today());
    const missing = await punches.scheduledWithoutResult(today());
    for (const { employeeId, date } of [...pending, ...missing]) await processDay(employeeId, date);
    for (const row of await punches.unnotifiedAttention()) {
      await notifier.toEmployees([row.employeeId], {
        code: 'NTF-ATT-03',
        title: `Công ngày ${dm(row.date)} cần kiểm tra`,
        body: 'Ca của bạn đang thiếu chấm công hoặc vắng mặt. Nếu có sai sót, hãy tạo yêu cầu điều chỉnh.',
        link: '/cham-cong/cua-toi',
      });
      await punches.markNotified(row.id);
    }
  }

  return { processDay, processDays, finalizeDue };
}
