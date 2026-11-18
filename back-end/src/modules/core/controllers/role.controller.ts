import { z } from 'zod';
import { controller, idParam, optionalId, optionalText, parse } from '../../../shared/http.ts';
import { assertCan, has } from '../services/access.ts';
import type { createAccountService } from '../services/account.service.ts';

const roleSchema = z.object({
  name: z.string().trim().min(1, 'Vui lòng nhập tên vai trò.').max(50),
  description: optionalText(255),
  copyFromId: optionalId,
});

const permissionsSchema = z.array(
  z.object({
    key: z.string(),
    view: z.boolean(),
    create: z.boolean(),
    update: z.boolean(),
    delete: z.boolean(),
    approve: z.boolean(),
    scope: z.enum(['SELF', 'TEAM', 'DEPT', 'ALL']),
  }),
);

// Vai trò và ma trận phân quyền.
export function createRoleController({ accounts }: { accounts: ReturnType<typeof createAccountService> }) {
  return controller({
    async functions(_req, res) {
      res.json(accounts.functions());
    },
    // HR cần danh sách vai trò khi tạo tài khoản dù không quản lý vai trò.
    async list(req, res) {
      if (!has(req.user, 'core.account')) assertCan(req.user, 'core.role');
      res.json(await accounts.listRoles());
    },
    async create(req, res) {
      res.status(201).json(await accounts.createRole(req.user, parse(roleSchema, req.body)));
    },
    async update(req, res) {
      res.json(await accounts.updateRole(req.user, idParam(req), parse(roleSchema, req.body)));
    },
    async remove(req, res) {
      await accounts.deleteRole(req.user, idParam(req));
      res.json({ ok: true });
    },
    async permissions(req, res) {
      res.json(await accounts.permissions(idParam(req)));
    },
    async setPermissions(req, res) {
      res.json(await accounts.setPermissions(req.user, idParam(req), parse(permissionsSchema, req.body)));
    },
  });
}

export type RoleController = ReturnType<typeof createRoleController>;
