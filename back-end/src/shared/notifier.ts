import { eq } from 'drizzle-orm';
import type { Attachment, Mailer } from './adapters/mailer.ts';
import { nowStr } from './clock.ts';
import { db } from './db.ts';
import { emailOutbox, notifications } from './schema.ts';

export interface Recipient {
  id: number;
  email: string;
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

export type Notifier = ReturnType<typeof createNotifier>;

export function createNotifier({ mailer, directory }: { mailer: Mailer; directory: Directory }) {
  async function email(to: string, subject: string, body: string, attachments?: Attachment[]) {
    const [row] = await db().insert(emailOutbox).values({ toEmail: to, subject, body, createdAt: nowStr() }).returning({ id: emailOutbox.id });
    // Gửi ngoài luồng để lỗi mạng không làm hỏng thao tác nghiệp vụ.
    mailer
      .send(to, subject, body, attachments)
      .then(async () => {
        if (mailer.live) await db().update(emailOutbox).set({ sent: true, sentAt: nowStr() }).where(eq(emailOutbox.id, row.id));
      })
      .catch((error: Error) => console.error('Gửi email lỗi:', error.message));
  }

  async function deliver(users: Recipient[], { code, title, body = null, link = null, email: withEmail = false }: Notice) {
    for (const user of users) {
      await db().insert(notifications).values({ userId: user.id, code, title, body, link, createdAt: nowStr() });
      if (withEmail) await email(user.email, title, body ?? title);
    }
  }

  return {
    mailLive: () => mailer.live,
    email,
    toUsers: async (userIds: (number | null | undefined)[], notice: Notice) => deliver(await directory.byUserIds(userIds), notice),
    toEmployees: async (employeeIds: (number | null | undefined)[], notice: Notice) => deliver(await directory.byEmployeeIds(employeeIds), notice),
    toRole: async (roleCode: string, notice: Notice) => deliver(await directory.byRole(roleCode), notice),
  };
}
