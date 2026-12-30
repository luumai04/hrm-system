import { z } from 'zod';
import { controller, dateStr, idParam, pageOf, parse, queryOf } from '../../../shared/http.ts';
import { sendFile } from '../../../shared/files.ts';
import { settingsOf, updateSettings } from '../../../shared/settings.ts';
import { assertCan } from '../services/access.ts';
import { AUDIT_GROUP_KEYS, type createAccountService } from '../services/account.service.ts';

const auditFilter = z.object({ from: dateStr.optional(), to: dateStr.optional(), group: z.enum(AUDIT_GROUP_KEYS).optional() });

// Phần dùng chung cho mọi module: cấu hình theo module, nhật ký thao tác, thông báo của tôi, tải file.
export function createSystemController({ accounts }: { accounts: ReturnType<typeof createAccountService> }) {
  return controller({
    // Quyền sửa cấu hình là `<module>.settings`, nên kiểm tra theo module trong URL.
    async settings(req, res) {
      const module = String(req.params.module);
      assertCan(req.user, `${module}.settings`);
      res.json(settingsOf(module));
    },
    async updateSettings(req, res) {
      const module = String(req.params.module);
      assertCan(req.user, `${module}.settings`, 'update');
      res.json(await updateSettings(req.user, module, req.body));
    },
    async audit(req, res) {
      const q = queryOf(req);
      res.json(await accounts.audit({ ...pageOf(q, 50), q: q.q, ...parse(auditFilter, { from: q.from || undefined, to: q.to || undefined, group: q.group || undefined }) }));
    },

    async notifications(req, res) {
      res.json(await accounts.notifications(req.user));
    },
    async readAllNotifications(req, res) {
      await accounts.readAllNotifications(req.user);
      res.json({ ok: true });
    },
    async readNotification(req, res) {
      await accounts.readNotification(req.user, idParam(req));
      res.json({ ok: true });
    },

    // Quyền mở file kiểm tra theo loại file (guardFiles ở index.ts của từng module).
    async file(req, res) {
      await sendFile(req.user, idParam(req), res);
    },
  });
}

export type SystemController = ReturnType<typeof createSystemController>;
