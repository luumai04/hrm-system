import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { eq } from 'drizzle-orm';
import ExcelJS from 'exceljs';
import { createApp } from '../src/app.ts';
import { db } from '../src/shared/db.ts';
import { t } from '../src/shared/i18n/index.ts';
import { runInLanguage } from '../src/shared/language.ts';
import { settingsOf } from '../src/shared/settings.ts';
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
    assert.equal(t('Công@@menu'), 'Timesheet');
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

const speaking = async (email: string, language: 'vi' | 'en') => {
  await db().update(users).set({ language }).where(eq(users.email, email));
  return actorOf(email);
};
const titlesOf = async (id: number) => (await db().select().from(notifications).where(eq(notifications.userId, id))).map((r) => r.title);

test('Đơn gửi bằng tiếng Việt, người duyệt dùng tiếng Anh: thông báo và hộp duyệt của người duyệt là tiếng Anh, chữ người gửi nhập giữ nguyên', async () => {
  const staff = await speaking('staff@test.vn', 'vi');
  const manager = await speaking('manager@test.vn', 'en');
  const { workflows, proposals } = c.modules.core.services;
  const type = (await workflows.listTypes()).find((item) => item.name === 'Mua thiết bị')!;
  await proposals.create(staff, { requestTypeId: type.id, answers: { title: 'Mua máy tính', reason: 'Máy cũ hỏng', amount: 5000000 } });
  assert.ok((await titlesOf(manager.id!)).includes('New proposal awaiting approval'));
  const rows = await runInLanguage('en', () => c.modules.home.services.home.inbox(manager));
  assert.deepEqual([rows[0].title, rows[0].detail], ['Equipment purchase', 'Mua máy tính']);
});

test('Lỗi nghiệp vụ có tham số theo ngôn ngữ người gọi', async () => {
  const wrong = () => c.modules.core.services.workforceReport.report(actor, '2020-01-01', '2026-12-31');
  const actor = await speaking('hr@test.vn', 'vi');
  await assert.rejects(wrong, /Chọn khoảng tối đa/);
  await assert.rejects(runInLanguage('en', wrong), /Select a range of at most \d+ months/);
});

test('Excel theo ngôn ngữ người xuất; tệp mẫu nhập nhân viên tiếng Anh điền giá trị tiếng Anh thì đọc được', async () => {
  const { imports } = c.modules.core.services;
  const sheet = async (buffer: Buffer) => {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as never);
    return workbook.worksheets[0];
  };
  assert.equal((await sheet(await imports.template())).getRow(1).getCell(1).value, 'Họ và tên *');
  const template = await runInLanguage('en', async () => sheet(await imports.template()));
  assert.equal(template.name, 'Employees');
  assert.equal(template.getRow(1).getCell(2).value, 'Gender * (Male/Female/Other)');

  const row = ['Trần An', 'Female', '01/02/1995', '0901234599', 'an.tran@test.vn', '05/01/2026', 'KT', 'Lập trình viên', '', 'Probation', '', 'Part-time'];
  const file = (cells: string[]) => ({ buffer: Buffer.from(`header\n${cells.join(',')}`), name: 'nv.csv' });
  const done = await imports.preview(file(row));
  assert.deepEqual([done.okCount, done.errors], [1, []]);
  const bad = await runInLanguage('en', () => imports.preview(file(row.with(1, 'abc'))));
  assert.equal(bad.errors[0].error, 'Invalid Gender: abc');
});

test('Cấu hình và danh mục chức năng hiện theo ngôn ngữ, giá trị đang lưu không đổi', async () => {
  const label = () => settingsOf('att').find((s) => s.key === 'att.weekly_off')!;
  const english = runInLanguage('en', label);
  assert.deepEqual([label().label, english.label], ['Ngày nghỉ hằng tuần', 'Weekly days off']);
  assert.deepEqual(english.value, label().value);
  assert.ok(runInLanguage('en', () => c.modules.core.services.accounts.functions()).some((fn) => fn.name === 'Timesheet'));
});
