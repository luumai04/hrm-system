import { t } from '../../../../shared/i18n/index.ts';
import { addDays, dm, dmy, today } from '../../../../shared/clock.ts';
import type { AttApi } from '../../../att/index.ts';
import { has } from '../../../core/index.ts';
import { requestRow, type RequestGroupStrategy } from '../../models/request-center.ts';

// Đơn sửa công (ATT): điều chỉnh chấm công, đổi ca, OT, đi muộn về sớm.
export function createAttendanceRequests(lists: AttApi['requestLists']): RequestGroupStrategy {
  return {
    group: 'ATTENDANCE',
    async list(actor) {
      // Như đơn nghỉ: 365 ngày gần nhất và mọi đơn đặt trước, để đơn cuối năm không mất khi sang năm mới.
      const from = addDays(today(), -365);
      const adjustments = has(actor, 'att.adjustment') ? await lists.adjustments(actor, from) : [];
      const changes = has(actor, 'att.shift_change') ? await lists.shiftChanges(actor) : [];
      const ot = has(actor, 'att.ot') ? await lists.ot(actor, addDays(today(), -120)) : [];
      const lateEarly = has(actor, 'att.late_early') ? await lists.lateEarly(actor, from) : [];
      return [
        ...adjustments.map(({ request: r, employeeName, shiftCode }) =>
          requestRow('adjustment', r, {
            code: r.code,
            title: t('Điều chỉnh chấm công'),
            employeeName,
            dates: [r.date],
            when: t('{date}, ca {shiftCode}: vào {checkIn}, ra {checkOut}', { date: dmy(r.date), shiftCode, checkIn: r.checkIn ?? '–', checkOut: r.checkOut ?? '–' }),
            reason: r.reason,
          }),
        ),
        ...changes.map(({ request: r, employeeName, dates }) =>
          requestRow('shift-change', r, { code: r.code, title: t('Đổi ca'), employeeName, dates, when: dates.map(dm).join(', '), reason: r.reason }),
        ),
        ...ot.map(({ request: r, employeeName }) =>
          requestRow('ot', r, { code: r.code, title: t('Làm thêm giờ'), employeeName, dates: [r.date], when: `${dmy(r.date)}, ${r.startTime}–${r.endTime}${r.makeupDate ? t(', làm bù cho ngày {makeupDate}', { makeupDate: dmy(r.makeupDate) }) : ''}`, reason: r.reason }),
        ),
        ...lateEarly.map(({ request: r, employeeName, shiftCode }) =>
          requestRow('late-early', r, {
            code: r.code,
            title: t('{kind} {n} phút', { kind: r.kind === 'LATE' ? t('Đi muộn') : t('Về sớm'), n: r.minutes }),
            summary: t('{kind} {n} phút', { kind: r.kind === 'LATE' ? t('Đi muộn') : t('Về sớm'), n: r.minutes }),
            employeeName,
            dates: [r.date],
            when: t('{date}, ca {shiftCode}', { date: dmy(r.date), shiftCode }),
            reason: r.reason,
          }),
        ),
      ];
    },
  };
}
