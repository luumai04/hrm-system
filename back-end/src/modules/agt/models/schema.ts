import { index, integer, jsonb, pgTable, real, serial, text } from 'drizzle-orm/pg-core';
import type { Action } from '../../../shared/actor.ts';
import { at } from '../../../shared/schema.ts';
import { companyDocumentVersions, users } from '../../core/models/schema.ts';
import type { IndexStatus, MessageData, MessageRole, ToolCallStatus, ToolKind } from './policy.ts';

// Bảng 52.
export const agtConversations = pgTable(
  'agt_conversations',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    summary: text('summary'),
    // Tin có id ≤ giá trị này đã nằm trong summary, không gửi lại cho mô hình.
    summarizedUntil: integer('summarized_until').notNull().default(0),
    createdAt: at('created_at').notNull(),
    lastMessageAt: at('last_message_at').notNull(),
  },
  (t) => [index('idx_agt_conversations_user').on(t.userId)],
);

// Bảng 53.
export const agtMessages = pgTable(
  'agt_messages',
  {
    id: serial('id').primaryKey(),
    conversationId: integer('conversation_id').notNull().references(() => agtConversations.id, { onDelete: 'cascade' }),
    role: text('role').$type<MessageRole>().notNull(),
    content: text('content').notNull(),
    data: jsonb('data').$type<MessageData>(),
    llmModel: text('llm_model'),
    // Bản lời nhắc sinh ra câu trả lời (chủ dự án chốt 18/12/2026, giống BR-AIE-14).
    promptVersion: text('prompt_version'),
    inputTokens: integer('input_tokens'),
    outputTokens: integer('output_tokens'),
    createdAt: at('created_at').notNull(),
  },
  (t) => [index('idx_agt_messages_conversation').on(t.conversationId)],
);

// Bảng 54: nhật ký gọi công cụ của trợ lý.
export const agtToolCalls = pgTable(
  'agt_tool_calls',
  {
    id: serial('id').primaryKey(),
    // Người dùng xóa hội thoại thì nhật ký vẫn giữ cho Admin tới hết thời hạn lưu.
    conversationId: integer('conversation_id').references(() => agtConversations.id, { onDelete: 'set null' }),
    messageId: integer('message_id').references(() => agtMessages.id, { onDelete: 'set null' }),
    userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    tool: text('tool').notNull(),
    kind: text('kind').$type<ToolKind>().notNull(),
    input: jsonb('input').$type<Record<string, unknown>>().notNull(),
    functionKey: text('function_key').notNull(),
    action: text('action').$type<Action>().notNull(),
    scope: text('scope'),
    status: text('status').$type<ToolCallStatus>().notNull(),
    resultRef: text('result_ref'),
    error: text('error'),
    createdAt: at('created_at').notNull(),
    decidedAt: at('decided_at'),
    expiresAt: at('expires_at'),
  },
  (t) => [index('idx_agt_tool_calls_user').on(t.userId), index('idx_agt_tool_calls_conversation').on(t.conversationId)],
);

// Bảng 56. Văn bản nằm ở CORE (company_documents, quyết định 18/11/2026); AGT chỉ giữ đoạn văn và vector
// của phiên bản đang áp dụng. Vector để dạng real[] như AIE, ép sang kiểu vector khi so sánh.
export const agtDocumentChunks = pgTable(
  'agt_document_chunks',
  {
    id: serial('id').primaryKey(),
    versionId: integer('version_id').notNull().references(() => companyDocumentVersions.id, { onDelete: 'cascade' }),
    section: text('section').notNull(),
    position: integer('position').notNull(),
    text: text('text').notNull(),
    embedding: real('embedding').array().notNull(),
  },
  (t) => [index('idx_agt_chunks_version').on(t.versionId)],
);

// Trạng thái tách đoạn của từng phiên bản (cột status của bảng 55 khi văn bản còn ở AGT).
export const agtDocumentIndex = pgTable('agt_document_index', {
  versionId: integer('version_id')
    .primaryKey()
    .references(() => companyDocumentVersions.id, { onDelete: 'cascade' }),
  documentId: integer('document_id').notNull(),
  status: text('status').$type<IndexStatus>().notNull(),
  error: text('error'),
  embeddingModel: text('embedding_model').notNull(),
  chunkCount: integer('chunk_count').notNull().default(0),
  indexedAt: at('indexed_at').notNull(),
});

export type AgtConversation = typeof agtConversations.$inferSelect;
export type AgtMessage = typeof agtMessages.$inferSelect;
export type AgtToolCall = typeof agtToolCalls.$inferSelect;
