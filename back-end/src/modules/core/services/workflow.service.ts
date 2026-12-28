import { t } from '../../../shared/i18n/index.ts';
import type { Actor } from '../../../shared/actor.ts';
import { audit } from '../../../shared/audit.ts';
import { tx } from '../../../shared/db.ts';
import { fail, notFound } from '../../../shared/errors.ts';
import * as repo from '../models/approval.repo.ts';
import * as employees from '../models/employee.repo.ts';
import * as versions from '../models/form-version.repo.ts';
import { defaultLevels, levelsFromSteps } from '../models/policy.ts';
import type { ActiveStatus, ApprovalType, WorkflowLevel } from '../models/schema.ts';
import { SEED_TYPES, type SeedType } from '../models/seed-types.ts';
import { defaultVersion, type FormVersionService, type VersionInput } from './form-version.service.ts';
import { APPROVAL_TYPES, GROUP_LABELS, REQUEST_BASES } from '../../../shared/request-bases.ts';

const FN = 'core.approval';
export const MAX_LEVELS = 5;
const MAX_APPROVERS = 10;

export interface RequestTypeInput {
  code: string;
  name: string;
  base: ApprovalType;
  description: string | null;
  status: ActiveStatus;
  // Form của loại đơn: không gửi thì loại mới dùng form mặc định, loại đang sửa giữ form đang dùng.
  form?: VersionInput;
}

// --- Quy trình duyệt của từng loại (chủ dự án chốt 24/12/2026) -----------------------
// Mỗi loại đơn, loại nghỉ có quy trình riêng, sửa ở trang chi tiết loại; không còn danh mục dùng chung.
// Dòng có defaultFor là quy trình của loại hệ thống, của nhu cầu tuyển dụng và thư mời nhận việc.

async function assertLevels(levels: WorkflowLevel[]) {
  if (!levels.length || levels.length > MAX_LEVELS) fail('VALIDATION', t('Quy trình duyệt có từ 1 đến {MAX_LEVELS} cấp.', { MAX_LEVELS }));
  const roleIds = new Set((await repo.roleList()).map((r) => r.id));
  if (levels[0].when) fail('VALIDATION', 'Cấp 1 luôn áp dụng nên không đặt điều kiện.');
  for (const [index, level] of levels.entries()) {
    if (level.when && !(level.when.min > 0)) fail('VALIDATION', t('Cấp {index}: ngưỡng của điều kiện phải lớn hơn 0.', { index: index + 1 }));
    if (!level.approvers.length || level.approvers.length > MAX_APPROVERS) fail('VALIDATION', t('Cấp {index} cần từ 1 đến {MAX_APPROVERS} người duyệt.', { index: index + 1, MAX_APPROVERS }));
    for (const a of level.approvers) {
      if (a.kind === 'ROLE' && !(a.roleId && roleIds.has(a.roleId))) fail('VALIDATION', t('Cấp {index}: hãy chọn vai trò duyệt.', { index: index + 1 }));
      if (a.kind === 'EMPLOYEE' && (!a.employeeId || (await employees.findLite(a.employeeId))?.status !== 'ACTIVE')) fail('VALIDATION', t('Cấp {index}: người duyệt cụ thể phải là nhân viên đang làm việc.', { index: index + 1 }));
    }
  }
}

// Chỉ giữ trường cần cho từng kiểu người duyệt.
const clean = (levels: WorkflowLevel[]): WorkflowLevel[] =>
  levels.map((l) => ({
    mode: l.mode,
    ...(l.when ? { when: { field: l.when.field, min: l.when.min } } : {}),
    approvers: l.approvers.map((a) => (a.kind === 'ROLE' ? { kind: a.kind, roleId: a.roleId } : a.kind === 'EMPLOYEE' ? { kind: a.kind, employeeId: a.employeeId } : { kind: a.kind })),
  }));

