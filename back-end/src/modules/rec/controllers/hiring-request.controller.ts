import { z } from 'zod';
import { controller, dateStr, id, idParam, optionalId, parse, reason } from '../../../shared/http.ts';
import type { HiringService } from '../services/hiring.service.ts';

const requestSchema = z.object({
  departmentId: id,
  positionId: id,
  quantity: z.coerce.number().int().min(1, 'Số lượng từ 1 đến 100.').max(100, 'Số lượng từ 1 đến 100.'),
  reason: z.enum(['REPLACE', 'EXPAND', 'NEW']),
  replacedEmployeeId: optionalId,
  neededBy: dateStr,
  summary: z.string().trim().min(1, 'Vui lòng nhập yêu cầu tóm tắt.').max(2000),
});

// Nhu cầu tuyển dụng: quản lý đề xuất, HR / Ban giám đốc duyệt.
export function createHiringRequestController({ hiring }: { hiring: HiringService }) {
  return controller({
    async list(req, res) {
      res.json(await hiring.listRequests(req.user));
    },
    async create(req, res) {
      res.status(201).json(await hiring.createRequest(req.user, parse(requestSchema, req.body)));
    },
    async update(req, res) {
      res.json(await hiring.updateRequest(req.user, idParam(req), parse(requestSchema, req.body)));
    },
    async approve(req, res) {
      res.json(await hiring.decideRequest(req.user, idParam(req), 'APPROVE'));
    },
    async reject(req, res) {
      res.json(await hiring.decideRequest(req.user, idParam(req), 'REJECT', parse(z.object({ reason }), req.body).reason));
    },
    async cancel(req, res) {
      res.json(await hiring.cancelRequest(req.user, idParam(req), parse(z.object({ reason: z.string().optional() }), req.body ?? {}).reason));
    },
  });
}

export type HiringRequestController = ReturnType<typeof createHiringRequestController>;
