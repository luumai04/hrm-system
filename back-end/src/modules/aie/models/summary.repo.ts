import { and, eq, isNull } from 'drizzle-orm';
import { nowStr } from '../../../shared/clock.ts';
import { db, first } from '../../../shared/db.ts';
import { aieInterviewSummaries } from './schema.ts';

const scope = (applicationId: number, interviewId: number | null) =>
  and(eq(aieInterviewSummaries.applicationId, applicationId), interviewId === null ? isNull(aieInterviewSummaries.interviewId) : eq(aieInterviewSummaries.interviewId, interviewId));

export const findSummary = (applicationId: number, interviewId: number | null) => first(db().select().from(aieInterviewSummaries).where(scope(applicationId, interviewId)));

// Mỗi (hồ sơ, vòng) chỉ giữ bản mới nhất (AC-05.5).
export async function replaceSummary(values: Omit<typeof aieInterviewSummaries.$inferInsert, 'id' | 'createdAt' | 'stale'>) {
  await db().delete(aieInterviewSummaries).where(scope(values.applicationId, values.interviewId ?? null));
  const [row] = await db().insert(aieInterviewSummaries).values({ ...values, stale: false, createdAt: nowStr() }).returning();
  return row;
}

export const markStale = (applicationId: number) => db().update(aieInterviewSummaries).set({ stale: true }).where(eq(aieInterviewSummaries.applicationId, applicationId));
