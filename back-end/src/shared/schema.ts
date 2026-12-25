import { boolean, date, index, integer, jsonb, pgTable, primaryKey, serial, text, timestamp } from 'drizzle-orm/pg-core';
import type { Attachment } from './adapters/mailer.ts';

export const day = (name: string) => date(name, { mode: 'string' });
export const at = (name: string) => timestamp(name, { mode: 'string' });

export const sequences = pgTable('sequences', {
  name: text('name').primaryKey(),
  value: integer('value').notNull(),
});

export const settings = pgTable('settings', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull(),
});

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: serial('id').primaryKey(),
    at: at('at').notNull(),
    actorId: integer('actor_id'),
    actorName: text('actor_name').notNull(),
    ip: text('ip'),
    action: text('action').notNull(),
    objectType: text('object_type').notNull(),
    objectId: text('object_id'),
    oldValue: jsonb('old_value'),
    newValue: jsonb('new_value'),
  },
  (t) => [index('idx_audit_at').on(t.at)],
);

export const notifications = pgTable(
  'notifications',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id').notNull(),
    code: text('code').notNull(),
    title: text('title').notNull(),
    body: text('body'),
    link: text('link'),
    readAt: at('read_at'),
    createdAt: at('created_at').notNull(),
  },
  (t) => [index('idx_notifications_user').on(t.userId, t.readAt)],
);

export const emailOutbox = pgTable('email_outbox', {
  id: serial('id').primaryKey(),
  toEmail: text('to_email').notNull(),
  subject: text('subject').notNull(),
  body: text('body').notNull(),
  // File đính kèm giữ lại để gửi lại được khi lỗi.
  attachments: jsonb('attachments').$type<Attachment[]>(),
  sent: boolean('sent').notNull().default(false),
  // Số lần còn được gửi; 0 là đã gửi, hết lượt, hoặc thư ghi lúc chưa cấu hình SMTP (không gửi bù).
  triesLeft: integer('tries_left').notNull().default(0),
  createdAt: at('created_at').notNull(),
  sentAt: at('sent_at'),
});

export const files = pgTable(
  'files',
  {
    id: serial('id').primaryKey(),
    ownerType: text('owner_type').notNull(),
    ownerId: integer('owner_id'),
    name: text('name').notNull(),
    mime: text('mime').notNull(),
    size: integer('size').notNull(),
    // LOCAL: path là tên file trong STORAGE_DIR; S3: path là key của object trong bucket.
    path: text('path').notNull(),
    storage: text('storage').$type<'LOCAL' | 'S3'>().notNull().default('LOCAL'),
    createdBy: integer('created_by'),
    createdAt: at('created_at').notNull(),
  },
  (t) => [index('idx_files_owner').on(t.ownerType, t.ownerId)],
);

export const jobRuns = pgTable(
  'job_runs',
  {
    name: text('name').notNull(),
    runKey: text('run_key').notNull(),
    at: at('at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.name, t.runKey] })],
);

// SHR-04: khóa của cảnh báo đã gửi (vd. 'ot-month:2026-11:12'), để mỗi lần chạm ngưỡng chỉ báo một lần.
export const alertLog = pgTable('alert_log', {
  key: text('key').primaryKey(),
  at: at('at').notNull(),
});
