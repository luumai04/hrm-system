import { z } from 'zod';
import { controller, extraFields, optionalId, parse, queryOf } from '../../../shared/http.ts';
import type { ProposalService } from '../services/proposal.service.ts';

const createSchema = z.object({
  title: z.string().trim().min(1, 'Vui lòng nhập tiêu đề.').max(150, 'Tiêu đề tối đa 150 ký tự.'),
  reason: z.string().trim().min(1, 'Vui lòng nhập nội dung.').max(2000, 'Nội dung tối đa 2000 ký tự.'),
  requestTypeId: optionalId,
  extra: extraFields,
});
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
