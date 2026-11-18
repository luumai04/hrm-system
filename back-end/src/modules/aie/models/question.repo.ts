import { and, asc, count, eq, ne } from 'drizzle-orm';
import { nowStr } from '../../../shared/clock.ts';
import { db, first } from '../../../shared/db.ts';
import { aieQuestions } from './schema.ts';

export const questionsOf = (applicationId: number) =>
  db().select().from(aieQuestions).where(and(eq(aieQuestions.applicationId, applicationId), ne(aieQuestions.status, 'DISCARDED'))).orderBy(asc(aieQuestions.id));
export const findQuestion = (id: number) => first(db().select().from(aieQuestions).where(eq(aieQuestions.id, id)));
export const deleteSuggested = (applicationId: number) => db().delete(aieQuestions).where(and(eq(aieQuestions.applicationId, applicationId), eq(aieQuestions.status, 'SUGGESTED')));
export async function insertQuestions(values: Omit<typeof aieQuestions.$inferInsert, 'id' | 'createdAt'>[]) {
  return values.length ? db().insert(aieQuestions).values(values.map((v) => ({ ...v, createdAt: nowStr() }))).returning() : [];
}
export const updateQuestion = (id: number, data: Partial<typeof aieQuestions.$inferInsert>) => db().update(aieQuestions).set(data).where(eq(aieQuestions.id, id));
export const selectedOfInterview = (interviewId: number) =>
  db().select().from(aieQuestions).where(and(eq(aieQuestions.interviewId, interviewId), eq(aieQuestions.status, 'SELECTED'))).orderBy(asc(aieQuestions.id));
export const countSelected = async (interviewId: number) =>
  (await db().select({ n: count() }).from(aieQuestions).where(and(eq(aieQuestions.interviewId, interviewId), eq(aieQuestions.status, 'SELECTED'))))[0].n;
