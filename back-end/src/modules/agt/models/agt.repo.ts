import { and, asc, count, desc, eq, gt, inArray, lt, ne, sql } from 'drizzle-orm';
import { nowStr } from '../../../shared/clock.ts';
import { db, first } from '../../../shared/db.ts';
import { employees, users } from '../../core/models/schema.ts';
import type { MessageData, ToolCallStatus } from './policy.ts';
import { agtConversations, agtDocumentChunks, agtDocumentIndex, agtMessages, agtToolCalls } from './schema.ts';

// Hội thoại
export const insertConversation = async (userId: number, title: string) =>
  (await db().insert(agtConversations).values({ userId, title, createdAt: nowStr(), lastMessageAt: nowStr() }).returning())[0];
export const findConversation = (id: number) => first(db().select().from(agtConversations).where(eq(agtConversations.id, id)));
export const listConversations = (userId: number) =>
  db()
    .select({ id: agtConversations.id, title: agtConversations.title, lastMessageAt: agtConversations.lastMessageAt })
    .from(agtConversations)
    .where(eq(agtConversations.userId, userId))
    .orderBy(desc(agtConversations.lastMessageAt))
    .limit(100);
export const updateConversation = (id: number, data: Partial<typeof agtConversations.$inferInsert>) => db().update(agtConversations).set(data).where(eq(agtConversations.id, id));
export const deleteConversation = (id: number) => db().delete(agtConversations).where(eq(agtConversations.id, id));
export async function deleteBefore(at: string) {
  await db().delete(agtConversations).where(lt(agtConversations.lastMessageAt, at));
  await db().delete(agtToolCalls).where(lt(agtToolCalls.createdAt, at));
}

// Tin nhắn
export const insertMessage = async (values: Omit<typeof agtMessages.$inferInsert, 'id' | 'createdAt'>) =>
  (await db().insert(agtMessages).values({ ...values, createdAt: nowStr() }).returning())[0];
export const findMessage = (id: number) => first(db().select().from(agtMessages).where(eq(agtMessages.id, id)));
export const setMessageData = (id: number, data: MessageData) => db().update(agtMessages).set({ data }).where(eq(agtMessages.id, id));
export const visibleMessages = (conversationId: number) =>
  db()
    .select()
    .from(agtMessages)
    .where(and(eq(agtMessages.conversationId, conversationId), ne(agtMessages.role, 'TOOL')))
    .orderBy(asc(agtMessages.id));
// Tin của người dùng và trợ lý chưa nằm trong summary, cũ trước mới sau.
export const unsummarized = (conversationId: number, afterId: number) =>
  db()
    .select()
    .from(agtMessages)
    .where(and(eq(agtMessages.conversationId, conversationId), ne(agtMessages.role, 'TOOL'), gt(agtMessages.id, afterId)))
    .orderBy(asc(agtMessages.id));

// Lượt gọi công cụ
export const insertToolCall = async (values: Omit<typeof agtToolCalls.$inferInsert, 'id' | 'createdAt'>) =>
  (await db().insert(agtToolCalls).values({ ...values, createdAt: nowStr() }).returning())[0];
export const findToolCall = (id: number) => first(db().select().from(agtToolCalls).where(eq(agtToolCalls.id, id)));
export const updateToolCall = (id: number, data: Partial<typeof agtToolCalls.$inferInsert>) => db().update(agtToolCalls).set(data).where(eq(agtToolCalls.id, id));
// Chỉ đổi khi thẻ còn chờ: hai lần bấm cùng lúc thì chỉ một lần được xử lý (không trả dòng nào cho lần sau).
export const decideProposed = (id: number, data: Pick<typeof agtToolCalls.$inferInsert, 'status' | 'decidedAt'>) =>
  db()
    .update(agtToolCalls)
    .set(data)
    .where(and(eq(agtToolCalls.id, id), eq(agtToolCalls.status, 'PROPOSED')))
    .returning({ id: agtToolCalls.id });
export const attachToolCalls = (ids: number[], messageId: number) => (ids.length ? db().update(agtToolCalls).set({ messageId }).where(inArray(agtToolCalls.id, ids)) : Promise.resolve());
export const proposalsOf = (conversationId: number) =>
  db()
    .select({ id: agtToolCalls.id, status: agtToolCalls.status, resultRef: agtToolCalls.resultRef, error: agtToolCalls.error, expiresAt: agtToolCalls.expiresAt })
    .from(agtToolCalls)
    .where(and(eq(agtToolCalls.conversationId, conversationId), eq(agtToolCalls.kind, 'WRITE')));
export const expireProposed = (now: string) =>
  db()
    .update(agtToolCalls)
    .set({ status: 'EXPIRED', decidedAt: now })
    .where(and(eq(agtToolCalls.status, 'PROPOSED'), lt(agtToolCalls.expiresAt, now)));

