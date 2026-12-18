import { isDeepStrictEqual } from 'node:util';
import type { Actor } from '../../../shared/actor.ts';
import { audit } from '../../../shared/audit.ts';
import { tx } from '../../../shared/db.ts';
import { fail, notFound } from '../../../shared/errors.ts';
import { checkFormVersion, parseForm, type EffectSpec } from '../../../shared/form/index.ts';
import * as approvals from '../models/approval.repo.ts';
import * as repo from '../models/form-version.repo.ts';
import type { ApprovalType } from '../models/schema.ts';

const FN = 'core.approval';
const NO_PARAMS: EffectSpec = { params: [] };

export interface VersionInput {
  form: unknown;
  binding?: Record<string, string>;
  effectConfig?: Record<string, string>;
}

type Row = NonNullable<Awaited<ReturnType<typeof repo.current>>>;
const present = (row: Row) => ({ version: row.version, form: row.form, binding: row.binding, effectConfig: row.effectConfig, createdByName: row.createdByName, createdAt: row.createdAt });

// Phiên bản form của loại đơn. Phiên bản chỉ thêm, đơn đã gửi sau này giữ mã phiên bản đã dùng.
export function createFormVersionService() {
  // Tham số effect của từng loại gốc do module sở hữu loại gốc đó đăng ký (cùng cách đăng ký bộ duyệt với CORE).
  const specs = new Map<ApprovalType, EffectSpec>();
  const registerSpec = (base: ApprovalType, spec: EffectSpec) => void specs.set(base, spec);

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

  const current = async (typeId: number) => {
    await typeOf(typeId);
    const row = await repo.current(typeId);
    return row ? present(row) : null;
  };

  async function history(typeId: number) {
    await typeOf(typeId);
    return (await repo.list(typeId)).map((r) => ({ version: r.version, fieldCount: r.form.fields.length, createdByName: r.createdByName, createdAt: r.createdAt }));
  }

  async function get(typeId: number, version: number) {
    await typeOf(typeId);
    return present((await repo.find(typeId, version)) ?? notFound('Phiên bản form'));
  }

  async function save(actor: Actor, typeId: number, input: VersionInput) {
    const type = await typeOf(typeId);
    const binding = input.binding ?? {};
    const effectConfig = input.effectConfig ?? {};
    const issues = checkFormVersion({ form: input.form, binding, effectConfig }, specFor(type.base));
    if (issues.length) fail('VALIDATION', issues[0]!.message, 422, { issues });
    const content: repo.VersionContent = { form: parseForm(input.form).form!, binding, effectConfig };

    return tx(async () => {
      const latest = await repo.current(typeId);
      // Lưu y hệt bản đang dùng thì không tạo thêm phiên bản.
      if (latest && isDeepStrictEqual({ form: latest.form, binding: latest.binding, effectConfig: latest.effectConfig }, content)) return { ...present(latest), changed: false };
      const row = await repo.insert(typeId, (latest?.version ?? 0) + 1, content, actor.name);
      await audit(actor, 'Lưu phiên bản form loại đơn', FN, typeId, latest ? { version: latest.version } : null, { version: row.version, fields: content.form.fields.length });
      return { ...present(row), changed: true };
    });
  }

  // Khôi phục không ghi đè lịch sử: nội dung bản cũ thành một phiên bản mới.
  async function restore(actor: Actor, typeId: number, version: number) {
    const { form, binding, effectConfig } = await get(typeId, version);
    return save(actor, typeId, { form, binding, effectConfig });
  }

  return { registerSpec, specFor, effectOf, current, history, get, save, restore };
}

export type FormVersionService = ReturnType<typeof createFormVersionService>;
