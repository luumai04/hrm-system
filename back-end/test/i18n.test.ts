import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { eq } from 'drizzle-orm';
import { createApp } from '../src/app.ts';
import { db } from '../src/shared/db.ts';
import { t } from '../src/shared/i18n/index.ts';
import { runInLanguage } from '../src/shared/language.ts';
import { emailOutbox, notifications } from '../src/shared/schema.ts';
import { users } from '../src/modules/core/models/schema.ts';
import { actorOf, boot, closeDb, orgFixture } from './helpers.ts';

let c: Awaited<ReturnType<typeof boot>>;
let server: Server;
let base: string;

async function call(path: string, options: { method?: string; body?: unknown; cookie?: string; language?: string } = {}) {
  const response = await fetch(`${base}/api${path}`, {
    method: options.method ?? (options.body ? 'POST' : 'GET'),
    headers: { 'Content-Type': 'application/json', ...(options.cookie ? { Cookie: options.cookie } : {}), ...(options.language ? { 'X-Language': options.language } : {}) },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const body = (await response.json().catch(() => null)) as { language?: string; error: { message: string } } | null;
  return { status: response.status, body, cookie: response.headers.get('set-cookie')?.split(';')[0] };
}

const login = (email: string, language?: string) => call('/auth/login', { body: { email, password: 'Test@123' }, language });

before(async () => {
  c = await boot();
  await orgFixture(c);
  const { hashPassword } = await import('../src/modules/core/services/auth.service.ts');
  const accounts = await import('../src/modules/core/models/account.repo.ts');
  for (const email of ['staff@test.vn', 'hr@test.vn', 'manager@test.vn']) await accounts.setPassword((await accounts.findUserByEmail(email))!.id, hashPassword('Test@123'), false);
  await new Promise<void>((resolve) => {
    server = createApp(c).listen(0, () => resolve());
  });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(async () => {
  server.close();
  await closeDb();
});

test('Hàm dịch: tiếng Việt là câu gốc, tiếng Anh theo từ điển, thiếu bản dịch thì hiện tiếng Việt', () => {
  assert.equal(t('Đăng nhập'), 'Đăng nhập');
  assert.equal(runInLanguage('en', () => t('Đăng nhập')), 'Sign in');
  assert.equal(runInLanguage('en', () => t('Câu chưa ai dịch')), 'Câu chưa ai dịch');
});

test('Hàm dịch: điền tham số, số ít và số nhiều, từ trùng chữ khác nghĩa', () => {
  assert.equal(t('{n} đơn chờ duyệt', { n: 2 }), '2 đơn chờ duyệt');
  runInLanguage('en', () => {
    assert.equal(t('{n} đơn chờ duyệt', { n: 1 }), '1 pending request');
    assert.equal(t('{n} đơn chờ duyệt', { n: 2 }), '2 pending requests');
    assert.equal(t('Công@@menu'), 'Attendance');
  });
  assert.equal(t('Công@@menu'), 'Công');
});

test('Tài khoản mặc định tiếng Việt, đổi sang tiếng Anh thì được nhớ; ngôn ngữ lạ bị chặn', async () => {
  const first = await login('staff@test.vn');
  assert.equal(first.body!.language, 'vi');
  const cookie = first.cookie!;
  assert.equal((await call('/auth/language', { method: 'PUT', body: { language: 'fr' }, cookie })).status, 422);
  assert.equal((await call('/auth/language', { method: 'PUT', body: { language: 'en' } })).status, 401);
  assert.equal((await call('/auth/language', { method: 'PUT', body: { language: 'en' }, cookie })).status, 200);
  assert.equal((await call('/auth/me', { cookie })).body!.language, 'en');
  assert.equal((await login('staff@test.vn')).body!.language, 'en');
});

test('Lỗi trả về theo ngôn ngữ tài khoản; chưa đăng nhập thì theo ngôn ngữ của trang', async () => {
  const wrong = (language?: string) => call('/auth/login', { body: { email: 'khong@co.vn', password: 'x' }, language });
  assert.equal((await wrong()).body!.error.message, 'Email hoặc mật khẩu không đúng.');
  assert.equal((await wrong('en')).body!.error.message, 'Incorrect email or password.');
  const { cookie } = await login('staff@test.vn');
  const weak = await call('/auth/change-password', { body: { oldPassword: 'Test@123', newPassword: 'abc' }, cookie, language: 'vi' });
  assert.match(weak.body!.error.message, /^Password must be at least 8 characters/);
});

test('Một thông báo gửi hai người khác ngôn ngữ thì mỗi người nhận đúng ngôn ngữ của mình', async () => {
  const [hr, staff] = [await actorOf('hr@test.vn'), await actorOf('staff@test.vn')];
  // Người gửi dùng tiếng Anh cũng không đổi chữ của người nhận tiếng Việt.
  await runInLanguage('en', () => c.notifier.toUsers([hr.id, staff.id], () => ({ code: 'NTF-TEST', title: t('{n} đơn chờ duyệt', { n: 1 }), email: true })));
  const titleOf = async (id: number) => (await db().select().from(notifications).where(eq(notifications.userId, id))).find((r) => r.code === 'NTF-TEST')!.title;
  assert.equal(await titleOf(hr.id!), '1 đơn chờ duyệt');
  assert.equal(await titleOf(staff.id!), '1 pending request');
  const mail = await db().select().from(emailOutbox).where(eq(emailOutbox.toEmail, 'staff@test.vn'));
  assert.equal(mail.at(-1)!.subject, '1 pending request');
  assert.equal((await db().select().from(users).where(eq(users.id, hr.id!)))[0].language, 'vi');
});
