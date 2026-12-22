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
import type { WorkflowUsagePort } from '../ports.ts';
import { defaultVersion, FORM_BASES, type FormVersionService, type VersionInput } from './form-version.service.ts';
import { APPROVAL_TYPES, APPROVER_KINDS, GROUP_LABELS, GROUP_OF } from './approval.ts';

const FN = 'core.approval';
export const MAX_LEVELS = 5;
const MAX_APPROVERS = 10;

export interface WorkflowInput {
  name: string;
  description: string | null;
  levels: WorkflowLevel[];
}

export interface RequestTypeInput {
  code: string;
  name: string;
  base: ApprovalType;
  workflowId: number;
  description: string | null;
  status: ActiveStatus;
  // Form của loại đơn: không gửi thì loại mới dùng form mặc định, loại đang sửa giữ form đang dùng.
  form?: VersionInput;
}

const conditionText = (when: WorkflowLevel['when']) => {
  if (!when) return '';
  const min = when.min.toLocaleString('vi-VN');
  return when.field === 'days' ? ` (khi nghỉ từ ${min} ngày)` : ` (khi số tiền từ ${min} đ)`;
};

export type WorkflowService = ReturnType<typeof createWorkflowService>;

// Danh mục quy trình duyệt và loại đơn (chủ dự án chốt 13/12/2026): HR tạo quy trình có tên, mỗi loại đơn chọn một quy trình.
export function createWorkflowService({ usage, formVersions }: { usage: WorkflowUsagePort; formVersions: FormVersionService }) {
  // Chạy mỗi lần khởi động: mỗi loại gốc có một quy trình mặc định (lấy từ chuỗi duyệt cũ nếu HR đã thiết lập) và một loại hệ thống.
  async function seed() {
    const roles = await repo.roleList();
    const roleIdOf = (code: string) => roles.find((r) => r.code === code)!.id;
    const legacy = new Map((await repo.listPolicies()).map((p) => [p.requestType, p.steps]));
    for (const type of Object.keys(APPROVAL_TYPES) as ApprovalType[]) {
      if (await repo.findDefaultWorkflow(type)) continue;
      const steps = legacy.get(type);
      const levels = steps ? levelsFromSteps(steps, roleIdOf) : defaultLevels(type, roleIdOf('HR'), roleIdOf('BOARD'));
      await repo.insertWorkflow({ name: `Mặc định: ${APPROVAL_TYPES[type]}`, description: null, levels, defaultFor: type });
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
  }

  // Loại có sẵn có trường thêm: form mặc định của đơn gốc nối thêm các trường đó thành phiên bản 1.
  async function addSeedType(base: ApprovalType, t: SeedType, workflowId: number, isSystem: boolean) {
    const row = await repo.insertRequestType({ code: t.code, name: t.name, base, workflowId, description: null, isSystem });
    if (!t.fields) return;
    const content = defaultVersion(formVersions.templateFor(base)!);
    content.form.fields.push(...structuredClone(t.fields));
    await versions.insert(row.id, 1, { ...content, binding: { ...content.binding, ...t.binding } }, 'Hệ thống');
  }

  async function assertLevels(levels: WorkflowLevel[]) {
    if (!levels.length || levels.length > MAX_LEVELS) fail('VALIDATION', `Quy trình duyệt có từ 1 đến ${MAX_LEVELS} cấp.`);
    const roleIds = new Set((await repo.roleList()).map((r) => r.id));
    if (levels[0].when) fail('VALIDATION', 'Cấp 1 luôn áp dụng nên không đặt điều kiện.');
    for (const [index, level] of levels.entries()) {
      if (level.when && !(level.when.min > 0)) fail('VALIDATION', `Cấp ${index + 1}: ngưỡng của điều kiện phải lớn hơn 0.`);
      if (!level.approvers.length || level.approvers.length > MAX_APPROVERS) fail('VALIDATION', `Cấp ${index + 1} cần từ 1 đến ${MAX_APPROVERS} người duyệt.`);
      for (const a of level.approvers) {
        if (a.kind === 'ROLE' && !(a.roleId && roleIds.has(a.roleId))) fail('VALIDATION', `Cấp ${index + 1}: hãy chọn vai trò duyệt.`);
        if (a.kind === 'EMPLOYEE' && (!a.employeeId || (await employees.findLite(a.employeeId))?.status !== 'ACTIVE')) fail('VALIDATION', `Cấp ${index + 1}: người duyệt cụ thể phải là nhân viên đang làm việc.`);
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

  async function usedBy(workflowId: number) {
    return [...(await repo.requestTypesUsing(workflowId)), ...(await usage.leaveTypesUsing(workflowId))];
  }

  async function listWorkflows() {
    const roleNames = new Map((await repo.roleList()).map((r) => [r.id, r.name]));
    const rows = await repo.listWorkflows();
    const names = await employees.namesByIds(rows.flatMap((w) => w.levels.flatMap((l) => l.approvers.flatMap((a) => (a.employeeId ? [a.employeeId] : [])))));
    const nameOf = (a: WorkflowLevel['approvers'][number]) =>
      a.kind === 'ROLE' ? (roleNames.get(a.roleId!) ?? '') : a.kind === 'EMPLOYEE' ? (names.get(a.employeeId!) ?? '') : APPROVER_KINDS[a.kind];
    return Promise.all(
      rows.map(async (w) => ({
        ...w,
        defaultLabel: w.defaultFor ? APPROVAL_TYPES[w.defaultFor] : null,
        summary: w.levels.map((l) => l.approvers.map(nameOf).join(l.mode === 'ANY' ? ' hoặc ' : ' và ') + conditionText(l.when)),
        usedBy: await usedBy(w.id),
      })),
    );
  }

  async function saveWorkflow(actor: Actor, id: number | null, input: WorkflowInput) {
    await assertLevels(input.levels);
    if (await repo.workflowNameTaken(input.name, id ?? undefined)) fail('VALIDATION', 'Tên quy trình đã có.');
    const values = { name: input.name, description: input.description, levels: clean(input.levels) };
    if (id === null) {
      const row = await repo.insertWorkflow(values);
      await audit(actor, 'Tạo quy trình duyệt', FN, row.id, null, values);
      return row;
    }
    const before = (await repo.findWorkflow(id)) ?? notFound('Quy trình duyệt');
    await repo.updateWorkflow(id, values);
    await audit(actor, 'Sửa quy trình duyệt', FN, id, before, values);
    return (await repo.findWorkflow(id))!;
  }

  async function deleteWorkflow(actor: Actor, id: number) {
    const row = (await repo.findWorkflow(id)) ?? notFound('Quy trình duyệt');
    if (row.defaultFor) fail('VALIDATION', 'Quy trình mặc định không xóa được; hãy sửa các cấp nếu cần.');
    const users = await usedBy(id);
    if (users.length) fail('VALIDATION', `Quy trình đang dùng cho ${users.join(', ')}. Hãy chọn quy trình khác cho các loại đơn này trước.`);
    await repo.deleteWorkflow(id);
    await audit(actor, 'Xóa quy trình duyệt', FN, id, row, null);
  }

  // Loại đơn đã có đơn dùng: CORE tự kiểm bảng của mình, ATT và LVO đăng ký cách kiểm bảng đơn của module đó.
  const usageChecks: ((typeId: number) => Promise<boolean>)[] = [repo.typeUsedInCore];
  const registerTypeUsage = (check: (typeId: number) => Promise<boolean>) => void usageChecks.push(check);
  async function typeUsed(id: number) {
    for (const check of usageChecks) if (await check(id)) return true;
    return false;
  }

  async function listTypes() {
    const workflows = new Map((await repo.listWorkflows()).map((w) => [w.id, w.name]));
    return Promise.all(
      (await repo.listRequestTypes()).map(async (t) => ({
        ...t,
        group: GROUP_OF[t.base],
        groupLabel: GROUP_LABELS[GROUP_OF[t.base]],
        baseLabel: APPROVAL_TYPES[t.base],
        workflowName: workflows.get(t.workflowId) ?? '',
        deletable: !t.isSystem && !(await typeUsed(t.id)),
      })),
    );
  }

  // Chủ dự án chốt 22/12/2026: loại gốc không xóa; loại đã có đơn chỉ ngừng dùng để giữ lịch sử.
  async function deleteType(actor: Actor, id: number) {
    const row = (await repo.findRequestType(id)) ?? notFound('Loại đơn');
    if (row.isSystem) fail('VALIDATION', 'Loại gốc của đơn gốc không xóa được.');
    if (await typeUsed(id)) fail('VALIDATION', 'Loại đơn đã có đơn sử dụng, chỉ ngừng dùng được.');
    await tx(async () => {
      await versions.removeAll(id);
      await repo.deleteRequestType(id);
      await audit(actor, 'Xóa loại đơn', FN, id, row, null);
    });
  }

  // Loại đơn đang dùng, cho form tạo đơn.
  // Kèm form hiện hành (null khi loại đơn chưa chuyển sang form mới) để màn tạo đơn vẽ đúng.
  async function activeTypes(base?: ApprovalType) {
    const list = (await repo.listRequestTypes()).filter((t) => (!base || t.base === base) && t.status === 'ACTIVE');
    return Promise.all(
      list.map(async (t) => {
        const row = await versions.current(t.id);
        return { id: t.id, code: t.code, name: t.name, base: t.base, description: t.description, isSystem: t.isSystem, groupLabel: GROUP_LABELS[GROUP_OF[t.base]], version: row?.version ?? null, form: row?.form ?? null, binding: row?.binding ?? null, effectConfig: row?.effectConfig ?? {} };
      }),
    );
  }
  const roles = async () => (await repo.roleList()).map((r) => ({ id: r.id, name: r.name }));

  async function saveType(actor: Actor, id: number | null, input: RequestTypeInput) {
    if (input.base === 'leave') fail('VALIDATION', 'Loại nghỉ tạo ở mục Loại nghỉ vì có thuộc tính riêng (có lương, trừ phép...).');
    // Đề nghị cập nhật hồ sơ gửi từ trang hồ sơ, không chọn loại: chỉ có loại hệ thống, HR đổi quy trình của loại đó.
    if (id === null && input.base === 'profile') fail('VALIDATION', 'Cập nhật hồ sơ chỉ có một loại; hãy đổi quy trình duyệt của loại Cập nhật hồ sơ.');
    if (!(await repo.findWorkflow(input.workflowId))) fail('VALIDATION', 'Hãy chọn quy trình duyệt.');
    if (await repo.typeTaken('code', input.code, id ?? undefined)) fail('VALIDATION', 'Mã loại đơn đã có.');
    if (await repo.typeTaken('name', input.name, id ?? undefined)) fail('VALIDATION', 'Tên loại đơn đã có.');
    const values = { code: input.code, name: input.name, workflowId: input.workflowId, description: input.description, status: input.status };
    const withForm = FORM_BASES.includes(input.base);
    if (id === null) {
      return tx(async () => {
        const row = await repo.insertRequestType({ ...values, base: input.base });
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
    if (before.isSystem && input.status !== 'ACTIVE') fail('VALIDATION', 'Loại đơn hệ thống không ngừng dùng được.');
    await tx(async () => {
      await repo.updateRequestType(id, values);
      if (withForm && input.form) await formVersions.save(actor, id, input.form);
    });
    await audit(actor, 'Sửa loại đơn', FN, id, before, values);
    return (await repo.findRequestType(id))!;
  }

  return { seed, listWorkflows, saveWorkflow, deleteWorkflow, listTypes, activeTypes, roles, saveType, deleteType, registerTypeUsage };
}
