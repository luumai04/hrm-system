import { conditionVars } from './conditions.ts';
import { formSchema, isChoice, isNumeric, MAX_OPTIONS, type Field, type FormSchema, type Issue } from './schema.ts';

const repeated = (list: string[]) => list.some((v, i) => list.indexOf(v) !== i);

// Luật của riêng một trường; mỗi luật trả câu lỗi hoặc null.
const FIELD_RULES: ((f: Field) => string | null)[] = [
  (f) => (isChoice(f.type) && (!f.options?.length || f.options.length > MAX_OPTIONS) ? `cần từ 1 đến ${MAX_OPTIONS} lựa chọn` : null),
  (f) => (isChoice(f.type) && repeated((f.options ?? []).map((o) => o.value)) ? 'có lựa chọn bị trùng' : null),
  (f) => (!isChoice(f.type) && f.options ? 'không phải ô chọn nên không có lựa chọn' : null),
  (f) => (!isNumeric(f.type) && (f.min !== undefined || f.max !== undefined) ? 'chỉ ô số mới đặt được giới hạn' : null),
  (f) => (f.min !== undefined && f.max !== undefined && f.min > f.max ? 'giá trị nhỏ nhất không được lớn hơn giá trị lớn nhất' : null),
  // Ô Có/Không luôn có giá trị.
  (f) => (f.type === 'boolean' && f.required ? 'là ô Có/Không nên không đặt bắt buộc' : null),
];

function formIssues({ fields }: FormSchema): Issue[] {
  const issues: Issue[] = [];
  const keys = new Set<string>();
  const labels = new Set<string>();
  let money = 0;

  for (const field of fields) {
    const add = (message: string) => issues.push({ field: field.key, message });
    if (keys.has(field.key)) add(`Trùng key "${field.key}".`);
    if (labels.has(field.label.toLowerCase())) add(`Tên trường "${field.label}" bị trùng.`);
    // Trường số tiền còn dùng để chọn cấp duyệt nên chỉ được một.
    if (field.type === 'money' && ++money > 1) add('Mỗi loại đơn chỉ có một trường số tiền.');
    for (const rule of FIELD_RULES) {
      const broken = rule(field);
      if (broken) add(`Trường "${field.label}" ${broken}.`);
    }
    if (field.visibleWhen) {
      // Chỉ trỏ lên trường phía trên nên không thể có vòng lặp.
      const vars = conditionVars(field.visibleWhen);
      if (!vars) add(`Điều kiện hiện của "${field.label}" không hợp lệ.`);
      else if (vars.some((v) => !keys.has(v))) add(`Điều kiện hiện của "${field.label}" chỉ dùng được trường đứng trước nó.`);
    }
    keys.add(field.key);
    labels.add(field.label.toLowerCase());
  }
  return issues;
}

export function parseForm(input: unknown): { form: FormSchema | null; issues: Issue[] } {
  const parsed = formSchema.safeParse(input);
  if (parsed.success) return { form: parsed.data, issues: formIssues(parsed.data) };
  const fields = (input as { fields?: { key?: unknown }[] } | null)?.fields;
  const keyAt = (index: unknown) => (typeof index === 'number' ? String(fields?.[index]?.key ?? '') : '');
  return { form: null, issues: parsed.error.issues.map((i) => ({ field: keyAt(i.path[1]), message: i.message })) };
}
