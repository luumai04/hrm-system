import { and, eq, inArray, isNull, lt } from 'drizzle-orm';
import { db } from '../../../shared/db.ts';
import { auditLogs } from '../../../shared/schema.ts';
import { contracts, employeeHistory, employees, hrServiceRequests, profileRequests, proposalRequests, requestValues, resignationRequests, type ApprovalType } from './schema.ts';

// Người đã nghỉ việc trước một ngày mà hồ sơ chưa ẩn danh.
export const resignedBefore = (date: string) =>
  db().select({ id: employees.id, code: employees.code, fullName: employees.fullName, resignDate: employees.resignDate }).from(employees).where(and(eq(employees.status, 'RESIGNED'), isNull(employees.anonymizedAt), lt(employees.resignDate, date)));

export const clearHistory = (employeeId: number, fields: string[]) =>
  db().update(employeeHistory).set({ oldValue: null, newValue: null, note: null }).where(and(eq(employeeHistory.employeeId, employeeId), inArray(employeeHistory.field, fields)));
export const clearContracts = (employeeId: number) => db().update(contracts).set({ fileId: null, note: null }).where(eq(contracts.employeeId, employeeId));
// Nhật ký giữ lại ai làm gì lúc nào, chỉ bỏ nội dung cũ, mới có thông tin cá nhân.
export const clearAudit = (employeeId: number) => db().update(auditLogs).set({ oldValue: null, newValue: null }).where(and(eq(auditLogs.objectType, 'employee'), eq(auditLogs.objectId, String(employeeId))));

// Bản chụp nội dung form của các đơn; trả về id file đính kèm để xóa.
export async function eraseRequestValues(type: ApprovalType, requestIds: number[]) {
  if (!requestIds.length) return [];
  const rows = await db().delete(requestValues).where(and(eq(requestValues.requestType, type), inArray(requestValues.requestId, requestIds))).returning({ fields: requestValues.fields });
  return rows.flatMap((r) => r.fields).flatMap((f) => (f.files ?? []).map((file) => file.id));
}

// Đơn nhân sự của người này: bỏ lý do và nội dung, giữ mã đơn, trạng thái.
export async function eraseRequests(employeeId: number, blank: string) {
  const profiles = (await db().update(profileRequests).set({ changes: [], note: null, decisionReason: null }).where(eq(profileRequests.employeeId, employeeId)).returning({ id: profileRequests.id })).map((r) => r.id);
  const fileIds = await eraseRequestValues('profile', profiles);
  for (const [type, table] of [['resignation', resignationRequests], ['proposal', proposalRequests], ['hr-service', hrServiceRequests]] as const) {
    const ids = (await db().update(table).set({ reason: blank, decisionReason: null }).where(eq(table.employeeId, employeeId)).returning({ id: table.id })).map((r) => r.id);
    fileIds.push(...(await eraseRequestValues(type, ids)));
  }
  return { profiles, fileIds };
}