// Bản chép quy trình cho một loại mới hoặc loại đang dùng chung quy trình với loại khác.
export async function copyWorkflow(sourceId: number, name: string) {
  const source = (await repo.findWorkflow(sourceId)) ?? notFound('Quy trình duyệt');
  return (await repo.insertWorkflow({ name, description: null, levels: structuredClone(source.levels) })).id;
}

// Xóa loại thì xóa luôn quy trình của nó; quy trình mặc định giữ lại.
export async function deleteOwnWorkflow(id: number) {
  if (!(await repo.findWorkflow(id))?.defaultFor) await repo.deleteWorkflow(id);
}

export async function workflowLevels(workflowId: number) {
  return { levels: ((await repo.findWorkflow(workflowId)) ?? notFound('Quy trình duyệt')).levels };
}

export async function saveWorkflowLevels(actor: Actor, workflowId: number, levels: WorkflowLevel[], what: string) {
  await assertLevels(levels);
  const before = (await repo.findWorkflow(workflowId)) ?? notFound('Quy trình duyệt');
  const values = { name: before.name, description: before.description, levels: clean(levels) };
  await repo.updateWorkflow(workflowId, values);
  await audit(actor, `Sửa quy trình duyệt ${what}`, FN, workflowId, before.levels, values.levels);
  return { levels: values.levels };
}

// Quy trình loại đơn đang giữ, để LVO không dùng chung với loại nghỉ.
export const requestTypeWorkflowIds = async () => new Set((await repo.listRequestTypes()).map((item) => item.workflowId));

export interface WorkflowOwner {
  id: number;
  name: string;
  isSystem: boolean;
  workflowId: number | null;
}

// Chạy khi khởi động: loại đang dùng chung quy trình với loại khác (taken), loại chưa có quy trình (dùng quy trình mặc định
// của đơn gốc) và loại không phải hệ thống mà đang dùng quy trình mặc định thì nhận một bản chép. Loại hệ thống giữ quy trình mặc định.
export async function separateWorkflows(owners: WorkflowOwner[], taken: Set<number>, fallbackId: number, assign: (ownerId: number, workflowId: number) => Promise<unknown>) {
  const defaults = new Set((await repo.listWorkflows()).filter((w) => w.defaultFor).map((w) => w.id));
  for (const owner of [...owners].sort((a, b) => Number(b.isSystem) - Number(a.isSystem))) {
    const current = owner.workflowId ?? fallbackId;
    const own = !taken.has(current) && (!defaults.has(current) || (owner.isSystem && current === fallbackId));
    const id = own ? current : await copyWorkflow(current, owner.name);
    if (id !== owner.workflowId) await assign(owner.id, id);
    taken.add(id);
  }
}

export type WorkflowService = ReturnType<typeof createWorkflowService>;