export interface LogFilter {
  from: string;
  to: string;
  status?: ToolCallStatus;
  tool?: string;
  limit: number;
  offset: number;
}

// Nhật ký cho Admin: không chọn cột input và không đụng nội dung tin nhắn (chủ dự án chốt 13/12/2026).
export async function listLog({ from, to, status, tool, limit, offset }: LogFilter) {
  const where = and(
    sql`${agtToolCalls.createdAt} >= ${`${from} 00:00:00`}`,
    sql`${agtToolCalls.createdAt} <= ${`${to} 23:59:59`}`,
    status ? eq(agtToolCalls.status, status) : undefined,
    tool ? eq(agtToolCalls.tool, tool) : undefined,
  );
  const rows = await db()
    .select({
      id: agtToolCalls.id,
      createdAt: agtToolCalls.createdAt,
      userEmail: users.email,
      employeeName: employees.fullName,
      tool: agtToolCalls.tool,
      kind: agtToolCalls.kind,
      functionKey: agtToolCalls.functionKey,
      action: agtToolCalls.action,
      scope: agtToolCalls.scope,
      status: agtToolCalls.status,
      resultRef: agtToolCalls.resultRef,
      error: agtToolCalls.error,
      decidedAt: agtToolCalls.decidedAt,
    })
    .from(agtToolCalls)
    .innerJoin(users, eq(users.id, agtToolCalls.userId))
    .leftJoin(employees, eq(employees.id, users.employeeId))
    .where(where)
    .orderBy(desc(agtToolCalls.id))
    .limit(limit)
    .offset(offset);
  const [{ total }] = await db().select({ total: count() }).from(agtToolCalls).where(where);
  const statuses = await db().select({ status: agtToolCalls.status, n: count() }).from(agtToolCalls).where(where).groupBy(agtToolCalls.status);
  return { rows, total, statuses };
}

export const usage = async (from: string, to: string) =>
  (
    await db()
      .select({ answers: count(), inputTokens: sql<number>`coalesce(sum(${agtMessages.inputTokens}), 0)::int`, outputTokens: sql<number>`coalesce(sum(${agtMessages.outputTokens}), 0)::int` })
      .from(agtMessages)
      .where(and(eq(agtMessages.role, 'ASSISTANT'), sql`${agtMessages.createdAt} >= ${`${from} 00:00:00`}`, sql`${agtMessages.createdAt} <= ${`${to} 23:59:59`}`))
  )[0];

// Đoạn văn bản nội quy (AGT-03)
export const indexRows = () => db().select().from(agtDocumentIndex);
export async function saveIndex(row: typeof agtDocumentIndex.$inferInsert, chunks: { section: string; text: string; embedding: number[] }[]) {
  await db().delete(agtDocumentChunks).where(eq(agtDocumentChunks.versionId, row.versionId));
  if (chunks.length) await db().insert(agtDocumentChunks).values(chunks.map((c, position) => ({ ...c, position, versionId: row.versionId })));
  await db().insert(agtDocumentIndex).values(row).onConflictDoUpdate({ target: agtDocumentIndex.versionId, set: row });
}
// Phiên bản không còn áp dụng thì bỏ đoạn văn: trợ lý chỉ trả lời theo bản đang hiệu lực.
export async function dropIndexExcept(versionIds: number[]) {
  const keep = versionIds.length ? versionIds : [0];
  await db().delete(agtDocumentChunks).where(sql`${agtDocumentChunks.versionId} NOT IN (${sql.join(keep.map((id) => sql`${id}`), sql`, `)})`);
  await db().delete(agtDocumentIndex).where(sql`${agtDocumentIndex.versionId} NOT IN (${sql.join(keep.map((id) => sql`${id}`), sql`, `)})`);
}
export function chunksOf(versionIds: number[]) {
  if (!versionIds.length) return Promise.resolve([]);
  return db()
    .select({ id: agtDocumentChunks.id, versionId: agtDocumentChunks.versionId, section: agtDocumentChunks.section, text: agtDocumentChunks.text })
    .from(agtDocumentChunks)
    .where(inArray(agtDocumentChunks.versionId, versionIds));
}
// Độ tương đồng cosine = 1 - khoảng cách cosine của pgvector.
export function nearestChunks(versionIds: number[], vector: number[], limit: number) {
  if (!versionIds.length) return Promise.resolve([]);
  const distance = sql<number>`${agtDocumentChunks.embedding}::vector <=> ${JSON.stringify(vector)}::vector`;
  return db()
    .select({ id: agtDocumentChunks.id, similarity: sql<number>`(1 - (${distance}))::float8` })
    .from(agtDocumentChunks)
    .where(and(inArray(agtDocumentChunks.versionId, versionIds), sql`array_length(${agtDocumentChunks.embedding}, 1) = ${vector.length}`))
    .orderBy(distance)
    .limit(limit);
}
