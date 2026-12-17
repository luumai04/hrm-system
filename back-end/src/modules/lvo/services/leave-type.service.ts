import type { Actor } from '../../../shared/actor.ts';
import { audit } from '../../../shared/audit.ts';
import { assertWorkflow, checkLayout } from '../../core/index.ts';
import type { ActiveStatus } from '../../core/models/schema.ts';
import * as repo from '../models/leave.repo.ts';

// Loại đơn nghỉ: người quản lý loại nghỉ thấy cả loại đã ngừng, người khác chỉ thấy loại đang dùng.
export function createLeaveTypeService() {
  async function list(actor: Actor) {
    return repo.listTypes(actor.perms['lvo.leave_type'].create ? undefined : 'ACTIVE');
  }

  async function create(actor: Actor, data: repo.LeaveTypeInput) {
    await assertWorkflow(data.workflowId);
    const input = { ...data, fields: checkLayout(data.fields ?? []) };
    const row = await repo.insertType(input);
    await audit(actor, 'Tạo loại nghỉ', 'lvo.leave_type', row.id, null, input);
    return row;
  }

  async function update(actor: Actor, id: number, data: repo.LeaveTypeInput) {
    await assertWorkflow(data.workflowId);
    const input = { ...data, fields: data.fields && checkLayout(data.fields) };
    await repo.updateType(id, input);
    await audit(actor, 'Sửa loại nghỉ', 'lvo.leave_type', id, null, input);
    return repo.findType(id);
  }

  async function setStatus(actor: Actor, id: number, status: ActiveStatus) {
    await repo.updateType(id, { status });
    await audit(actor, 'Đổi trạng thái loại nghỉ', 'lvo.leave_type', id, null, status);
    return repo.findType(id);
  }

  return { list, create, update, setStatus };
}

export type LeaveTypeService = ReturnType<typeof createLeaveTypeService>;
