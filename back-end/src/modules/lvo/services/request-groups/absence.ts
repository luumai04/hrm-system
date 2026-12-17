import { addDays, today } from '../../../../shared/clock.ts';
import { has } from '../../../core/index.ts';
import { daysCovered, rangeText, requestRow, type RequestGroupStrategy } from '../../models/request-center.ts';
import type { LeaveService } from '../leave.service.ts';
import type { OnsiteService } from '../onsite.service.ts';

// Đơn vắng mặt (LVO): nghỉ và Onsite.
export function createAbsenceRequests({ leaves, onsite }: { leaves: Pick<LeaveService, 'list'>; onsite: Pick<OnsiteService, 'list'> }): RequestGroupStrategy {
  return {
    group: 'ABSENCE',
    async list(actor) {
      // Đơn có ngày nghỉ cuối trong 365 ngày gần nhất và mọi đơn xin trước.
      const leaveRows = has(actor, 'lvo.leave') ? await leaves.list(actor, { from: addDays(today(), -365) }) : [];
      const trips = has(actor, 'lvo.onsite') ? await onsite.list(actor) : [];
      return [
        ...leaveRows.map(({ request: r, typeName, employeeName }) =>
          requestRow('leave', '/lvo/leave', r, {
            code: r.code,
            title: typeName,
            employeeName,
            dates: daysCovered(r.fromDate, r.toDate),
            when: `${rangeText(r.fromDate, r.toDate)}, ${r.days.toLocaleString('vi-VN', { maximumFractionDigits: 1 })} ngày`,
            reason: r.reason,
          }),
        ),
        ...trips.map(({ onsite: r, employeeName, locationName }) =>
          requestRow('onsite', '/lvo/onsite', r, {
            code: r.code,
            title: `Onsite: ${r.title}`,
            employeeName,
            dates: daysCovered(r.fromDate, r.toDate),
            when: `${rangeText(r.fromDate, r.toDate)}, ${locationName}`,
            reason: r.purpose,
          }),
        ),
      ];
    },
  };
}
