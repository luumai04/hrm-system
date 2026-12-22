import { isDeepStrictEqual } from 'node:util';
import type { Actor } from '../../../shared/actor.ts';
import { audit } from '../../../shared/audit.ts';
import { tx } from '../../../shared/db.ts';
import { fail, notFound } from '../../../shared/errors.ts';
import { checkFormVersion, parseForm, type EffectSpec } from '../../../shared/form/index.ts';
import type { EffectDef, FormTemplate } from '../effects/types.ts';
import * as approvals from '../models/approval.repo.ts';
import * as repo from '../models/form-version.repo.ts';
import type { ApprovalType } from '../models/schema.ts';

const FN = 'core.approval';
const NO_PARAMS: EffectSpec = { params: [] };

// Đơn gốc tạo đơn bằng form mới (chủ dự án chốt 18/12/2026, bước 7). Đơn nghỉ lưu phiên bản ở bảng của LVO.
export const FORM_BASES: ApprovalType[] = ['proposal', 'resignation', 'late-early', 'adjustment', 'shift-change', 'ot', 'onsite', 'leave', 'hr-service'];

export interface VersionInput {
  form: unknown;
  binding?: Record<string, string>;
  effectConfig?: Record<string, string>;
}

export interface VersionRow extends repo.VersionContent {
  id: number;
  version: number;
  createdByName: string;
  createdAt: string;
}

// Nơi lưu phiên bản form: loại đơn ở CORE, loại nghỉ ở LVO (bảng riêng vì loại nghỉ là bảng riêng).
export interface VersionStore {
  // Tên chức năng ghi nhật ký.
  fn: string;
  // Kiểm tra loại có tồn tại, dùng được form, và trả tham số effect của nó.
  specOf(typeId: number): Promise<EffectSpec>;
  // Ràng buộc riêng của bên sở hữu loại (vd. loại nghỉ bắt buộc đính kèm).
  check?(typeId: number, content: repo.VersionContent): Promise<void>;
  current(typeId: number): Promise<VersionRow | undefined>;
  find(typeId: number, version: number): Promise<VersionRow | undefined>;
  list(typeId: number): Promise<VersionRow[]>;
  insert(typeId: number, version: number, content: repo.VersionContent, createdByName: string): Promise<VersionRow>;
}

const present = (row: VersionRow) => ({ version: row.version, form: row.form, binding: row.binding, effectConfig: row.effectConfig, createdByName: row.createdByName, createdAt: row.createdAt });

// Lưu, xem, khôi phục phiên bản form. Phiên bản chỉ thêm, đơn đã gửi giữ mã phiên bản đã dùng.
export function createVersioning(store: VersionStore) {
  const current = async (typeId: number) => {
    await store.specOf(typeId);
    const row = await store.current(typeId);
    return row ? present(row) : null;
  };

  async function history(typeId: number) {
    await store.specOf(typeId);
    return (await store.list(typeId)).map((r) => ({ version: r.version, fieldCount: r.form.fields.length, createdByName: r.createdByName, createdAt: r.createdAt }));
  }

  async function get(typeId: number, version: number) {
    await store.specOf(typeId);
    return present((await store.find(typeId, version)) ?? notFound('Phiên bản form'));
  }

  async function save(actor: Actor, typeId: number, input: VersionInput) {
    const binding = input.binding ?? {};
    const effectConfig = input.effectConfig ?? {};
    const issues = checkFormVersion({ form: input.form, binding, effectConfig }, await store.specOf(typeId));
    if (issues.length) fail('VALIDATION', issues[0]!.message, 422, { issues });
    const content: repo.VersionContent = { form: parseForm(input.form).form!, binding, effectConfig };
    await store.check?.(typeId, content);

    return tx(async () => {
      await repo.lockVersions(store.fn, typeId);
      const latest = await store.current(typeId);
      // Lưu y hệt bản đang dùng thì không tạo thêm phiên bản.
      if (latest && isDeepStrictEqual({ form: latest.form, binding: latest.binding, effectConfig: latest.effectConfig }, content)) return { ...present(latest), changed: false };
      const row = await store.insert(typeId, (latest?.version ?? 0) + 1, content, actor.name);
      await audit(actor, 'Lưu phiên bản form loại đơn', store.fn, typeId, latest ? { version: latest.version } : null, { version: row.version, fields: content.form.fields.length });
      return { ...present(row), changed: true };
    });
  }

  // Khôi phục không ghi đè lịch sử: nội dung bản cũ thành một phiên bản mới.
  async function restore(actor: Actor, typeId: number, version: number) {
    const { form, binding, effectConfig } = await get(typeId, version);
    return save(actor, typeId, { form, binding, effectConfig });
  }

  return { current, history, get, save, restore };
}

