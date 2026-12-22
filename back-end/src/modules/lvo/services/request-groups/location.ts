import { has } from '../../../core/index.ts';
import { daysCovered, rangeText, requestRow, type RequestGroupStrategy } from '../../models/request-center.ts';
import type { OnsiteService } from '../onsite.service.ts';

// Địa điểm làm việc (LVO): Onsite.
export function createLocationRequests({ onsite }: { onsite: Pick<OnsiteService, 'list'> }): RequestGroupStrategy {
  return {
    group: 'LOCATION',
    async list(actor) {
      const trips = has(actor, 'lvo.onsite') ? await onsite.list(actor) : [];
      return [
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
