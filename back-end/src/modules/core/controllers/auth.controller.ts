import { z } from 'zod';
import type { Actor } from '../../../shared/actor.ts';
import { fail } from '../../../shared/errors.ts';
import { LANGUAGES } from '../../../shared/i18n/index.ts';
import { controller, parse } from '../../../shared/http.ts';
import { setting } from '../../../shared/settings.ts';
import type { PunchProfilePort } from '../ports.ts';
import type { AuthService } from '../services/auth.service.ts';
import type { createOrgService } from '../services/org.service.ts';

const COOKIE = 'hrm_session';
const cookieOptions = { httpOnly: true, sameSite: 'lax', path: '/' } as const;

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().min(1, 'Vui lòng nhập email.'),
  password: z.string().min(1, 'Vui lòng nhập mật khẩu.'),
});
const changePasswordSchema = z.object({ oldPassword: z.string(), newPassword: z.string() });
const forgotSchema = z.object({ email: z.string().trim().toLowerCase() });
const languageSchema = z.object({ language: z.enum(LANGUAGES, 'Ngôn ngữ không hợp lệ.') });
const resetSchema = z.object({ token: z.string(), newPassword: z.string() });

interface Deps {
  auth: AuthService;
  org: ReturnType<typeof createOrgService>;
  punching: PunchProfilePort;
}

// Đăng nhập, phiên, mật khẩu. /api/auth không đòi đăng nhập trước.
export function createAuthController({ auth, org, punching }: Deps) {
  async function meView(user: Actor) {
    const company = await org.company();
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      employeeId: user.employeeId,
      roles: user.roles,
      perms: user.perms,
      mustChangePassword: user.mustChangePassword,
      language: user.language,
      company: { name: company.name, logoFileId: company.logoFileId },
      // Menu Chấm công, tab Import file ẩn hiện theo cách thu thập chấm công Admin đã chọn.
      attendanceMode: setting<'SYSTEM' | 'DEVICE'>('core.attendance_mode'),
      // Mục Chấm công hiện theo từng người; người luôn chấm Online không cần đơn Làm việc từ xa.
      punch: user.employeeId ? await punching.profile(user.employeeId) : { app: false, alwaysOnline: false, otMakeup: false },
    };
  }

  return controller({
    async login(req, res) {
      const body = parse(loginSchema, req.body);
      const { token, actor } = await auth.login(body.email, body.password, req.ip ?? null);
      res.cookie(COOKIE, token, cookieOptions).json(await meView(actor));
    },
    async logout(req, res) {
      if (req.sessionHash) await auth.logout(req.sessionHash);
      res.clearCookie(COOKIE, cookieOptions).json({ ok: true });
    },
    async me(req, res) {
      res.json(req.user ? await meView(req.user) : null);
    },
    async changePassword(req, res) {
      if (!req.user) fail('UNAUTHENTICATED', 'Bạn chưa đăng nhập.', 401);
      const body = parse(changePasswordSchema, req.body);
      await auth.changePassword(req.user, req.sessionHash, body.oldPassword, body.newPassword);
      res.json({ ok: true });
    },
    async setLanguage(req, res) {
      if (!req.user) fail('UNAUTHENTICATED', 'Bạn chưa đăng nhập.', 401);
      await auth.setLanguage(req.user, parse(languageSchema, req.body).language);
      res.json({ ok: true });
    },
    async forgotPassword(req, res) {
      await auth.forgotPassword(parse(forgotSchema, req.body).email);
      res.json({ ok: true });
    },
    async resetPassword(req, res) {
      const body = parse(resetSchema, req.body);
      await auth.resetPassword(body.token, body.newPassword);
      res.json({ ok: true });
    },
  });
}

export type AuthController = ReturnType<typeof createAuthController>;
