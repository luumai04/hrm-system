import { isDeepStrictEqual } from 'node:util';
import type { Actor } from '../../../shared/actor.ts';
import { audit } from '../../../shared/audit.ts';
import { tx } from '../../../shared/db.ts';
import { fail, notFound } from '../../../shared/errors.ts';
import { checkFormVersion, parseForm, suggestBinding, type Binding, type EffectSpec, type Field } from '../../../shared/form/index.ts';
import type { EffectDef, FormTemplate } from '../effects/types.ts';
import * as approvals from '../models/approval.repo.ts';
import * as repo from '../models/form-version.repo.ts';
import { customFields, type CustomField, type LayoutItem } from '../models/request-fields.ts';
import type { ApprovalType } from '../models/schema.ts';

const FN = 'core.approval';
const NO_PARAMS: EffectSpec = { params: [] };

// Đơn gốc tạo đơn bằng form mới (chủ dự án chốt 18/12/2026, bước 7). Đơn nghỉ lưu phiên bản ở bảng của LVO.
export const FORM_BASES: ApprovalType[] = ['proposal', 'resignation', 'late-early', 'adjustment', 'shift-change', 'ot', 'onsite', 'leave'];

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

// Trường cũ của loại (cột fields) thành nội dung phiên bản 1 theo form mặc định của đơn gốc.
export function legacyVersion(template: FormTemplate, layout: LayoutItem[], spec: EffectSpec): repo.VersionContent {
  const content = fromLegacy(template, layout, spec);
  const issues = checkFormVersion({ ...content, effectConfig: {} }, spec);
  if (issues.length) fail('VALIDATION', issues[0]!.message);
  return { ...content, effectConfig: {} };
}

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

  // Đơn gốc chưa chuyển sang form mới thì không có form mặc định.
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

  // Chuyển trường cũ của loại đơn (request_types.fields) thành phiên bản 1; loại đã có phiên bản thì giữ nguyên.
  async function migrateLegacy(base: ApprovalType) {
    const template = templateFor(base);
    if (!template) return 0;
    let migrated = 0;
    for (const type of (await approvals.listRequestTypes()).filter((t) => t.base === base)) {
      if (await repo.current(type.id)) continue;
      await repo.insert(type.id, 1, legacyVersion(template, type.fields, specFor(base)), 'Hệ thống');
      migrated++;
    }
    return migrated;
  }

  // Loại đơn của đơn gốc đã chuyển mà chưa có form (tạo mới, hoặc dữ liệu cũ) thì có form mặc định.
  const migrateAll = async () => {
    for (const base of FORM_BASES) await migrateLegacy(base);
  };

  return { registerSpec, registerEffect, templateFor, templateOf, migrateAll, specFor, effectOf, ...versioning, migrateLegacy };
}

// Trường hệ thống của form cũ thành trường của form mới, đúng thứ tự HR đã xếp; chưa xếp lần nào thì trường hệ thống đứng trước.
function fromLegacy(template: FormTemplate, layout: LayoutItem[], spec: EffectSpec): { form: { fields: Field[] }; binding: Binding } {
  const byKey = new Map(template.form.fields.map((f) => [f.key, f]));
  const slotOrder = Object.keys(template.slots);
  const placed = layout.flatMap((item) => ('system' in item && template.slots[item.system] ? [item.system] : []));
  const slots = placed.length ? [...placed, ...slotOrder.filter((s) => !placed.includes(s))] : slotOrder;
  const keys = new Set(byKey.keys());
  const labels = new Set(template.form.fields.map((f) => f.label));
  const unique = (value: string, taken: Set<string>, name: (n: number) => string) => {
    let candidate = value;
    for (let n = 2; taken.has(candidate); n++) candidate = name(n);
    taken.add(candidate);
    return candidate;
  };
  const custom = new Map(customFields(layout).map((f) => [f, toField(f, unique(f.key, keys, (n) => `${f.key}_${n}`), unique(f.label, labels, (n) => `${f.label} (${n})`))]));

  const fields: Field[] = [];
  const seen = new Set<string>();
  const addSlot = (slot: string) => {
    if (seen.has(slot)) return;
    seen.add(slot);
    for (const key of template.slots[slot] ?? []) fields.push(byKey.get(key)!);
  };
  if (!placed.length) slots.forEach(addSlot);
  for (const item of layout) {
    if ('system' in item) addSlot(item.system);
    else fields.push(custom.get(item)!);
  }
  slots.forEach(addSlot);

  const form = { fields };
  return { form, binding: suggestBinding(form, spec, template.binding) };
}

function toField(f: CustomField, key: string, label: string): Field {
  const field: Field = { key, type: f.type, label, required: f.required };
  if (f.options) field.options = f.options.map((o) => ({ value: o, label: o }));
  return field;
}

export type FormVersionService = ReturnType<typeof createFormVersionService>;
