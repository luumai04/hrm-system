import { z } from 'zod';
import { controller, dateStr, id, idParam, noteSchema, parse, queryOf, reason } from '../../../shared/http.ts';
import type { ResignationService } from '../services/resignation.service.ts';

const createSchema = z.object({ lastDate: dateStr, reason });
const listSchema = z.object({ employeeId: id.optional(), status: z.enum(['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED', 'EXPIRED', 'COMPLETED']).optional() });
const decisionSchema = z.object({ reason: z.string().trim().max(500).optional() });

// Đơn xin nghỉ việc: nhân viên gửi, các cấp duyệt theo quy trình ở Thiết lập duyệt.
export function createResignationController({ resignations }: { resignations: ResignationService }) {
  return controller({
    async list(req, res) {
      res.json(await resignations.list(req.user, parse(listSchema, queryOf(req))));
    },
    async create(req, res) {
      res.status(201).json(await resignations.create(req.user, parse(createSchema, req.body)));
    },
    async approve(req, res) {
      res.json(await resignations.approve(req.user, idParam(req)));
    },
    async reject(req, res) {
      res.json(await resignations.reject(req.user, idParam(req), parse(decisionSchema, req.body).reason ?? ''));
    },
    async cancel(req, res) {
      res.json(await resignations.cancel(req.user, idParam(req), parse(decisionSchema, req.body ?? {}).reason ?? null));
    },
    async requestInfo(req, res) {
      res.json(await resignations.requestInfo(req.user, idParam(req), parse(noteSchema, req.body).note));
    },
    async supplement(req, res) {
      res.json(await resignations.supplement(req.user, idParam(req), parse(noteSchema, req.body).note));
    },
    async trail(req, res) {
      res.json(await resignations.trail(req.user, idParam(req)));
    },
  });
}

export type ResignationController = ReturnType<typeof createResignationController>;
