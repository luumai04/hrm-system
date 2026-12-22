import { and, eq, inArray, sql } from 'drizzle-orm';
import { db, first } from '../../../shared/db.ts';
import { files } from '../../../shared/schema.ts';
import type { FieldValue } from './request-fields.ts';
import { requestValues, type ApprovalType } from './schema.ts';

export const insert = (requestType: ApprovalType, requestId: number, fields: FieldValue[], versionId: number | null = null) => db().insert(requestValues).values({ requestType, requestId, fields, versionId });

// Phần trường thêm hiển thị cho người xem: bỏ những giá trị nghiệp vụ của đơn đã tự hiển thị.
export const shown = (fields: FieldValue[]) => fields.filter((f) => !f.param);

// Bản chụp của một đơn kèm phiên bản form lúc gửi; xóa để thay khi người gửi sửa đơn đang chờ.
const ofRequest = (type: ApprovalType, requestId: number) => and(eq(requestValues.requestType, type), eq(requestValues.requestId, requestId));
export const rowOf = (type: ApprovalType, requestId: number) => first(db().select().from(requestValues).where(ofRequest(type, requestId)));
export const remove = (type: ApprovalType, requestId: number) => db().delete(requestValues).where(ofRequest(type, requestId));

export const valuesOf = async (type: ApprovalType, requestId: number) =>
  (await first(db().select({ fields: requestValues.fields }).from(requestValues).where(and(eq(requestValues.requestType, type), eq(requestValues.requestId, requestId)))))?.fields ?? [];

export async function valuesOfMany(type: ApprovalType, requestIds: number[]) {
  if (!requestIds.length) return new Map<number, FieldValue[]>();
  const rows = await db().select().from(requestValues).where(and(eq(requestValues.requestType, type), inArray(requestValues.requestId, requestIds)));
  return new Map(rows.map((r) => [r.requestId, r.fields]));
}

// Các đơn có trường file chứa file này, để biết ai được mở file.
export const requestsWithFile = (fileId: number) =>
  db()
    .select({ type: requestValues.requestType, id: requestValues.requestId })
    .from(requestValues)
    .where(sql`${requestValues.fields} @> ${JSON.stringify([{ type: 'file', value: [fileId] }])}::jsonb`);

// File người này đã tải lên cho trường của đơn.
export const uploadsOf = (userId: number | null, fileIds: number[]) =>
  db()
    .select({ id: files.id, name: files.name })
    .from(files)
    .where(and(eq(files.ownerType, 'request-field'), eq(files.ownerId, userId ?? 0), inArray(files.id, fileIds)));
