import { dmy } from '../../../shared/clock.ts';
import { fail } from '../../../shared/errors.ts';
import type { FieldType as FormFieldType } from '../../../shared/form/index.ts';

// Trường HR thêm cho một loại đơn (chủ dự án chốt 18/12/2026). Trường hệ thống do form của từng loại gốc định nghĩa;
// ở đây chỉ giữ chỗ đứng của chúng để HR xếp thứ tự.
export const FIELD_TYPES = ['text', 'textarea', 'number', 'money', 'date', 'select', 'multiselect', 'employee', 'boolean', 'file'] as const;
export type FieldType = (typeof FIELD_TYPES)[number];

export interface CustomField {
  key: string;
  label: string;
  type: FieldType;
  required: boolean;
  options?: string[];
}
export interface SystemSlot {
  system: string;
}
export type LayoutItem = CustomField | SystemSlot;

export type RawValue = string | number | boolean | string[] | number[] | { from: string; to: string };
// Bản chụp lúc gửi đơn: HR đổi trường sau đó thì đơn cũ vẫn đọc đúng.
export interface FieldValue {
  key: string;
  label: string;
  type: FormFieldType;
  value: RawValue;
  text: string;
  // Trường file: tên từng file để người xem mở được.
  files?: { id: number; name: string }[];
  // Tham số effect mà nghiệp vụ của đơn đã tự lưu (tiêu đề, lý do...): chỉ giữ để tra cứu, không hiện lại trong phần trường thêm.
  param?: string;
}

export const MAX_FIELDS = 20;
const MAX_OPTIONS = 50;
const MAX_FILES = 3;

export const customFields = (layout: LayoutItem[]) => layout.filter((f): f is CustomField => 'key' in f);

const invalid = (message: string): never => fail('VALIDATION', message);
const isChoice = (type: FieldType) => type === 'select' || type === 'multiselect';

export function checkLayout(layout: LayoutItem[]): LayoutItem[] {
  const fields = customFields(layout);
  if (fields.length > MAX_FIELDS) invalid(`Mỗi loại đơn thêm tối đa ${MAX_FIELDS} trường.`);
  const repeated = (list: string[]) => list.find((v, i) => list.indexOf(v) !== i);
  const label = repeated(fields.map((f) => f.label.toLowerCase()));
  if (label) invalid(`Tên trường "${fields.find((f) => f.label.toLowerCase() === label)!.label}" bị trùng.`);
  if (repeated(fields.map((f) => f.key)) || repeated(layout.flatMap((f) => ('system' in f ? [f.system] : [])))) invalid('Cấu hình trường bị trùng, hãy tải lại trang.');
  if (fields.filter((f) => f.type === 'money').length > 1) invalid('Mỗi loại đơn chỉ có một trường số tiền (dùng để chọn cấp duyệt).');
  return layout.map((item) => {
    if (!('key' in item)) return { system: item.system };
    const options = [...new Set((item.options ?? []).map((o) => o.trim()).filter(Boolean))];
    if (isChoice(item.type) && (!options.length || options.length > MAX_OPTIONS)) invalid(`Trường "${item.label}" cần từ 1 đến ${MAX_OPTIONS} lựa chọn.`);
    // Ô Có/Không luôn có giá trị nên không đặt bắt buộc.
    const base = { key: item.key, label: item.label, type: item.type, required: item.type !== 'boolean' && item.required };
    return isChoice(item.type) ? { ...base, options } : base;
  });
}

const vi = (n: number) => n.toLocaleString('vi-VN');
const isDate = (v: unknown) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
const isEmpty = (v: unknown) => v === undefined || v === null || (typeof v === 'string' && !v.trim()) || (Array.isArray(v) && !v.length);
const toId = (v: unknown) => (Number.isInteger(Number(v)) && Number(v) > 0 ? Number(v) : null);

function textValue(field: CustomField, raw: unknown, max: number): string {
  const text = typeof raw === 'string' ? raw.trim() : '';
  if (!text || text.length > max) invalid(`${field.label} tối đa ${max} ký tự.`);
  return text;
}

function numberValue(field: CustomField, raw: unknown): number {
  const n = Number(raw);
  if (typeof raw === 'boolean' || !Number.isFinite(n) || Math.abs(n) > 1e12) invalid(`${field.label} phải là số.`);
  return n;
}

// Mỗi kiểu trường tự kiểm tra và dựng chữ hiển thị (Strategy theo kiểu trường).
// Tên nhân viên, tên file cần tra database nên service điền sau.
const READERS: Record<FieldType, (field: CustomField, raw: unknown) => { value: RawValue; text: string }> = {
  text: (f, raw) => same(textValue(f, raw, 500)),
  textarea: (f, raw) => same(textValue(f, raw, 2000)),
  number: (f, raw) => {
    const value = numberValue(f, raw);
    return { value, text: vi(value) };
  },
  money: (f, raw) => {
    const value = numberValue(f, raw);
    if (!Number.isInteger(value) || value <= 0) invalid(`${f.label} phải là số tiền lớn hơn 0.`);
    return { value, text: `${vi(value)} đ` };
  },
  date: (f, raw) => {
    if (!isDate(raw)) invalid(`${f.label}: ngày không hợp lệ.`);
    return { value: raw as string, text: dmy(raw as string) };
  },
  select: (f, raw) => {
    if (!f.options?.includes(raw as string)) invalid(`${f.label}: lựa chọn không có trong danh sách.`);
    return same(raw as string);
  },
  multiselect: (f, raw) => {
    const values = Array.isArray(raw) ? [...new Set(raw as string[])] : [];
    if (!values.length || values.some((v) => !f.options?.includes(v))) invalid(`${f.label}: lựa chọn không có trong danh sách.`);
    return { value: values, text: values.join(', ') };
  },
  employee: (f, raw) => {
    const id = toId(raw) ?? invalid(`${f.label}: hãy chọn nhân viên.`);
    return { value: id, text: '' };
  },
  boolean: (_f, raw) => {
    const value = raw === true || raw === 'true';
    return { value, text: value ? 'Có' : 'Không' };
  },
  file: (f, raw) => {
    const ids = (Array.isArray(raw) ? raw : []).map(toId);
    if (!ids.length || ids.length > MAX_FILES || ids.some((id) => id === null)) invalid(`${f.label}: đính kèm từ 1 đến ${MAX_FILES} file.`);
    return { value: ids as number[], text: '' };
  },
};

const same = (value: string) => ({ value, text: value });

export function readValues(layout: LayoutItem[], extra: Record<string, unknown> = {}): FieldValue[] {
  return customFields(layout).flatMap((field) => {
    const raw = extra[field.key];
    if (field.type !== 'boolean' && isEmpty(raw)) {
      if (field.required) invalid(`Vui lòng nhập ${field.label}.`);
      return [];
    }
    return [{ key: field.key, label: field.label, type: field.type, ...READERS[field.type](field, raw) }];
  });
}
