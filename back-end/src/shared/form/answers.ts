import { t } from '../i18n/index.ts';
import { MAX_DATES, MAX_FILES, type Field, type FieldType, type FormSchema, type Issue } from './schema.ts';
import { visibleKeys } from './visibility.ts';

const isEmpty = (v: unknown) => v === undefined || v === null || (typeof v === 'string' && !v.trim()) || (Array.isArray(v) && !v.length);
// Đúng ngày có thật: 31/02 bị Date đẩy sang tháng sau nên so lại chuỗi.
const isDate = (v: unknown) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v;
const toNumber = (v: unknown) => (typeof v === 'number' || typeof v === 'string' ? Number(v) : Number.NaN);
const isId = (v: unknown) => Number.isInteger(toNumber(v)) && toNumber(v) > 0;
const distinct = (v: unknown): v is unknown[] => Array.isArray(v) && new Set(v.map(String)).size === v.length;
const hasOption = (f: Field, v: unknown) => Boolean(f.options?.some((o) => o.value === v));

const text = (max: number) => (_f: Field, v: unknown) => (typeof v === 'string' && v.trim().length <= max ? null : t('tối đa {max} ký tự', { max }));
const id = (_f: Field, v: unknown) => (isId(v) ? null : t('chưa chọn đúng'));

function number(f: Field, v: unknown): string | null {
  const n = toNumber(v);
  if (!Number.isFinite(n) || Math.abs(n) > 1e12) return t('phải là số');
  if (f.min !== undefined && n < f.min) return t('nhỏ nhất là {min}', { min: f.min });
  return f.max !== undefined && n > f.max ? t('lớn nhất là {max}', { max: f.max }) : null;
}

// Mỗi kiểu trường tự kiểm tra giá trị (Strategy theo kiểu trường). Id có tồn tại, đúng quyền hay không do server kiểm.
const CHECKS: Record<FieldType, (field: Field, value: unknown) => string | null> = {
  text: text(500),
  textarea: text(2000),
  number,
  money: (f, v) => (Number.isInteger(toNumber(v)) && toNumber(v) > 0 ? number(f, v) : t('phải là số tiền lớn hơn 0')),
  date: (_f, v) => (isDate(v) ? null : t('không phải ngày hợp lệ')),
  daterange: (_f, v) => {
    const range = v as { from?: unknown; to?: unknown };
    return isDate(range.from) && isDate(range.to) && (range.from as string) <= (range.to as string) ? null : t('cần từ ngày và đến ngày hợp lệ');
  },
  dates: (_f, v) => (distinct(v) && v.length <= MAX_DATES && v.every(isDate) ? null : t('chọn từ 1 đến {MAX_DATES} ngày hợp lệ, không trùng nhau', { MAX_DATES })),
  time: (_f, v) => (typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? null : t('không phải giờ hợp lệ')),
  select: (f, v) => (hasOption(f, v) ? null : t('có lựa chọn ngoài danh sách')),
  multiselect: (f, v) => (distinct(v) && v.every((x) => hasOption(f, x)) ? null : t('có lựa chọn ngoài danh sách')),
  employee: id,
  employees: (_f, v) => (distinct(v) && v.every(isId) ? null : t('chưa chọn đúng nhân viên')),
  shift: id,
  dayTemplate: id,
  location: id,
  boolean: (_f, v) => ([true, false, 'true', 'false'].includes(v as boolean | string) ? null : t('chỉ nhận Có hoặc Không')),
  file: (_f, v) => (distinct(v) && v.length <= MAX_FILES && v.every(isId) ? null : t('đính kèm từ 1 đến {MAX_FILES} tệp', { MAX_FILES })),
};

// Trường đang ẩn theo điều kiện thì không đòi nhập và không kiểm tra. visible chỉ để bên gọi tự quyết trường nào hiện.
export function checkAnswers(form: FormSchema, answers: Record<string, unknown>, visible?: (field: Field) => boolean): Issue[] {
  const shown = visibleKeys(form, answers);
  return form.fields.filter(visible ?? ((f) => shown.has(f.key))).flatMap((field) => {
    const value = answers[field.key];
    if (isEmpty(value)) return field.required ? [{ field: field.key, message: t('Vui lòng nhập {label}.', { label: field.label }) }] : [];
    const broken = CHECKS[field.type](field, value);
    return broken ? [{ field: field.key, message: `${field.label} ${broken}.` }] : [];
  });
}
