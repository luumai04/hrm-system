import { and, asc, eq, inArray, isNull } from 'drizzle-orm';
import { nowStr } from '../../../shared/clock.ts';
import { db, first } from '../../../shared/db.ts';
import { aieTalentMatches } from './schema.ts';

export const matchesOfJob = (jobId: number) => db().select().from(aieTalentMatches).where(eq(aieTalentMatches.jobId, jobId)).orderBy(asc(aieTalentMatches.id));
export const findMatch = (id: number) => first(db().select().from(aieTalentMatches).where(eq(aieTalentMatches.id, id)));
export async function insertMatch(values: Pick<typeof aieTalentMatches.$inferInsert, 'jobId' | 'candidateId' | 'sourceApplicationId' | 'criteriaVersion' | 'similarity'>) {
  const [row] = await db().insert(aieTalentMatches).values({ ...values, createdAt: nowStr() }).returning();
  return row;
}
export const updateMatch = (id: number, data: Partial<typeof aieTalentMatches.$inferInsert>) => db().update(aieTalentMatches).set(data).where(eq(aieTalentMatches.id, id));
export const deleteMatches = (ids: number[]) => (ids.length ? db().delete(aieTalentMatches).where(inArray(aieTalentMatches.id, ids)) : Promise.resolve());
// Đang chờ chấm nhanh: chưa có điểm, chưa lỗi, chưa được HR xử lý.
export const pendingMatches = (limit: number) =>
  db()
    .select()
    .from(aieTalentMatches)
    .where(and(eq(aieTalentMatches.status, 'SUGGESTED'), isNull(aieTalentMatches.score), isNull(aieTalentMatches.errorCode)))
    .orderBy(asc(aieTalentMatches.id))
    .limit(limit);
// Ghi kết quả chỉ khi dòng vẫn đang chờ: HR có thể đã tìm lại trong lúc gọi mô hình.
export async function finishIfPending(id: number, data: Partial<typeof aieTalentMatches.$inferInsert>) {
  return (await db().update(aieTalentMatches).set(data).where(and(eq(aieTalentMatches.id, id), isNull(aieTalentMatches.score), isNull(aieTalentMatches.errorCode))).returning({ id: aieTalentMatches.id })).length > 0;
}
export const deleteOfCandidate = (candidateId: number) => db().delete(aieTalentMatches).where(eq(aieTalentMatches.candidateId, candidateId));
