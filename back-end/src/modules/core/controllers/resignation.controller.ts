import { z } from 'zod';
import { controller, id, parse, queryOf } from '../../../shared/http.ts';
import type { ResignationService } from '../services/resignation.service.ts';

// Câu trả lời theo form của loại đơn; ngày nghỉ việc dự kiến và lý do là hai trường gắn với tham số của đơn.
const createSchema = z.object({ requestTypeId: id, answers: z.record(z.string(), z.unknown()) });
const listSchema = z.object({ employeeId: id.optional(), status: z.enum(['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED', 'EXPIRED', 'COMPLETED']).optional() });

// Đơn xin nghỉ việc: nhân viên gửi; duyệt, từ chối, hủy ở approval.controller.ts như các đơn khác.
export function createResignationController({ resignations }: { resignations: ResignationService }) {
  return controller({
    async list(req, res) {
      res.json(await resignations.list(req.user, parse(listSchema, queryOf(req))));
    },
    async create(req, res) {
      res.status(201).json(await resignations.create(req.user, parse(createSchema, req.body)));
    },
  });
}

export type ResignationController = ReturnType<typeof createResignationController>;
