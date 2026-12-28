import { and, asc, eq, gt } from 'drizzle-orm';
import type { Attachment, Mailer } from './adapters/mailer.ts';
import { nowStr } from './clock.ts';
import { afterCommit, db } from './db.ts';
import { t, type Language } from './i18n/index.ts';
import { runInLanguage } from './language.ts';
import { emailOutbox, notifications } from './schema.ts';

export interface Recipient {
  id: number;
  email: string;
  language: Language;
}

// CORE cài đặt port này, để phần dùng chung không phụ thuộc bảng tài khoản.
export interface Directory {
  byUserIds(ids: (number | null | undefined)[]): Promise<Recipient[]>;
  byEmployeeIds(ids: (number | null | undefined)[]): Promise<Recipient[]>;
  byRole(code: string): Promise<Recipient[]>;
}

export interface Notice {
  code: string;
  title: string;
  body?: string | null;
  link?: string | null;
  email?: boolean;
}

// Dạng hàm: câu chữ có t() được dựng riêng theo ngôn ngữ của từng người nhận.
export type NoticeOf = Notice | (() => Notice);

const MAX_TRIES = 5;
const RETRY_BATCH = 50;

export type Notifier = ReturnType<typeof createNotifier>;

export function createNotifier({ mailer, directory }: { mailer: Mailer; directory: Directory }) {
  // Thư đang gửi dở thì việc định kỳ bỏ qua, để không gửi hai lần.
  const sending = new Set<number>();

  async function send(row: typeof emailOutbox.$inferSelect) {
    if (sending.has(row.id)) return;
    sending.add(row.id);
    try {
      const failed = await mailer.send(row.toEmail, row.subject, row.body, row.attachments ?? undefined).then(
        () => null,
        (error: Error) => error,
      );
      if (failed) console.error('Gửi email lỗi:', failed.message);
      if (mailer.live) await db().update(emailOutbox).set(failed ? { triesLeft: row.triesLeft - 1 } : { sent: true, sentAt: nowStr(), triesLeft: 0 }).where(eq(emailOutbox.id, row.id));
    } catch (error) {
      console.error('Ghi trạng thái email lỗi:', (error as Error).message);
    } finally {
      sending.delete(row.id);
    }
  }

  // Việc định kỳ: gửi lại thư lỗi, kể cả thư chưa kịp gửi khi server dừng.
  async function retryEmails() {
    if (!mailer.live) return;
    const rows = await db().select().from(emailOutbox).where(and(eq(emailOutbox.sent, false), gt(emailOutbox.triesLeft, 0))).orderBy(asc(emailOutbox.id)).limit(RETRY_BATCH);
    for (const row of rows) await send(row);
  }

  async function email(to: string, subject: string, body: string, attachments?: Attachment[]) {
    const [row] = await db().insert(emailOutbox).values({ toEmail: to, subject, body, attachments: attachments ?? null, triesLeft: mailer.live ? MAX_TRIES : 0, createdAt: nowStr() }).returning();
    // Transactional Outbox: thao tác bị rollback thì thư cũng mất theo; gửi ngoài luồng để lỗi mạng không làm hỏng nghiệp vụ.
    afterCommit(() => void send(row));
  }

  async function deliver(users: Recipient[], notice: NoticeOf) {
    for (const user of users) {
      const { code, title, body, link = null, email: withEmail } = runInLanguage(user.language, () => {
        const built = typeof notice === 'function' ? notice() : notice;
        return { ...built, title: t(built.title), body: built.body ? t(built.body) : null };
      });
      await db().insert(notifications).values({ userId: user.id, code, title, body, link, createdAt: nowStr() });
      if (withEmail) await email(user.email, title, body ?? title);
    }
  }

  return {
    mailLive: () => mailer.live,
    email,
    retryEmails,
    toUsers: async (userIds: (number | null | undefined)[], notice: NoticeOf) => deliver(await directory.byUserIds(userIds), notice),
    toEmployees: async (employeeIds: (number | null | undefined)[], notice: NoticeOf) => deliver(await directory.byEmployeeIds(employeeIds), notice),
    toRole: async (roleCode: string, notice: NoticeOf) => deliver(await directory.byRole(roleCode), notice),
  };
}
