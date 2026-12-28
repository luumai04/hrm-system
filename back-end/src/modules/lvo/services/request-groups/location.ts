import { t } from '../../../../shared/i18n/index.ts';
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
          requestRow('onsite', r, {
            code: r.code,
            title: t('Công tác: {title}', { title: r.title }),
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
