import type { Actor } from '../../../shared/actor.ts';
import { tx } from '../../../shared/db.ts';
import { fail } from '../../../shared/errors.ts';
import { ATTACHMENT, checkFiles, saveFile, type UploadedFile } from '../../../shared/files.ts';
import * as approvals from '../models/approval.repo.ts';
import * as employees from '../models/employee.repo.ts';
import { customFields, readValues, type LayoutItem } from '../models/request-fields.ts';
import * as repo from '../models/request-value.repo.ts';
import type { ApprovalType } from '../models/schema.ts';
import { scopeIds } from './access.ts';
import { canSeeRequestFields } from './approval.ts';

export const typeLayout = async (requestTypeId: number | null): Promise<LayoutItem[]> => (requestTypeId ? ((await approvals.findRequestType(requestTypeId))?.fields ?? []) : []);

// Người chọn được ở trường "Chọn nhân viên": đồng nghiệp cùng phòng và người trong phạm vi dữ liệu (như lịch nghỉ, F06.2).
export async function requestPeople(actor: Actor) {
  const scope = await scopeIds(actor, 'core.employee');
  const department = actor.departmentId ? await employees.activeIdsInDepartments([actor.departmentId]) : [];
  const rows = await employees.activeAmong(scope && [...new Set([...scope, ...department])]);
  return rows.map((r) => ({ id: r.id, code: r.code, fullName: r.fullName }));
}

// Gọi trong transaction tạo đơn, ngay sau khi có mã đơn và trước khi báo người duyệt (cấp duyệt có thể tùy số tiền).
export async function saveRequestFields(actor: Actor, type: ApprovalType, requestId: number, layout: LayoutItem[], extra?: Record<string, unknown>) {
  const values = readValues(layout, extra);
  for (const field of values) {
    if (field.type === 'employee') {
      const person = (await requestPeople(actor)).find((p) => p.id === field.value);
      if (!person) fail('VALIDATION', `${field.label}: hãy chọn nhân viên trong danh sách.`);
      field.text = person!.fullName;
    }
    if (field.type === 'file') {
      const ids = field.value as number[];
      const rows = await repo.uploadsOf(actor.id, ids);
      if (rows.length !== ids.length) fail('VALIDATION', `${field.label}: file đính kèm không hợp lệ, hãy tải lại.`);
      field.files = rows;
      field.text = rows.map((r) => r.name).join(', ');
    }
  }
  if (values.length) await repo.insert(type, requestId, values);
}

// Trợ lý AI chưa điền được trường riêng, nên loại đơn có trường bắt buộc phải tạo trên màn hình.
export function assertNoRequiredFields(layout: LayoutItem[]) {
  const required = customFields(layout).filter((f) => f.required);
  if (required.length) fail('VALIDATION', `Loại đơn này cần điền thêm ${required.map((f) => f.label).join(', ')}. Hãy tạo đơn trên màn hình Đơn từ.`);
}

// File của trường đơn: ownerId là tài khoản tải lên, chưa gắn với đơn nào cho tới khi gửi.
export async function uploadRequestFiles(actor: Actor, list: UploadedFile[]) {
  if (!list.length) fail('FILE', 'Hãy chọn file cần đính kèm.');
  checkFiles(list, ATTACHMENT);
  return tx(async () => {
    const saved: { id: number }[] = [];
    for (const file of list) saved.push({ id: await saveFile(actor, file, 'request-field', actor.id) });
    return saved;
  });
}

// Người tải lên, hoặc người xem được một đơn có đính file này.
export async function canReadRequestFile(actor: Actor, uploaderId: number, fileId: number) {
  if (actor.id === uploaderId) return true;
  for (const request of await repo.requestsWithFile(fileId)) if (await canSeeRequestFields(actor, request.type, request.id)) return true;
  return false;
}
