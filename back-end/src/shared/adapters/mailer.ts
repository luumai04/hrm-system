import nodemailer from 'nodemailer';

// File đính kèm, vd. lịch hẹn .ics của thư mời phỏng vấn (REC-06).
export interface Attachment {
  filename: string;
  content: string;
  contentType: string;
}

export interface Mailer {
  live: boolean;
  send(to: string, subject: string, body: string, attachments?: Attachment[]): Promise<unknown>;
}

// Chưa cấu hình SMTP thì thư chỉ nằm trong email_outbox và in ra console.
const consoleMailer: Mailer = {
  live: false,
  send: async (to, subject, body, attachments = []) => console.log(`[email chưa gửi] ${to}: ${subject}\n${body}${attachments.map((a) => `\n[đính kèm] ${a.filename}`).join('')}`),
};

function createSmtpMailer(env: NodeJS.ProcessEnv): Mailer {
  const transport = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: Number(env.SMTP_PORT) || 587,
    auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
  });
  return {
    live: true,
    send: (to, subject, body, attachments = []) => transport.sendMail({ from: env.SMTP_FROM, to, subject, text: body, attachments }),
  };
}

export const createMailer = (env: NodeJS.ProcessEnv) => (env.SMTP_HOST ? createSmtpMailer(env) : consoleMailer);
