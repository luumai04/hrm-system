import { z } from 'zod';
import { controller, id, parse, queryOf } from '../../../shared/http.ts';
import type { HrServiceService } from '../services/hr-service.service.ts';

// Câu trả lời theo form của loại đơn; tiêu đề, nội dung gắn với tham số của đơn.
const createSchema = z.object({ requestTypeId: id, answers: z.record(z.string(), z.unknown()) });
const listSchema = z.object({ status: z.enum(['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED']).optional() });

// Yêu cầu dịch vụ nhân sự: nhân viên gửi; duyệt, từ chối, hủy ở approval.controller.ts như các đơn khác.
export function createHrServiceController({ hrServices }: { hrServices: HrServiceService }) {
  return controller({
    async list(req, res) {
      res.json(await hrServices.list(req.user, parse(listSchema, queryOf(req))));
    },
    async create(req, res) {
      res.status(201).json(await hrServices.create(req.user, parse(createSchema, req.body)));
    },
  });
}

export type HrServiceController = ReturnType<typeof createHrServiceController>;
