import { z } from 'zod';
import { today } from '../../../shared/clock.ts';
import { controller, id, parse, queryOf, reason, type Query } from '../../../shared/http.ts';
import { employeeIdOf } from '../../core/index.ts';
import type { BalanceService } from '../services/balance.service.ts';

const adjustSchema = z.object({
  employeeId: id,
  year: z.coerce.number().int(),
  delta: z.coerce.number().multipleOf(0.5, 'Số ngày điều chỉnh theo bước 0,5.'),
  reason,
});

const yearOf = (query: Query) => Number(query.year) || Number(today().slice(0, 4));

// Quỹ phép: số dư của một người, toàn bộ, sổ phép, HR điều chỉnh.
export function createBalanceController({ balance }: { balance: BalanceService }) {
  return controller({
    async mine(req, res) {
      const q = queryOf(req);
      res.json(await balance.myBalance(req.user, Number(q.employeeId) || employeeIdOf(req.user), yearOf(q)));
    },
    async listAll(req, res) {
      res.json(await balance.listAll(req.user, yearOf(queryOf(req))));
    },
    async ledger(req, res) {
      const q = queryOf(req);
      res.json(await balance.ledger(req.user, Number(q.employeeId) || req.user.employeeId!, yearOf(q)));
    },
    async adjust(req, res) {
      res.json(await balance.adjust(req.user, parse(adjustSchema, req.body)));
    },
  });
}

export type BalanceController = ReturnType<typeof createBalanceController>;
