import { z } from 'zod';
import { controller, extraFields, dateStr, id, optionalId, parse, queryOf, reason } from '../../../shared/http.ts';
import type { ResignationService } from '../services/resignation.service.ts';

const createSchema = z.object({ lastDate: dateStr, reason, requestTypeId: optionalId, extra: extraFields });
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
