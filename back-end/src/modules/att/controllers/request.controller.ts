import { z } from 'zod';
import { controller, dateStr, id, optionalId, parse, queryOf, reason, timeStr } from '../../../shared/http.ts';
import type { RequestStatus } from '../../core/index.ts';
import type { AdjustmentService } from '../services/adjustment.service.ts';
import type { OtService } from '../services/ot.service.ts';
import type { ShiftChangeService } from '../services/shift-change.service.ts';
import { rangeFrom } from './range.ts';

// Đơn đổi ca gửi theo câu trả lời của form loại đơn.
const shiftChangeSchema = z.object({ requestTypeId: id, answers: z.record(z.string(), z.unknown()) });

// Đơn điều chỉnh gửi theo câu trả lời của form loại đơn; HR điều chỉnh trực tiếp thì gửi thẳng từng giá trị.
const adjustmentSchema = z.object({ requestTypeId: id, answers: z.record(z.string(), z.unknown()) });
const directAdjustmentSchema = z.object({
  employeeId: id,
  date: dateStr,
  shiftId: id,
  kind: z.enum(['IN', 'OUT', 'BOTH']),
  checkIn: timeStr.nullish().or(z.literal('')).transform((v) => v || null),
  checkOut: timeStr.nullish().or(z.literal('')).transform((v) => v || null),
  reason,
});

// Đơn OT gửi theo câu trả lời của form loại đơn.
const otSchema = z.object({ requestTypeId: id, answers: z.record(z.string(), z.unknown()) });

interface Deps {
  shiftChanges: ShiftChangeService;
  adjustments: AdjustmentService;
  ot: OtService;
}

// Ba loại yêu cầu của ATT: đổi ca, điều chỉnh chấm công, OT. Duyệt nằm ở approval.controller.ts.
export function createRequestController({ shiftChanges, adjustments, ot }: Deps) {
  return controller({
    async listShiftChanges(req, res) {
      res.json(await shiftChanges.list(req.user, queryOf(req).status as RequestStatus | undefined));
    },
    async createShiftChange(req, res) {
      res.status(201).json(await shiftChanges.create(req.user, parse(shiftChangeSchema, req.body)));
    },

    async listAdjustments(req, res) {
      const q = queryOf(req);
      const { from, to } = rangeFrom(q);
      res.json(await adjustments.list(req.user, from, to, q.status as RequestStatus | undefined));
    },
    async createAdjustment(req, res) {
      res.status(201).json(await adjustments.create(req.user, parse(adjustmentSchema, req.body)));
    },
    // HR sửa thẳng chấm công cho nhân viên, không qua duyệt.
    async createDirectAdjustment(req, res) {
      const { employeeId, ...input } = parse(directAdjustmentSchema, req.body);
      res.status(201).json(await adjustments.createDirect(req.user, employeeId, input));
    },

    async listOt(req, res) {
      const q = queryOf(req);
      const { from, to } = rangeFrom(q);
      res.json(await ot.list(req.user, from, to, q.status as RequestStatus | undefined));
    },
    async createOt(req, res) {
      res.status(201).json(await ot.create(req.user, parse(otSchema, req.body)));
    },
  });
}

export type RequestController = ReturnType<typeof createRequestController>;