// Loại đơn (chủ dự án chốt 13/12/2026), mỗi loại tự có quy trình duyệt (chốt 24/12/2026).
export function createWorkflowService({ formVersions }: { formVersions: FormVersionService }) {
  // Chạy mỗi lần khởi động: mỗi loại gốc có một quy trình mặc định (lấy từ chuỗi duyệt cũ nếu HR đã thiết lập) và một loại hệ thống.
  async function seed() {
    const roles = await repo.roleList();
    const roleIdOf = (code: string) => roles.find((r) => r.code === code)!.id;
    const legacy = new Map((await repo.listPolicies()).map((p) => [p.requestType, p.steps]));
    for (const type of APPROVAL_TYPES) {
      if (await repo.findDefaultWorkflow(type)) continue;
      const steps = legacy.get(type);
      const levels = steps ? levelsFromSteps(steps, roleIdOf) : defaultLevels(type, roleIdOf('HR'), roleIdOf('BOARD'));
      await repo.insertWorkflow({ name: `Mặc định: ${REQUEST_BASES[type].label}`, description: null, levels, defaultFor: type });
    }
    for (const { base, system, extras = [] } of SEED_TYPES) {
      if (await repo.findSystemType(base)) continue;
      const workflowId = (await repo.findDefaultWorkflow(base))!.id;
      await addSeedType(base, system, workflowId, true);
      // Tạo một lần cùng loại hệ thống; HR đổi tên hay ngừng dùng thì không tạo lại.
      for (const extra of extras) {
        if ((await repo.typeTaken('code', extra.code)) || (await repo.typeTaken('name', extra.name))) continue;
        await addSeedType(base, extra, workflowId, false);
      }
    }
    // Loại có sẵn không có trường thêm dùng form mặc định của đơn gốc.
    await formVersions.ensureForms();
    const types = await repo.listRequestTypes();
    const taken = new Set<number>();
    for (const base of new Set(types.map((item) => item.base))) {
      const fallbackId = (await repo.findDefaultWorkflow(base))!.id;
      await separateWorkflows(types.filter((item) => item.base === base), taken, fallbackId, (id, workflowId) => repo.setRequestTypeWorkflow(id, workflowId));
    }
  }

  // Loại có sẵn có trường thêm: form mặc định của đơn gốc nối thêm các trường đó thành phiên bản 1.
  async function addSeedType(base: ApprovalType, item: SeedType, workflowId: number, isSystem: boolean) {
    const row = await repo.insertRequestType({ code: item.code, name: item.name, base, workflowId, description: null, isSystem });
    if (!item.fields) return;
    const content = defaultVersion(formVersions.templateFor(base)!);
    content.form.fields.push(...structuredClone(item.fields));
    await versions.insert(row.id, 1, { ...content, binding: { ...content.binding, ...item.binding } }, 'Hệ thống');
  }

  // Loại đơn đã có đơn dùng: CORE tự kiểm bảng của mình, ATT và LVO đăng ký cách kiểm bảng đơn của module đó.
  const usageChecks: ((typeId: number) => Promise<boolean>)[] = [repo.typeUsedInCore];
  const registerTypeUsage = (check: (typeId: number) => Promise<boolean>) => void usageChecks.push(check);
  async function typeUsed(id: number) {
    for (const check of usageChecks) if (await check(id)) return true;
    return false;
  }

  async function listTypes() {
    return Promise.all(
      (await repo.listRequestTypes()).map(async (item) => ({
        ...item,
        group: REQUEST_BASES[item.base].group,
        groupLabel: t(GROUP_LABELS[REQUEST_BASES[item.base].group]),
        baseLabel: t(REQUEST_BASES[item.base].label),
        deletable: !item.isSystem && !(await typeUsed(item.id)),
      })),
    );
  }

  // Chủ dự án chốt 22/12/2026: loại gốc không xóa; loại đã có đơn chỉ ngừng dùng để giữ lịch sử.
  async function deleteType(actor: Actor, id: number) {
    const row = (await repo.findRequestType(id)) ?? notFound('Loại đơn');
    if (row.isSystem) fail('VALIDATION', 'Loại gốc của đơn gốc không xóa được.');
    if (await typeUsed(id)) fail('VALIDATION', 'Loại đơn đã có đơn sử dụng, chỉ ngừng sử dụng được.');
    await tx(async () => {
      await versions.removeAll(id);
      await repo.deleteRequestType(id);
      await deleteOwnWorkflow(row.workflowId);
      await audit(actor, 'Xóa loại đơn', FN, id, row, null);
    });
  }

  // Loại đơn đang dùng, cho form tạo đơn.
  // Kèm form hiện hành (null khi loại đơn chưa chuyển sang form mới) để màn tạo đơn vẽ đúng.
  async function activeTypes(base?: ApprovalType) {
    const list = (await repo.listRequestTypes()).filter((item) => (!base || item.base === base) && item.status === 'ACTIVE');
    return Promise.all(
      list.map(async (item) => {
        const row = await versions.current(item.id);
        return { id: item.id, code: item.code, name: item.name, base: item.base, description: item.description, isSystem: item.isSystem, groupLabel: t(GROUP_LABELS[REQUEST_BASES[item.base].group]), version: row?.version ?? null, form: row?.form ?? null, binding: row?.binding ?? null, effectConfig: row?.effectConfig ?? {} };
      }),
    );
  }
  const roles = async () => (await repo.roleList()).map((r) => ({ id: r.id, name: t(r.name) }));

  async function saveType(actor: Actor, id: number | null, input: RequestTypeInput) {
    if (input.base === 'leave') fail('VALIDATION', 'Loại nghỉ tạo ở mục Loại nghỉ vì có thuộc tính riêng (có lương, trừ phép...).');
    // Đề nghị cập nhật hồ sơ gửi từ trang hồ sơ, không chọn loại: chỉ có loại hệ thống, HR đổi quy trình của loại đó.
    if (id === null && input.base === 'profile') fail('VALIDATION', 'Cập nhật hồ sơ chỉ có một loại; hãy đổi quy trình duyệt của loại Cập nhật hồ sơ.');
    if (await repo.typeTaken('code', input.code, id ?? undefined)) fail('VALIDATION', 'Mã loại đơn đã có.');
    if (await repo.typeTaken('name', input.name, id ?? undefined)) fail('VALIDATION', 'Tên loại đơn đã có.');
    const values = { code: input.code, name: input.name, description: input.description, status: input.status };
    const withForm = REQUEST_BASES[input.base].hasForm;
    if (id === null) {
      return tx(async () => {
        // Loại mới bắt đầu bằng bản chép quy trình của loại gốc cùng đơn gốc.
        const system = (await repo.findSystemType(input.base)) ?? notFound('Loại gốc');
        const row = await repo.insertRequestType({ ...values, base: input.base, workflowId: await copyWorkflow(system.workflowId, input.name) });
        await audit(actor, 'Tạo loại đơn', FN, row.id, null, { ...values, base: input.base });
        if (withForm) {
          if (input.form) await formVersions.save(actor, row.id, input.form);
          else await formVersions.addDefault(row.id, input.base);
        }
        return row;
      });
    }
    const before = (await repo.findRequestType(id)) ?? notFound('Loại đơn');
    // Loại hệ thống dùng cho đơn cũ và khi người gửi không chọn loại, nên luôn phải dùng được.
    if (before.isSystem && input.status !== 'ACTIVE') fail('VALIDATION', 'Loại đơn hệ thống không ngừng sử dụng được.');
    await tx(async () => {
      await repo.updateRequestType(id, values);
      if (withForm && input.form) await formVersions.save(actor, id, input.form);
    });
    await audit(actor, 'Sửa loại đơn', FN, id, before, values);
    return (await repo.findRequestType(id))!;
  }

  // Quy trình của một loại đơn, cho tab Quy trình duyệt.
  async function typeWorkflow(id: number) {
    return workflowLevels(((await repo.findRequestType(id)) ?? notFound('Loại đơn')).workflowId);
  }
  async function saveTypeWorkflow(actor: Actor, id: number, levels: WorkflowLevel[]) {
    const type = (await repo.findRequestType(id)) ?? notFound('Loại đơn');
    return saveWorkflowLevels(actor, type.workflowId, levels, `loại đơn ${type.name}`);
  }

  // Quy trình của nhu cầu tuyển dụng và thư mời nhận việc, sửa ở Cấu hình > Tuyển dụng.
  const REC_FLOWS: ApprovalType[] = ['hiring-request', 'offer'];
  async function recWorkflow(type: ApprovalType) {
    if (!REC_FLOWS.includes(type)) notFound('Quy trình duyệt');
    return workflowLevels((await repo.findDefaultWorkflow(type))!.id);
  }
  async function saveRecWorkflow(actor: Actor, type: ApprovalType, levels: WorkflowLevel[]) {
    if (!REC_FLOWS.includes(type)) notFound('Quy trình duyệt');
    return saveWorkflowLevels(actor, (await repo.findDefaultWorkflow(type))!.id, levels, REQUEST_BASES[type].label.toLowerCase());
  }

  return { seed, typeWorkflow, saveTypeWorkflow, recWorkflow, saveRecWorkflow, listTypes, activeTypes, roles, saveType, deleteType, registerTypeUsage };
}
