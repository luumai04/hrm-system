import { t } from '../../../../shared/i18n/index.ts';
import { addDays, today } from '../../../../shared/clock.ts';
import { has } from '../../../core/index.ts';
import { daysCovered, rangeText, requestRow, type RequestGroupStrategy } from '../../models/request-center.ts';
import type { LeaveService } from '../leave.service.ts';

// Đơn vắng mặt (LVO): đơn nghỉ.
export function createAbsenceRequests({ leaves }: { leaves: Pick<LeaveService, 'list'> }): RequestGroupStrategy {
  return {
    group: 'ABSENCE',
    async list(actor) {
      // Đơn có ngày nghỉ cuối trong 365 ngày gần nhất và mọi đơn xin trước.
      const leaveRows = has(actor, 'lvo.leave') ? await leaves.list(actor, { from: addDays(today(), -365) }) : [];
      return [
        ...leaveRows.map(({ request: r, typeName, employeeName }) =>
          requestRow('leave', r, {
            code: r.code,
            title: typeName,
            employeeName,
            dates: daysCovered(r.fromDate, r.toDate),
            when: t('{range}, {n} ngày', { range: rangeText(r.fromDate, r.toDate), n: r.days.toLocaleString('vi-VN', { maximumFractionDigits: 1 }) }),
            reason: r.reason,
          }),
        ),
      ];
    },
  };
}
