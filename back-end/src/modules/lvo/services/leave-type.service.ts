import type { Actor } from '../../../shared/actor.ts';
import { audit } from '../../../shared/audit.ts';
import { tx } from '../../../shared/db.ts';
import { fail, notFound } from '../../../shared/errors.ts';
import { assertWorkflow, type VersionInput } from '../../core/index.ts';
import type { ActiveStatus } from '../../core/models/schema.ts';
import * as forms from '../models/leave-form.repo.ts';
import * as repo from '../models/leave.repo.ts';
import { assertAttachable, type LeaveFormService } from './leave-form.service.ts';

type TypeInput = repo.LeaveTypeInput & { form?: VersionInput };

// Loại đơn nghỉ: người quản lý loại nghỉ thấy cả loại đã ngừng, người khác chỉ thấy loại đang dùng.
// Mỗi loại kèm form hiện hành để màn Tạo đơn từ vẽ form.
export function createLeaveTypeService({ leaveForms }: { leaveForms: LeaveFormService }) {
  async function list(actor: Actor) {
    const types = await repo.listTypes(actor.perms['lvo.leave_type'].create ? undefined : 'ACTIVE');
    return Promise.all(
      types.map(async (t) => {
        const row = await forms.current(t.id);
        return { ...t, version: row?.version ?? null, form: row?.form ?? null, binding: row?.binding ?? null, deletable: !t.isSystem && !(await repo.typeUsed(t.id)) };
      }),
    );
  }

  async function create(actor: Actor, { form, ...input }: TypeInput) {
    await assertWorkflow(input.workflowId);
    return tx(async () => {
      const row = await repo.insertType(input);
      await audit(actor, 'Tạo loại nghỉ', 'lvo.leave_type', row.id, null, input);
      if (form) await leaveForms.save(actor, row.id, form);
      else await leaveForms.addDefault(row.id);
      assertAttachable(input.requireAttachment ?? false, (await forms.current(row.id))!.binding);
      return row;
    });
  }

  async function update(actor: Actor, id: number, { form, ...input }: TypeInput) {
    await assertWorkflow(input.workflowId);
    await tx(async () => {
      await repo.updateType(id, input);
      if (form) await leaveForms.save(actor, id, form);
      assertAttachable(input.requireAttachment ?? false, (await forms.current(id))?.binding ?? {});
      await audit(actor, 'Sửa loại nghỉ', 'lvo.leave_type', id, null, input);
    });
    return repo.findType(id);
  }

  async function setStatus(actor: Actor, id: number, status: ActiveStatus) {
    const row = (await repo.findType(id)) ?? notFound('Loại nghỉ');
    if (row.isSystem && status !== 'ACTIVE') fail('VALIDATION', 'Nghỉ phép năm là loại gốc của đơn nghỉ, không ngừng dùng được.');
    await repo.updateType(id, { status });
    await audit(actor, 'Đổi trạng thái loại nghỉ', 'lvo.leave_type', id, null, status);
    return repo.findType(id);
  }

  // Chủ dự án chốt 22/12/2026: loại gốc không xóa; loại đã có đơn chỉ ngừng dùng để giữ lịch sử.
  async function remove(actor: Actor, id: number) {
    const row = (await repo.findType(id)) ?? notFound('Loại nghỉ');
    if (row.isSystem) fail('VALIDATION', 'Nghỉ phép năm là loại gốc của đơn nghỉ, không xóa được.');
    if (await repo.typeUsed(id)) fail('VALIDATION', 'Loại đơn đã có đơn sử dụng, chỉ ngừng dùng được.');
    await tx(async () => {
      await forms.removeAll(id);
      await repo.deleteType(id);
      await audit(actor, 'Xóa loại nghỉ', 'lvo.leave_type', id, row, null);
    });
  }

  return { list, create, update, setStatus, remove };
}

export type LeaveTypeService = ReturnType<typeof createLeaveTypeService>;
