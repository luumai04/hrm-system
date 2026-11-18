import type { NextFunction, Request, Response } from 'express';
import type { Action } from '../../../shared/actor.ts';
import { fail, forbidden } from '../../../shared/errors.ts';
import { has, hashToken, resumeSession } from '../services/access.ts';

// Middleware HTTP dùng cho routes.ts của mọi module: đọc phiên, bắt buộc đăng nhập, kiểm quyền theo chức năng.

export async function session(req: Request, _res: Response, next: NextFunction) {
  const token: string | undefined = req.cookies?.hrm_session;
  if (!token) return next();
  const hash = hashToken(token);
  const resumed = await resumeSession(hash, req.ip ?? null);
  if (!resumed) return next();
  if (resumed.actor) req.user = resumed.actor;
  req.sessionHash = hash;
  next();
}

export function requireLogin(req: Request, _res: Response, next: NextFunction) {
  if (!req.user) fail('UNAUTHENTICATED', 'Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.', 401);
  // BR-CORE-16: mật khẩu tạm phải đổi trước khi dùng chức năng khác.
  if (req.user.mustChangePassword) fail('MUST_CHANGE_PASSWORD', 'Bạn cần đổi mật khẩu trước khi tiếp tục.', 403);
  next();
}

export const can = (fn: string, action: Action = 'view') => (req: Request, _res: Response, next: NextFunction) => {
  if (!has(req.user, fn, action)) forbidden();
  next();
};
