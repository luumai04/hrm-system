import { z } from 'zod';
import { blankToNull, controller, dateStr, id, idParam, optionalText, parse, reason } from '../../../shared/http.ts';
import type { ContractService } from '../services/contract.service.ts';

const contractSchema = z.object({
  employeeId: id,
  number: z.string().trim().min(1, 'Vui lòng nhập số hợp đồng.').max(50, 'Số hợp đồng tối đa 50 ký tự.'),
  type: z.enum(['PROBATION', 'FIXED_TERM', 'INDEFINITE'], { error: 'Vui lòng chọn loại hợp đồng.' }),
  signedDate: dateStr,
  startDate: dateStr,
  endDate: blankToNull(dateStr),
  note: optionalText(500),
  limitReason: optionalText(500),
});

const terminateSchema = z.object({ date: dateStr, reason });

// Hợp đồng lao động; file hợp đồng gửi kèm dạng multipart.
export function createContractController({ contracts }: { contracts: ContractService }) {
  return controller({
    async list(req, res) {
      res.json(await contracts.list(req.user));
    },
    async ofEmployee(req, res) {
      res.json(await contracts.ofEmployee(req.user, idParam(req)));
    },
    async create(req, res) {
      res.status(201).json(await contracts.create(req.user, parse(contractSchema, req.body), req.file));
    },
    async update(req, res) {
      res.json(await contracts.update(req.user, idParam(req), parse(contractSchema, req.body), req.file));
    },
    async terminate(req, res) {
      res.json(await contracts.terminate(req.user, idParam(req), parse(terminateSchema, req.body)));
    },
    async remove(req, res) {
      await contracts.remove(req.user, idParam(req));
      res.json({ ok: true });
    },
  });
}

export type ContractController = ReturnType<typeof createContractController>;
