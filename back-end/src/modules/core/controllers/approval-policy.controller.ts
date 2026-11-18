import { z } from 'zod';
import { controller, parse } from '../../../shared/http.ts';
import type { ApprovalType } from '../models/schema.ts';
import { APPROVAL_TYPES, listPolicies, savePolicy } from '../services/approval.ts';

const typeSchema = z.enum(Object.keys(APPROVAL_TYPES) as [ApprovalType, ...ApprovalType[]]);
const stepsSchema = z
  .array(z.object({ kind: z.enum(['MANAGER', 'HEAD', 'HR', 'BOARD', 'EMPLOYEE']), employeeId: z.coerce.number().int().positive().nullish() }))
  .min(1, 'Quy trình duyệt có từ 1 đến 5 cấp.')
  .max(5, 'Quy trình duyệt có từ 1 đến 5 cấp.');

// Thiết lập chuỗi duyệt cho từng loại đơn.
export function createApprovalPolicyController() {
  return controller({
    async list(_req, res) {
      res.json(await listPolicies());
    },
    async save(req, res) {
      res.json(await savePolicy(req.user, parse(typeSchema, req.params.type), parse(stepsSchema, req.body)));
    },
  });
}

export type ApprovalPolicyController = ReturnType<typeof createApprovalPolicyController>;
