import { z } from 'zod';
import { controller, id, parse, queryOf } from '../../../shared/http.ts';
import type { ProposalService } from '../services/proposal.service.ts';

// Câu trả lời theo form của loại đơn; tiêu đề, nội dung là hai trường gắn với tham số của đơn.
const createSchema = z.object({ requestTypeId: id, answers: z.record(z.string(), z.unknown()) });
const listSchema = z.object({ status: z.enum(['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED']).optional() });

// Đơn đề xuất: nhân viên gửi; duyệt, từ chối, hủy ở approval.controller.ts như các đơn khác.
export function createProposalController({ proposals }: { proposals: ProposalService }) {
  return controller({
    async list(req, res) {
      res.json(await proposals.list(req.user, parse(listSchema, queryOf(req))));
    },
    async create(req, res) {
      res.status(201).json(await proposals.create(req.user, parse(createSchema, req.body)));
    },
  });
}

export type ProposalController = ReturnType<typeof createProposalController>;
