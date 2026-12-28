import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import type { Actor } from '../../../shared/actor.ts';
import { audit } from '../../../shared/audit.ts';
import { addMinutes, nowStr } from '../../../shared/clock.ts';
import { tx } from '../../../shared/db.ts';
import { fail } from '../../../shared/errors.ts';
import type { Notifier } from '../../../shared/notifier.ts';
import { t, type Language } from '../../../shared/i18n/index.ts';
import { runInLanguage } from '../../../shared/language.ts';
import { setting } from '../../../shared/settings.ts';
import { hashToken, loadActor } from './access.ts';
import * as repo from '../models/account.repo.ts';
import type { User } from '../models/schema.ts';

const WRONG_LOGIN = 'Email hoặc mật khẩu không đúng.';

const lockedMessage = (until: string) => t('Tài khoản bị khóa đến {time} do nhập sai mật khẩu nhiều lần.', { time: until.slice(11, 16) });

export const hashPassword = (password: string) => bcrypt.hashSync(password, Number(process.env.BCRYPT_COST) || 10);

// Mật khẩu tạm đủ chữ hoa, chữ thường, số theo BR-CORE-16.
export const tempPassword = () => `Hrm${randomBytes(4).toString('hex')}9A`;

export type AuthService = ReturnType<typeof createAuthService>;

export function createAuthService({ notifier }: { notifier: Notifier }) {
  async function openSession(userId: number) {
    const token = randomBytes(32).toString('hex');
    await repo.insertSession(hashToken(token), userId);
    return token;
  }

  // Hết thời gian khóa thì tài khoản tự hoạt động lại (CORE mục 6.6).
  async function releaseTempLock(user: User): Promise<User> {
    if (user.status !== 'TEMP_LOCKED' || (user.lockedUntil ?? '') > nowStr()) return user;
    await repo.setUserStatus(user.id, 'ACTIVE');
    return { ...user, status: 'ACTIVE', failedAttempts: 0 };
  }

  async function recordFailure(user: User, ip: string | null): Promise<never> {
    const attempts = user.failedAttempts + 1;
    await audit({ id: user.id, name: user.email, ip }, 'Đăng nhập thất bại', 'user', user.id);
    if (attempts < setting('core.login_attempts')) {
      await repo.setFailedAttempts(user.id, attempts);
      fail('MSG-CORE-06', WRONG_LOGIN, 401);
    }
    const until = addMinutes(nowStr(), setting('core.lock_minutes'));
    await repo.tempLockUser(user.id, attempts, until);
    await runInLanguage(user.language, () => notifier.email(user.email, t('Tài khoản bị khóa tạm'), lockedMessage(until)));
    fail('MSG-CORE-07', lockedMessage(until), 401);
  }

  async function login(email: string, password: string, ip: string | null) {
    const found = (await repo.findUserByEmail(email)) ?? fail('MSG-CORE-06', WRONG_LOGIN, 401);
    const user = await releaseTempLock(found);
    if (user.status === 'TEMP_LOCKED') {
      fail('MSG-CORE-07', lockedMessage(user.lockedUntil!), 401);
    }
    // Không tiết lộ tài khoản đang bị khóa (CORE mục 6.4, nhánh 2b).
    if (user.status === 'LOCKED') fail('MSG-CORE-06', WRONG_LOGIN, 401);
    if (!bcrypt.compareSync(password, user.passwordHash)) await recordFailure(user, ip);
    await repo.markLogin(user.id);
    await audit({ id: user.id, name: user.email, ip }, 'Đăng nhập thành công', 'user', user.id);
    return { token: await openSession(user.id), actor: await loadActor(user, ip) };
  }

  async function assertPasswordRules(userId: number, password: string) {
    const min = setting('core.password_min');
    if (password.length < min || !/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/\d/.test(password)) {
      fail('VALIDATION', t('Mật khẩu phải có ít nhất {n} ký tự, gồm chữ hoa, chữ thường và số.', { n: min }));
    }
    if ((await repo.recentPasswords(userId, 3)).some((hash) => bcrypt.compareSync(password, hash))) {
      fail('VALIDATION', 'Mật khẩu mới không được trùng 3 mật khẩu gần nhất.');
    }
  }

  async function storePassword(userId: number, password: string) {
    const hash = hashPassword(password);
    await repo.setPassword(userId, hash, false);
    await repo.addPasswordHistory(userId, hash);
  }

  async function changePassword(actor: Actor, sessionHash: string | undefined, oldPassword: string, newPassword: string) {
    const user = (await repo.findUser(actor.id!))!;
    if (!bcrypt.compareSync(oldPassword, user.passwordHash)) fail('VALIDATION', 'Mật khẩu hiện tại không đúng.');
    await assertPasswordRules(user.id, newPassword);
    await tx(async () => {
      await storePassword(user.id, newPassword);
      await repo.deleteUserSessions(user.id, sessionHash);
      await audit(actor, 'Đổi mật khẩu', 'user', user.id);
    });
  }

  // Trả link khi chưa có SMTP, vì khi đó HR không có cách nào khác để chuyển cho người dùng.
  async function issueReset(userId: number) {
    const user = (await repo.findUser(userId))!;
    const token = randomBytes(32).toString('hex');
    const expires = addMinutes(nowStr(), setting('core.reset_minutes'));
    await repo.insertReset(hashToken(token), userId, expires);
    const link = `${process.env.APP_URL || ''}/dat-lai-mat-khau?token=${token}`;
    await runInLanguage(user.language, () =>
      notifier.email(user.email, t('Đặt lại mật khẩu Onroll'), t('Mở đường dẫn sau để đặt lại mật khẩu (hết hạn lúc {time}): {link}', { time: expires.slice(11, 16), link })));
    return notifier.mailLive() ? null : link;
  }

  async function forgotPassword(email: string) {
    const user = await repo.findUserByEmail(email);
    // Luôn trả về thành công để không lộ email nào tồn tại.
    if (user && user.status !== 'LOCKED') await issueReset(user.id);
  }

  async function resetPassword(token: string, newPassword: string) {
    const row = await repo.findReset(hashToken(token));
    if (!row || row.usedAt || row.expiresAt <= nowStr()) fail('VALIDATION', 'Đường dẫn đặt lại mật khẩu không hợp lệ hoặc đã hết hạn.');
    await assertPasswordRules(row.userId, newPassword);
    await tx(async () => {
      await storePassword(row.userId, newPassword);
      await repo.useReset(row.tokenHash);
      await repo.deleteUserSessions(row.userId);
    });
  }

  const setLanguage = (actor: Actor, language: Language) => repo.setLanguage(actor.id!, language);

  return { login, logout: repo.deleteSession, setLanguage, changePassword, forgotPassword, resetPassword, issueReset };
}
