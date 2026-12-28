import { checkAnswers, visibleKeys, type Field as SchemaField, type FieldType, type FormSchema, type Issue } from '@form';
import { t } from '@i18n';
import type { Field, FormValues, Option } from '@/components/data/form';

// Danh sách tra cứu cho các trường chọn nhân viên, ca, địa điểm.
export interface Lookups {
  people: Option[];
  shifts: Option[];
  locations: Option[];
  dayTemplates: Option[];
  // Ô Ca trống thì nói lý do (chưa chọn ngày, ngày không có ca).
  shiftHint?: string;
  // Danh sách nhân viên riêng của một trường, theo key (ví dụ chỉ người trong Team cho trường người làm thêm).
  peopleOf?: Record<string, Option[]>;
}
export const NO_LOOKUPS: Lookups = { people: [], shifts: [], locations: [], dayTemplates: [] };

// Danh sách nào form cần tải: form chỉ có chữ và ngày thì không gọi thêm API nào.
export function lookupsNeeded(form: FormSchema) {
  const used = (...types: FieldType[]) => form.fields.some((f) => types.includes(f.type));
  return { people: used('employee', 'employees'), shifts: used('shift'), locations: used('location'), dayTemplates: used('dayTemplate') };
}

const FILE_HELP = t('JPG, PNG, PDF. Tối đa 3 tệp, mỗi tệp 5 MB.');

// Biểu mẫu có sẵn của hệ thống có bản tiếng Anh; chữ HR tự đặt không có trong từ điển nên giữ nguyên.
const said = (options: Option[] | undefined) => options?.map((o) => ({ ...o, label: t(o.label) }));

// Mỗi kiểu trường cho biết ô nhập tương ứng của form chung (Strategy theo kiểu trường).
const CONTROLS: Record<FieldType, (f: SchemaField, lookups: Lookups) => Partial<Field>> = {
  text: () => ({ type: 'text' }),
  textarea: () => ({ type: 'textarea', full: true }),
  number: () => ({ type: 'number' }),
  money: (f) => ({ type: 'number', label: t('{label} (đ)', { label: t(f.label) }) }),
  date: () => ({ type: 'date' }),
  daterange: () => ({ type: 'daterange', full: true }),
  dates: () => ({ type: 'dates', full: true }),
  time: () => ({ type: 'time' }),
  select: (f) => ({ type: 'select', options: said(f.options) }),
  multiselect: (f) => ({ type: 'multi', options: said(f.options), full: true }),
  employee: (f, l) => ({ type: 'select', options: l.peopleOf?.[f.key] ?? l.people, placeholder: t('Chọn nhân viên') }),
  employees: (f, l) => ({ type: 'multi', options: l.peopleOf?.[f.key] ?? l.people, full: true }),
  shift: (_f, l) => ({ type: 'select', options: l.shifts, placeholder: l.shiftHint ?? t('Chọn ca') }),
  dayTemplate: (_f, l) => ({ type: 'select', options: l.dayTemplates, placeholder: t('Chọn mẫu ca trong ngày') }),
  location: (_f, l) => ({ type: 'select', options: l.locations, placeholder: t('Chọn địa điểm') }),
  boolean: () => ({ type: 'bool' }),
  file: () => ({ type: 'files', accept: 'image/jpeg,image/png,application/pdf', help: FILE_HELP, full: true }),
};

export function toFields(form: FormSchema, lookups: Lookups = NO_LOOKUPS): Field[] {
  return form.fields.map((f) => ({
    name: f.key,
    label: t(f.label),
    required: f.required,
    ...CONTROLS[f.type](f, lookups),
    // Hướng dẫn HR viết thay cho hướng dẫn mặc định của ô.
    ...(f.help ? { help: t(f.help) } : {}),
  }));
}

const isEmpty = (v: unknown) => v === undefined || v === null || (typeof v === 'string' && !v.trim()) || (Array.isArray(v) && !v.length);
const toId = (v: unknown) => Number(v);

// Giá trị ô nhập -> giá trị server nhận. Ô trống trả undefined; Có/Không chưa đụng tới là Không.
const NORMALISE: Partial<Record<FieldType, (v: unknown) => unknown>> = {
  number: Number,
  money: Number,
  employee: toId,
  shift: toId,
  dayTemplate: toId,
  location: toId,
  employees: (v) => (v as unknown[]).map(toId),
  boolean: Boolean,
  daterange: (v) => {
    const { from, to } = v as { from?: string; to?: string };
    return !from && !to ? undefined : { from, to };
  },
};

function plain(field: SchemaField, value: unknown): unknown {
  if (field.type === 'boolean') return Boolean(value);
  if (isEmpty(value)) return undefined;
  return NORMALISE[field.type]?.(value) ?? value;
}

// Kiểm tra ngay trên form trước khi gửi. File chưa tải lên nên thay bằng mã tạm để kiểm số lượng.
export function checkValues(form: FormSchema, values: FormValues): Issue[] {
  const answers = Object.fromEntries(
    form.fields.map((f) => {
      const value = plain(f, values[f.key]);
      return [f.key, f.type === 'file' && Array.isArray(value) ? value.map((_, i) => i + 1) : value];
    }),
  );
  return checkAnswers(form, answers);
}

// Tải file lên trước (server trả mã file), rồi gom câu trả lời đúng dạng server nhận.
// Trường đang ẩn theo điều kiện bị bỏ, kể cả khi ô nhập còn giá trị cũ, và không tải file của nó.
export async function toAnswers(form: FormSchema, values: FormValues, upload: (files: File[]) => Promise<number[]>): Promise<Record<string, unknown>> {
  const visible = visibleKeys(form, values);
  const answers: Record<string, unknown> = {};
  for (const f of form.fields) {
    const value = visible.has(f.key) ? plain(f, values[f.key]) : undefined;
    if (value === undefined) continue;
    answers[f.key] = f.type === 'file' ? await upload(value as File[]) : value;
  }
  return answers;
}

// Ngược lại với toAnswers: câu trả lời đã lưu -> giá trị ô nhập, để mở hộp sửa đơn.
// Ô chọn giữ mã dạng chữ; file đã gửi không nạp lại vào ô chọn file (hộp sửa để trống là giữ file cũ).
const DISPLAY: Partial<Record<FieldType, (v: unknown) => unknown>> = {
  employee: String,
  shift: String,
  dayTemplate: String,
  location: String,
  employees: (v) => (v as unknown[]).map(String),
};

export function toValues(form: FormSchema, answers: Record<string, unknown>): FormValues {
  return Object.fromEntries(
    form.fields.flatMap((f) => {
      const value = answers[f.key];
      if (value === undefined || value === null || f.type === 'file') return [];
      return [[f.key, DISPLAY[f.type]?.(value) ?? value]];
    }),
  );
}
