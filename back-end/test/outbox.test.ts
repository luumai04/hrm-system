import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import type { Mailer } from '../src/shared/adapters/mailer.ts';
import { db, tx } from '../src/shared/db.ts';
import { createNotifier } from '../src/shared/notifier.ts';
import { emailOutbox } from '../src/shared/schema.ts';
import { boot, closeDb } from './helpers.ts';

// Hộp thư đi: thư ghi cùng transaction với nghiệp vụ, commit xong mới gửi, gửi lỗi thì việc định kỳ gửi lại.
const sent: { to: string; attachments: number }[] = [];
let failing = false;
const mailer: Mailer = {
  live: true,
  async send(to, _subject, _body, attachments = []) {
    if (failing) throw new Error('SMTP lỗi');
    sent.push({ to, attachments: attachments.length });
  },
};
const nobody = async () => [];
const notifier = createNotifier({ mailer, directory: { byUserIds: nobody, byEmployeeIds: nobody, byRole: nobody } });
const settle = () => new Promise((resolve) => setTimeout(resolve, 100));
const rows = () => db().select().from(emailOutbox);

before(boot);
after(closeDb);
beforeEach(async () => {
  await db().delete(emailOutbox);
  sent.length = 0;
  failing = false;
});

test('Transaction bị hủy thì thư không được gửi và không còn trong hộp thư đi', async () => {
  await assert.rejects(
    tx(async () => {
      await notifier.email('a@test.vn', 'Chào', 'Nội dung');
      await settle();
      throw new Error('nghiệp vụ lỗi');
    }),
  );
  await settle();
  assert.equal(sent.length, 0);
  assert.equal((await rows()).length, 0);
});

test('Commit xong mới gửi, gửi được thì đánh dấu đã gửi', async () => {
  await tx(async () => {
    await notifier.email('a@test.vn', 'Chào', 'Nội dung');
    await settle();
    assert.equal(sent.length, 0);
  });
  await settle();
  assert.deepEqual(sent.map((s) => s.to), ['a@test.vn']);
  assert.equal((await rows())[0].sent, true);
});

test('Gửi lỗi thì lần chạy định kỳ sau gửi lại đủ cả file đính kèm, gửi được rồi thì thôi', async () => {
  failing = true;
  await notifier.email('a@test.vn', 'Lịch hẹn', 'Nội dung', [{ filename: 'lich.ics', content: 'BEGIN', contentType: 'text/calendar' }]);
  await settle();
  assert.equal((await rows())[0].sent, false);
  failing = false;
  await notifier.retryEmails();
  await notifier.retryEmails();
  assert.deepEqual(sent, [{ to: 'a@test.vn', attachments: 1 }]);
  assert.equal((await rows())[0].sent, true);
});

test('Lỗi quá 5 lần thì ngừng gửi; thư cũ từ lúc chưa có SMTP không bị gửi bù', async () => {
  failing = true;
  await notifier.email('a@test.vn', 'Chào', 'Nội dung');
  await settle();
  for (let i = 0; i < 6; i += 1) await notifier.retryEmails();
  await db().insert(emailOutbox).values({ toEmail: 'cu@test.vn', subject: 'Cũ', body: 'Cũ', createdAt: '2026-01-01 08:00:00' });
  failing = false;
  await notifier.retryEmails();
  assert.equal(sent.length, 0);
});
