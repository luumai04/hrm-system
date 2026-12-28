import { t } from '../i18n/index.ts';
import { parseForm } from './form-rules.ts';
import type { Field, FieldType, FormSchema, Issue } from './schema.ts';

// Tham số một effect cần, khai báo trong code của module sở hữu đơn gốc.
export interface EffectParam {
  name: string;
  label: string;
  types: FieldType[];
  required: boolean;
  // Ô chọn mà effect hiểu từng giá trị: HR đổi nhãn được, không thêm bớt giá trị.
  values?: string[];
}
// Cấu hình của effect theo loại đơn, không phải trường trên form, vd. OT trả lương hay nghỉ bù.
export interface EffectConfig {
  name: string;
  label: string;
  values: string[];
  // Chữ hiện cho HR thay mã giá trị.
  labels?: Record<string, string>;
}
export interface EffectSpec {
  params: EffectParam[];
  config?: EffectConfig[];
}

// Tên tham số -> key của trường.
export type Binding = Record<string, string>;

export interface FormVersionInput {
  form: unknown;
  binding: Binding;
  effectConfig: Record<string, string>;
}

const sameValues = (field: Field, values: string[]) => field.options?.length === values.length && values.every((v) => field.options!.some((o) => o.value === v));

// Trường đã gắn cho một tham số phải luôn đáp ứng được tham số đó.
const BOUND_RULES: ((field: Field, param: EffectParam) => string | null)[] = [
  (f, p) => (p.types.includes(f.type) ? null : t('Trường "{label}" có kiểu không hợp với "{label2}".', { label: f.label, label2: p.label })),
  (f, p) => (p.required && f.type !== 'boolean' && !f.required ? t('Trường "{label}" phải bắt buộc vì "{label2}" cần nó.', { label: f.label, label2: p.label }) : null),
  (f, p) => (p.required && f.visibleWhen ? t('Trường "{label}" không được ẩn theo điều kiện vì "{label2}" cần nó.', { label: f.label, label2: p.label }) : null),
  (f, p) => (p.values && f.options && !sameValues(f, p.values) ? t('Trường "{label}" phải giữ đúng các giá trị {values}.', { label: f.label, values: p.values.join(', ') }) : null),
];

// Trường có thể gắn cho tham số: đúng kiểu, giữ đúng giá trị cố định nếu tham số đòi, chưa gắn cho tham số khác.
export function candidates(form: FormSchema, param: EffectParam, binding: Binding): Field[] {
  const taken = new Set(Object.entries(binding).filter(([name]) => name !== param.name).map(([, key]) => key));
  return form.fields.filter((f) => !taken.has(f.key) && param.types.includes(f.type) && (!param.values || sameValues(f, param.values)));
}

// Gắn sẵn các tham số chưa gắn. Tham số bắt buộc: chỉ một trường hợp thì gắn, nhiều trường hợp thì lấy trường trùng tên.
// Tham số không bắt buộc chỉ gắn khi trùng tên, để không gắn nhầm trường còn thừa. Còn mơ hồ thì để HR chọn.
export function suggestBinding(form: FormSchema, spec: EffectSpec, binding: Binding): Binding {
  const next: Binding = Object.fromEntries(Object.entries(binding).filter(([, key]) => form.fields.some((f) => f.key === key)));
  for (const param of spec.params) {
    if (next[param.name]) continue;
    const options = candidates(form, param, next);
    const chosen = param.required && options.length === 1 ? options[0] : options.find((f) => f.label.trim().toLowerCase() === param.label.toLowerCase());
    if (chosen) next[param.name] = chosen.key;
  }
  return next;
}

const NEEDS_PARAM = new Set<FieldType>(['shift', 'location', 'dayTemplate']);
const TYPE_NAMES: Partial<Record<FieldType, string>> = { shift: 'Ca', location: 'Địa điểm', dayTemplate: 'Mẫu ca trong ngày' };

function bindingIssues(form: FormSchema, spec: EffectSpec, binding: Binding): Issue[] {
  const issues: Issue[] = [];
  const add = (field: string, message: string) => issues.push({ field, message });
  const used = new Set<string>();

  for (const name of Object.keys(binding)) if (!spec.params.some((p) => p.name === name)) add('', t('Đơn gốc không có tham số "{name}".', { name }));
  for (const param of spec.params) {
    const key = binding[param.name];
    if (!key) {
      if (param.required) add('', t('Chưa chọn trường cho "{label}".', { label: param.label }));
      continue;
    }
    const field = form.fields.find((f) => f.key === key);
    if (!field) {
      add(key, t('Trường đang dùng cho "{label}" không còn trong biểu mẫu.', { label: param.label }));
      continue;
    }
    if (used.has(key)) add(key, t('Trường "{label}" không gắn được cho hai tham số.', { label: field.label }));
    used.add(key);
    for (const rule of BOUND_RULES) {
      const broken = rule(field, param);
      if (broken) add(key, broken);
    }
  }
  // Ca, địa điểm, mẫu khung giờ lấy danh sách theo đúng ngữ cảnh của effect, nên chỉ dùng khi đã gắn vào tham số.
  for (const field of form.fields) if (NEEDS_PARAM.has(field.type) && !used.has(field.key)) add(field.key, t('Trường "{label}" kiểu {TYPE_NAMES} cần gắn vào một tham số của đơn.', { label: field.label, TYPE_NAMES: TYPE_NAMES[field.type] }));
  return issues;
}

function configIssues(spec: EffectSpec, chosen: Record<string, string>): Issue[] {
  return Object.entries(chosen).flatMap(([name, value]) => {
    const config = spec.config?.find((c) => c.name === name);
    if (!config) return [{ field: '', message: t('Đơn gốc không có cấu hình "{name}".', { name }) }];
    return config.values.includes(value) ? [] : [{ field: '', message: t('Giá trị không hợp lệ cho "{label}".', { label: config.label }) }];
  });
}

// Chạy khi lưu ở màn tạo loại đơn: form hợp lệ, effect vẫn đủ đầu vào, cấu hình effect đúng.
export function checkFormVersion({ form, binding, effectConfig }: FormVersionInput, spec: EffectSpec): Issue[] {
  const parsed = parseForm(form);
  if (!parsed.form) return parsed.issues;
  return [...parsed.issues, ...bindingIssues(parsed.form, spec, binding), ...configIssues(spec, effectConfig)];
}
