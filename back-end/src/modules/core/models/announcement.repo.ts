import { and, count, desc, eq, inArray } from 'drizzle-orm';
import { nowStr } from '../../../shared/clock.ts';
import { db, first } from '../../../shared/db.ts';
import { announcementReads, announcements, users } from './schema.ts';

export interface AnnouncementInput {
  title: string;
  body: string;
  pinned: boolean;
  departmentIds: number[];
  visibleUntil: string | null;
  link?: string | null;
}

export const listAll = () => db().select().from(announcements).orderBy(desc(announcements.pinned), desc(announcements.id));
export const find = (id: number) => first(db().select().from(announcements).where(eq(announcements.id, id)));

export async function insert(data: AnnouncementInput, createdBy: string) {
  const [row] = await db().insert(announcements).values({ ...data, createdBy, createdAt: nowStr() }).returning();
  return row;
}
export const update = (id: number, data: AnnouncementInput) => db().update(announcements).set({ ...data, updatedAt: nowStr() }).where(eq(announcements.id, id));
export const remove = (id: number) => db().delete(announcements).where(eq(announcements.id, id));

export const readIdsOf = async (userId: number) =>
  new Set((await db().select({ id: announcementReads.announcementId }).from(announcementReads).where(eq(announcementReads.userId, userId))).map((r) => r.id));
export const markRead = (announcementId: number, userId: number) => db().insert(announcementReads).values({ announcementId, userId, readAt: nowStr() }).onConflictDoNothing();
export const readersOf = (announcementId: number) => db().select().from(announcementReads).where(eq(announcementReads.announcementId, announcementId));
export const readCounts = async (ids: number[]) =>
  new Map(
    ids.length
      ? (await db().select({ id: announcementReads.announcementId, n: count() }).from(announcementReads).where(and(inArray(announcementReads.announcementId, ids))).groupBy(announcementReads.announcementId)).map((r) => [r.id, r.n])
      : [],
  );

// Tài khoản của nhân viên nhận tin, để biết ai đã đọc (tin gắn với tài khoản, người chưa có tài khoản thì chưa đọc được).
export const usersOfEmployees = async (employeeIds: number[]) =>
  new Map(employeeIds.length ? (await db().select({ userId: users.id, employeeId: users.employeeId }).from(users).where(inArray(users.employeeId, employeeIds))).map((u) => [u.employeeId!, u.userId]) : []);
