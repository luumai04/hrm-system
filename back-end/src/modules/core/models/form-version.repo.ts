import { and, desc, eq } from 'drizzle-orm';
import { nowStr } from '../../../shared/clock.ts';
import { db, first } from '../../../shared/db.ts';
import type { Binding, FormSchema } from '../../../shared/form/index.ts';
import { requestTypeVersions } from './schema.ts';

export interface VersionContent {
  form: FormSchema;
  binding: Binding;
  effectConfig: Record<string, string>;
}

export const current = (requestTypeId: number) =>
  first(db().select().from(requestTypeVersions).where(eq(requestTypeVersions.requestTypeId, requestTypeId)).orderBy(desc(requestTypeVersions.version)).limit(1));

export const find = (requestTypeId: number, version: number) =>
  first(db().select().from(requestTypeVersions).where(and(eq(requestTypeVersions.requestTypeId, requestTypeId), eq(requestTypeVersions.version, version))));

export const list = (requestTypeId: number) => db().select().from(requestTypeVersions).where(eq(requestTypeVersions.requestTypeId, requestTypeId)).orderBy(desc(requestTypeVersions.version));

export async function insert(requestTypeId: number, version: number, content: VersionContent, createdByName: string) {
  const [row] = await db().insert(requestTypeVersions).values({ requestTypeId, version, ...content, createdByName, createdAt: nowStr() }).returning();
  return row!;
}
