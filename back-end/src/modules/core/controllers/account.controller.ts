import { z } from 'zod';
import { controller, id, idParam, pageOf, parse, queryOf } from '../../../shared/http.ts';
import type { AccountStatus } from '../models/schema.ts';
import type { createAccountService } from '../services/account.service.ts';

const createSchema = z.object({ employeeId: id, roleIds: z.array(id) });
const rolesSchema = z.object({ roleIds: z.array(id) });

// Tài khoản đăng nhập: tạo, cấp lại mật khẩu, khóa, gán vai trò.
export function createAccountController({ accounts }: { accounts: ReturnType<typeof createAccountService> }) {
  return controller({
    async list(req, res) {
      const q = queryOf(req);
      res.json(await accounts.list({ ...pageOf(q), q: q.q, status: q.status as AccountStatus | undefined }));
    },
    async create(req, res) {
      res.status(201).json(await accounts.create(req.user, parse(createSchema, req.body)));
    },
    async resetPassword(req, res) {
      res.json(await accounts.resetPassword(req.user, idParam(req)));
    },
    async lock(req, res) {
      await accounts.setLock(req.user, idParam(req), true);
      res.json({ ok: true });
    },
    async unlock(req, res) {
      await accounts.setLock(req.user, idParam(req), false);
      res.json({ ok: true });
    },
    async setRoles(req, res) {
      await accounts.setRoles(req.user, idParam(req), parse(rolesSchema, req.body).roleIds);
      res.json({ ok: true });
    },
  });
}

export type AccountController = ReturnType<typeof createAccountController>;
