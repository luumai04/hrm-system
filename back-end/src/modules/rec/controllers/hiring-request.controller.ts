import { z } from 'zod';
import { controller, dateStr, id, idParam, optionalId, optionalText, parse, reason } from '../../../shared/http.ts';
import type { HiringService } from '../services/hiring.service.ts';
import { criterionSchema } from './schemas.ts';

const requestSchema = z.object({
  departmentId: id,
  positionId: id,
  quantity: z.coerce.number().int().min(1, 'Số lượng từ 1 đến 100.').max(100, 'Số lượng từ 1 đến 100.'),
  reason: z.enum(['REPLACE', 'EXPAND', 'NEW']),
  replacedEmployeeId: optionalId,
  neededBy: dateStr,
  summary: z.string().trim().min(1, 'Vui lòng nhập yêu cầu tóm tắt.').max(2000),
  description: optionalText(10000),
  requirements: optionalText(10000),
  benefits: optionalText(10000),
});

// Nhu cầu tuyển dụng: Trưởng phòng đề xuất kèm JD nháp, HR làm rõ JD và tiêu chí, người tạo xác nhận, rồi người duyệt theo quy trình.
export function createHiringRequestController({ hiring }: { hiring: HiringService }) {
  return controller({
    async list(req, res) {
      res.json(await hiring.listRequests(req.user));
    },
    async detail(req, res) {
      res.json(await hiring.requestDetail(req.user, idParam(req)));
    },
    async create(req, res) {
      res.status(201).json(await hiring.createRequest(req.user, parse(requestSchema, req.body)));
    },
    async update(req, res) {
      res.json(await hiring.updateRequest(req.user, idParam(req), parse(requestSchema, req.body)));
    },
    async approve(req, res) {
      res.json(await hiring.approveRequest(req.user, idParam(req)));
    },
    async reject(req, res) {
      res.json(await hiring.rejectRequest(req.user, idParam(req), parse(z.object({ reason }), req.body).reason));
    },
    async saveCriteria(req, res) {
      res.json(await hiring.saveRequestCriteria(req.user, idParam(req), parse(z.array(criterionSchema), req.body)));
    },
    async clarifyJd(req, res) {
      res.json(await hiring.clarifyRequestJd(req.user, idParam(req)));
    },
    async suggestCriteria(req, res) {
      res.json(await hiring.suggestRequestCriteria(req.user, idParam(req)));
    },
    async submit(req, res) {
      res.json(await hiring.submitRequest(req.user, idParam(req)));
    },
    async giveBack(req, res) {
      res.json(await hiring.returnRequest(req.user, idParam(req), parse(z.object({ reason }), req.body).reason));
    },
    async confirm(req, res) {
      res.json(await hiring.confirmRequest(req.user, idParam(req)));
    },
    async cancel(req, res) {
      res.json(await hiring.cancelRequest(req.user, idParam(req), parse(z.object({ reason: z.string().optional() }), req.body ?? {}).reason));
    },
  });
}

export type HiringRequestController = ReturnType<typeof createHiringRequestController>;
