import { fail, notFound } from '../../../shared/errors.ts';
import { createVersioning, defaultVersion, type CoreApi, type VersionContent } from '../../core/index.ts';
import * as forms from '../models/leave-form.repo.ts';
import * as repo from '../models/leave.repo.ts';

const FN = 'lvo.leave_type';

// Loại bắt buộc đính kèm thì form phải có chỗ đính kèm (chủ dự án chốt 21/12/2026).
export const assertAttachable = (requireAttachment: boolean, binding: Record<string, string>) => {
  if (requireAttachment && !binding.files) fail('VALIDATION', 'Loại nghỉ bắt buộc đính kèm nên biểu mẫu phải có trường tệp đính kèm gắn với Đính kèm.');
};

// Phiên bản form của loại nghỉ: bảng riêng của LVO, cách lưu và khôi phục dùng chung với loại đơn ở CORE.
export function createLeaveFormService({ core }: { core: Pick<CoreApi, 'formTemplate' | 'formTemplateOf' | 'formSpec'> }) {
  const versioning = createVersioning({
    fn: FN,
    async specOf(typeId) {
      (await repo.findType(typeId)) ?? notFound('Loại nghỉ');
      return core.formSpec('leave');
    },
    async check(typeId, content: VersionContent) {
      assertAttachable(Boolean((await repo.findType(typeId))?.requireAttachment), content.binding);
    },
    current: forms.current,
    find: forms.find,
    list: forms.list,
    insert: forms.insert,
  });

  // Loại nghỉ chưa có phiên bản (loại có sẵn, loại HR tạo không kèm form) dùng form mặc định của đơn nghỉ.
  async function addDefault(typeId: number) {
    if (!(await forms.current(typeId))) await forms.insert(typeId, 1, defaultVersion(core.formTemplate('leave')!), 'Hệ thống');
  }

  async function ensureForms() {
    for (const type of await repo.listTypes()) await addDefault(type.id);
  }

  return { ...versioning, addDefault, ensureForms, currentRow: forms.current, template: () => core.formTemplateOf('leave') };
}

export type LeaveFormService = ReturnType<typeof createLeaveFormService>;
