import { z } from 'zod';
import { controller, idParam, parse, reason } from '../../../shared/http.ts';
import { assertCan } from '../../core/index.ts';
import type { ConfirmationService } from '../services/confirmation.service.ts';
import type { PeriodService } from '../services/period.service.ts';

// Kỳ công: xem trước khi chốt, chốt, mở lại.
export function createPeriodController({ periods, confirmations }: { periods: PeriodService; confirmations: ConfirmationService }) {
  return controller({
    async list(req, res) {
      assertCan(req.user, 'att.timesheet');
      res.json(await periods.list());
    },
    async preview(req, res) {
      const id = idParam(req);
      res.json({ ...(await periods.preview(id)), confirmation: await confirmations.summary(req.user, id) });
    },
    async close(req, res) {
      res.json(await periods.close(req.user, idParam(req)));
    },
    async reopen(req, res) {
      res.json(await periods.reopen(req.user, idParam(req), parse(z.object({ reason }), req.body).reason));
    },
  });
}

export type PeriodController = ReturnType<typeof createPeriodController>;
