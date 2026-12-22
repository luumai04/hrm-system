import type { Actor } from '../../../shared/actor.ts';
import { tx } from '../../../shared/db.ts';
import { fail } from '../../../shared/errors.ts';
import { ATTACHMENT, checkFiles, saveFile, type UploadedFile } from '../../../shared/files.ts';
import * as employees from '../models/employee.repo.ts';
import * as repo from '../models/request-value.repo.ts';
import { scopeIds } from './access.ts';
import { canSeeRequestFields } from './approval.ts';

// Người chọn được ở trường "Chọn nhân viên": đồng nghiệp cùng phòng và người trong phạm vi dữ liệu (như lịch nghỉ, F06.2).
// team: chỉ bản thân và nhân viên trực tiếp, cho trường chọn người làm thêm, người đi Onsite cùng.
export async function requestPeople(actor: Actor, team = false) {
  if (team) {
    if (!actor.employeeId) return [];
    const ids = [actor.employeeId, ...(await employees.directReports(actor.employeeId)).map((e) => e.id)];
    return (await employees.activeAmong(ids)).map((r) => ({ id: r.id, code: r.code, fullName: r.fullName }));
  }
  const scope = await scopeIds(actor, 'core.employee');
  const department = actor.departmentId ? await employees.activeIdsInDepartments([actor.departmentId]) : [];
  const rows = await employees.activeAmong(scope && [...new Set([...scope, ...department])]);
  return rows.map((r) => ({ id: r.id, code: r.code, fullName: r.fullName }));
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
