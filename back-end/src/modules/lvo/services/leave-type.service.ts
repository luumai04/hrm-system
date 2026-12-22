import type { Actor } from '../../../shared/actor.ts';
import { audit } from '../../../shared/audit.ts';
import { tx } from '../../../shared/db.ts';
import { assertWorkflow, checkLayout, type VersionInput } from '../../core/index.ts';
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
        return { ...t, version: row?.version ?? null, form: row?.form ?? null, binding: row?.binding ?? null };
      }),
    );
  }

  async function create(actor: Actor, { form, ...data }: TypeInput) {
    await assertWorkflow(data.workflowId);
    const input = { ...data, fields: checkLayout(data.fields ?? []) };
    return tx(async () => {
      const row = await repo.insertType(input);
      await audit(actor, 'Tạo loại nghỉ', 'lvo.leave_type', row.id, null, input);
      if (form) await leaveForms.save(actor, row.id, form);
      else await leaveForms.migrate(row.id);
      // Form mặc định có Đính kèm nhưng trường cũ có thể xếp khác: kiểm tra lại sau khi có phiên bản.
      assertAttachable(input.requireAttachment ?? false, (await forms.current(row.id))!.binding);
      return row;
    });
  }

  async function update(actor: Actor, id: number, { form, ...data }: TypeInput) {
    await assertWorkflow(data.workflowId);
    const input = { ...data, fields: data.fields && checkLayout(data.fields) };
    await tx(async () => {
      await repo.updateType(id, input);
      if (form) await leaveForms.save(actor, id, form);
      assertAttachable(input.requireAttachment ?? false, (await forms.current(id))?.binding ?? {});
      await audit(actor, 'Sửa loại nghỉ', 'lvo.leave_type', id, null, input);
    });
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
