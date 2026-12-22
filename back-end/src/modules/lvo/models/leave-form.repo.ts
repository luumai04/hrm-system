import { and, desc, eq } from 'drizzle-orm';
import { nowStr } from '../../../shared/clock.ts';
import { db, first } from '../../../shared/db.ts';
import type { VersionContent } from '../../core/index.ts';
import { leaveTypeVersions } from './schema.ts';

export const removeAll = (typeId: number) => db().delete(leaveTypeVersions).where(eq(leaveTypeVersions.typeId, typeId));

export const current = (typeId: number) =>
  first(db().select().from(leaveTypeVersions).where(eq(leaveTypeVersions.typeId, typeId)).orderBy(desc(leaveTypeVersions.version)).limit(1));

export const find = (typeId: number, version: number) =>
  first(db().select().from(leaveTypeVersions).where(and(eq(leaveTypeVersions.typeId, typeId), eq(leaveTypeVersions.version, version))));

export const findById = (id: number) => first(db().select().from(leaveTypeVersions).where(eq(leaveTypeVersions.id, id)));

export const list = (typeId: number) => db().select().from(leaveTypeVersions).where(eq(leaveTypeVersions.typeId, typeId)).orderBy(desc(leaveTypeVersions.version));

export async function insert(typeId: number, version: number, content: VersionContent, createdByName: string) {
  const [row] = await db().insert(leaveTypeVersions).values({ typeId, version, ...content, createdByName, createdAt: nowStr() }).returning();
  return row!;
}
