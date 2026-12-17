import { z } from 'zod';
import { controller, dateStr, extraFields, id, optionalId, parse, queryOf, reason } from '../../../shared/http.ts';
import type { RequestStatus } from '../../core/index.ts';
import type { LateEarlyService } from '../services/late-early.service.ts';
import { rangeFrom } from './range.ts';

const lateEarlySchema = z.object({
  date: dateStr,
  shiftId: id,
  kind: z.enum(['LATE', 'EARLY']),
  minutes: z.coerce.number().int('Số phút là số nguyên.'),
  reason,
  requestTypeId: optionalId,
  extra: extraFields,
});

// Đơn đi muộn, về sớm. Duyệt nằm ở approval.controller.ts như các yêu cầu khác của ATT.
export function createLateEarlyController({ lateEarly }: { lateEarly: LateEarlyService }) {
  return controller({
    async list(req, res) {
      const q = queryOf(req);
      const { from, to } = rangeFrom(q);
      res.json(await lateEarly.list(req.user, from, to, q.status as RequestStatus | undefined));
    },
    async create(req, res) {
      res.status(201).json(await lateEarly.create(req.user, parse(lateEarlySchema, req.body)));
    },
  });
}

export type LateEarlyController = ReturnType<typeof createLateEarlyController>;
