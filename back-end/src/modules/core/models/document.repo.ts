import { asc, desc, eq, inArray } from 'drizzle-orm';
import { nowStr } from '../../../shared/clock.ts';
import { db, first } from '../../../shared/db.ts';
import { companyDocuments, companyDocumentVersions, type ActiveStatus } from './schema.ts';

export interface DocumentInput {
  title: string;
  category: string;
  number: string | null;
  description: string | null;
}

export const listAll = () => db().select().from(companyDocuments).orderBy(asc(companyDocuments.category), asc(companyDocuments.title));
export const find = (id: number) => first(db().select().from(companyDocuments).where(eq(companyDocuments.id, id)));
export async function insert(data: DocumentInput, createdBy: string) {
  const [row] = await db().insert(companyDocuments).values({ ...data, createdBy, createdAt: nowStr() }).returning();
  return row;
}
export const update = (id: number, data: Partial<DocumentInput> & { status?: ActiveStatus }) => db().update(companyDocuments).set({ ...data, updatedAt: nowStr() }).where(eq(companyDocuments.id, id));
export const remove = (id: number) => db().delete(companyDocuments).where(eq(companyDocuments.id, id));

export const versionsOf = (documentId: number) => db().select().from(companyDocumentVersions).where(eq(companyDocumentVersions.documentId, documentId)).orderBy(desc(companyDocumentVersions.version));
export const versionsOfMany = (ids: number[]) =>
  ids.length ? db().select().from(companyDocumentVersions).where(inArray(companyDocumentVersions.documentId, ids)).orderBy(desc(companyDocumentVersions.version)) : Promise.resolve([]);
export async function insertVersion(values: Omit<typeof companyDocumentVersions.$inferInsert, 'id' | 'createdAt'>) {
  const [row] = await db().insert(companyDocumentVersions).values({ ...values, createdAt: nowStr() }).returning();
  return row;
}
