import { t } from './i18n/index.ts';
import type { Actor } from './actor.ts';
import { audit } from './audit.ts';
import { db, tx } from './db.ts';
import { fail, notFound } from './errors.ts';
import { settings as settingsTable } from './schema.ts';

export interface SettingDef {
  key: string;
  label: string;
  type: 'number' | 'bool' | 'select' | 'multi' | 'list' | 'text' | 'textarea';
  default: unknown;
  group?: string;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  help?: string;
  // Kiểm tra thêm cho ô chữ có định dạng riêng.
  check?: (value: string) => boolean;
  options?: { value: string | number; label: string }[];
}

// Mỗi module khai báo tham số của mình; màn cấu hình và validate đều dựng từ đây.
const definitions = new Map<string, SettingDef[]>();
// Một process nên giữ trong bộ nhớ, đổi cấu hình có hiệu lực ngay ở request sau.
const values = new Map<string, unknown>();

export function defineSettings(moduleKey: string, defs: SettingDef[]) {
  definitions.set(moduleKey, defs);
}

export async function loadSettings() {
  values.clear();
  for (const row of await db().select().from(settingsTable)) values.set(row.key, row.value);
}

const findDef = (key: string) => [...definitions.values()].flat().find((d) => d.key === key);

// Đã có giá trị lưu trong database (khác với đang dùng mặc định).
export const isSaved = (key: string) => values.has(key);

export function setting<T = number>(key: string): T {
  return (values.has(key) ? values.get(key) : findDef(key)?.default) as T;
}

export function settingsOf(moduleKey: string) {
  const defs = definitions.get(moduleKey) ?? notFound('Nhóm cấu hình');
  const said = (text: string | undefined) => (text === undefined ? undefined : t(text));
  return defs.map((def) => ({ ...def, label: t(def.label), group: said(def.group), unit: said(def.unit), help: said(def.help), options: def.options?.map((o) => ({ ...o, label: t(o.label) })), value: setting<unknown>(def.key) }));
}

function validate(def: SettingDef, value: unknown) {
  const bad = (): never => fail('VALIDATION', t('"{label}" không hợp lệ.', { label: t(def.label) }));
  switch (def.type) {
    case 'number': {
      const n = Number(value);
      if (Number.isNaN(n) || (def.min !== undefined && n < def.min) || (def.max !== undefined && n > def.max)) bad();
      if (def.step && Math.abs(n / def.step - Math.round(n / def.step)) > 1e-9) bad();
      return n;
    }
    case 'bool':
      return Boolean(value);
    case 'select':
      return def.options?.some((o) => o.value === value) ? value : bad();
    case 'multi':
      return Array.isArray(value) ? value : bad();
    case 'list':
      return Array.isArray(value) ? value.map(String).filter(Boolean) : bad();
    default: {
      const text = String(value ?? '').trim();
      return def.check && !def.check(text) ? bad() : text;
    }
  }
}

export async function saveSetting(key: string, value: unknown) {
  await db().insert(settingsTable).values({ key, value }).onConflictDoUpdate({ target: settingsTable.key, set: { value } });
  values.set(key, value);
}

export async function updateSettings(actor: Actor, moduleKey: string, input: Record<string, unknown>) {
  const defs = definitions.get(moduleKey) ?? notFound('Nhóm cấu hình');
  await tx(async () => {
    const before: Record<string, unknown> = {};
    const after: Record<string, unknown> = {};
    for (const def of defs) {
      if (!(def.key in input)) continue;
      before[def.key] = setting<unknown>(def.key);
      after[def.key] = validate(def, input[def.key]);
      await saveSetting(def.key, after[def.key]);
    }
    await audit(actor, 'Sửa cấu hình', 'settings', moduleKey, before, after);
  });
  return settingsOf(moduleKey);
}