// Form mặc định của đơn gốc thành nội dung phiên bản 1 của loại mới.
export const defaultVersion = (template: FormTemplate): repo.VersionContent => ({ form: template.form, binding: template.binding, effectConfig: {} });

// Phiên bản form của loại đơn.
export function createFormVersionService() {
  // Tham số effect của từng loại gốc do module sở hữu loại gốc đó đăng ký (cùng cách đăng ký bộ duyệt với CORE).
  const specs = new Map<ApprovalType, EffectSpec>();
  const templates = new Map<ApprovalType, FormTemplate>();
  const registerSpec = (base: ApprovalType, spec: EffectSpec) => void specs.set(base, spec);
  const registerEffect = (base: ApprovalType, def: EffectDef) => {
    specs.set(base, def.spec);
    templates.set(base, def.template);
  };
  const templateFor = (base: ApprovalType) => {
    const template = templates.get(base);
    return template ? structuredClone(template) : undefined;
  };

  async function typeOf(id: number) {
    const type = (await approvals.findRequestType(id)) ?? notFound('Loại đơn');
    // Đề nghị cập nhật hồ sơ gửi từ trang hồ sơ, không có form tạo đơn.
    if (type.base === 'profile') fail('VALIDATION', 'Cập nhật hồ sơ không có form riêng nên không lưu phiên bản form.');
    return type;
  }

  const specFor = (base: ApprovalType) => specs.get(base) ?? NO_PARAMS;

  // Tham số effect của loại đơn, cho màn Liên kết.
  async function effectOf(typeId: number) {
    const type = await typeOf(typeId);
    return { base: type.base, ...specFor(type.base) };
  }

  // Cập nhật hồ sơ không có form tạo đơn nên không có form mặc định.
  function templateOf(base: ApprovalType) {
    const template = FORM_BASES.includes(base) ? templateFor(base) : undefined;
    return template ? { ...template, effectConfig: {}, spec: specFor(base) } : null;
  }

  const versioning = createVersioning({
    fn: FN,
    specOf: async (typeId) => specFor((await typeOf(typeId)).base),
    current: repo.current,
    find: repo.find,
    list: repo.list,
    insert: repo.insert,
  });

  // Loại đơn chưa có form (HR tạo không kèm form, hoặc loại có sẵn) dùng form mặc định của đơn gốc.
  async function addDefault(typeId: number, base: ApprovalType) {
    const template = FORM_BASES.includes(base) ? templateFor(base) : undefined;
    if (template && !(await repo.current(typeId))) await repo.insert(typeId, 1, defaultVersion(template), 'Hệ thống');
  }

  // Chạy mỗi lần khởi động; loại đã có phiên bản thì giữ nguyên.
  const ensureForms = async () => {
    for (const type of await approvals.listRequestTypes()) await addDefault(type.id, type.base);
  };

  return { registerSpec, registerEffect, templateFor, templateOf, specFor, effectOf, ...versioning, addDefault, ensureForms };
}

export type FormVersionService = ReturnType<typeof createFormVersionService>;
