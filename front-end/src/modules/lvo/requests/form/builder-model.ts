import { isChoice, isNumeric, type Condition, type Field, type FieldType, type FormSchema, type Issue } from '@form';
import { t } from '@i18n';

// Các thao tác của trình dựng form là hàm thuần: nhận form, trả form mới, không sửa form cũ.
const randomId = (prefix: string) => `${prefix}_${Math.random().toString(36).slice(2, 10).padEnd(8, '0')}`;
const emptyOption = () => ({ value: randomId('o'), label: '' });

const patch = (form: FormSchema, key: string, change: (f: Field) => Field): FormSchema => ({ fields: form.fields.map((f) => (f.key === key ? change(f) : f)) });

export function addField(form: FormSchema, type: FieldType): FormSchema {
  const field: Field = { key: randomId('f'), type, label: '', required: false, ...(isChoice(type) ? { options: [emptyOption()] } : {}) };
  return { fields: [...form.fields, field] };
}

export const removeField = (form: FormSchema, key: string): FormSchema => ({ fields: form.fields.filter((f) => f.key !== key) });

export const updateField = (form: FormSchema, key: string, change: Partial<Field>): FormSchema => patch(form, key, (f) => ({ ...f, ...change }));

// Đặt trường `key` vào vị trí của trường `overKey` (cách dnd-kit báo kết quả kéo thả).
export function moveField(form: FormSchema, key: string, overKey: string): FormSchema {
  const from = form.fields.findIndex((f) => f.key === key);
  const to = form.fields.findIndex((f) => f.key === overKey);
  if (from < 0 || to < 0 || from === to) return form;
  const fields = [...form.fields];
  fields.splice(to, 0, ...fields.splice(from, 1));
  return { fields };
}

// Đổi kiểu thì bỏ những thuộc tính kiểu mới không dùng, để form luôn qua được luật lưu.
export function changeType(form: FormSchema, key: string, type: FieldType): FormSchema {
  return patch(form, key, ({ options, min, max, ...rest }) => ({
    ...rest,
    type,
    required: type === 'boolean' ? false : rest.required,
    ...(isChoice(type) ? { options: options?.length ? options : [emptyOption()] } : {}),
    ...(isNumeric(type) ? { ...(min !== undefined ? { min } : {}), ...(max !== undefined ? { max } : {}) } : {}),
  }));
}

// Lựa chọn giữ value cố định kể cả khi đổi tên: đơn đã gửi và điều kiện hiện/ẩn trỏ tới value.
export const addOption = (form: FormSchema, key: string): FormSchema => patch(form, key, (f) => ({ ...f, options: [...(f.options ?? []), emptyOption()] }));

export const renameOption = (form: FormSchema, key: string, index: number, label: string): FormSchema =>
  patch(form, key, (f) => ({ ...f, options: f.options?.map((o, i) => (i === index ? { ...o, label } : o)) }));

export function removeOption(form: FormSchema, key: string, index: number): FormSchema {
  const field = form.fields.find((f) => f.key === key);
  // Ô chọn cần ít nhất một lựa chọn; muốn bỏ hết thì đổi kiểu trường.
  if (!field?.options || field.options.length <= 1) return form;
  return patch(form, key, (f) => ({ ...f, options: f.options!.filter((_, i) => i !== index) }));
}

// Điều kiện hiện của trường. HR đặt bằng ô chọn (trường, phép so sánh, giá trị); lưu dưới dạng json-logic.
export type Operator = '==' | '!=' | '>' | '>=' | '<' | '<=' | 'in' | 'notin';
type Literal = string | number | boolean;
export interface Rule {
  field: string;
  op: Operator;
  value: Literal;
}
export interface ConditionDraft {
  match: 'and' | 'or';
  rules: Rule[];
}

const COMPARE: Operator[] = ['==', '!=', '>', '>=', '<', '<='];
// Chỉ các kiểu có giá trị rõ ràng mới làm nguồn điều kiện (không so ngày, chữ tự do, file).
const SOURCE_OPERATORS: Partial<Record<FieldType, Operator[]>> = { select: ['==', '!='], multiselect: ['in', 'notin'], boolean: ['=='], number: COMPARE, money: COMPARE };

export const operatorsFor = (type: FieldType): Operator[] => SOURCE_OPERATORS[type] ?? [];

// Điều kiện chỉ trỏ lên trường đứng trước, nên nguồn là các trường phía trên.
export function conditionSources(form: FormSchema, key: string): Field[] {
  const index = form.fields.findIndex((f) => f.key === key);
  return index < 0 ? [] : form.fields.slice(0, index).filter((f) => operatorsFor(f.type).length > 0);
}

export function newRule(source: Field): Rule {
  const value = isChoice(source.type) ? (source.options?.[0]?.value ?? '') : source.type === 'boolean' ? true : 0;
  return { field: source.key, op: operatorsFor(source.type)[0]!, value };
}

const v = (field: string) => ({ var: field });
const ruleJson = ({ field, op, value }: Rule): Condition =>
  op === 'in' ? { in: [value, v(field)] } : op === 'notin' ? { '!': { in: [value, v(field)] } } : { [op]: [v(field), value] };

export function toCondition({ match, rules }: ConditionDraft): Condition | undefined {
  if (!rules.length) return undefined;
  return rules.length === 1 ? ruleJson(rules[0]!) : { [match]: rules.map(ruleJson) };
}

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const isLiteral = (x: unknown): x is Literal => ['string', 'number', 'boolean'].includes(typeof x);
const varName = (x: unknown) => (isObject(x) && typeof x.var === 'string' ? x.var : null);

function parseRule(node: unknown): Rule | null {
  if (!isObject(node) || Object.keys(node).length !== 1) return null;
  const [op] = Object.keys(node) as [string];
  const args = node[op];
  if (op === '!') {
    const inner = parseRule(Array.isArray(args) ? args[0] : args);
    return inner?.op === 'in' ? { ...inner, op: 'notin' } : null;
  }
  if (!Array.isArray(args) || args.length !== 2) return null;
  if (op === 'in') return varName(args[1]) && isLiteral(args[0]) ? { field: varName(args[1])!, op: 'in', value: args[0] } : null;
  return COMPARE.includes(op as Operator) && varName(args[0]) && isLiteral(args[1]) ? { field: varName(args[0])!, op: op as Operator, value: args[1] } : null;
}

// null: điều kiện không phải dạng ô chọn tạo ra (vd. viết tay qua API), builder chỉ cho xem và xóa.
export function fromCondition(condition: unknown): ConditionDraft | null {
  const single = parseRule(condition);
  if (single) return { match: 'and', rules: [single] };
  if (!isObject(condition) || Object.keys(condition).length !== 1) return null;
  const [match] = Object.keys(condition) as [string];
  const list = condition[match];
  if ((match !== 'and' && match !== 'or') || !Array.isArray(list) || !list.length) return null;
  const rules = list.map(parseRule);
  return rules.every((r): r is Rule => r !== null) ? { match, rules } : null;
}

export function setCondition(form: FormSchema, key: string, draft: ConditionDraft | undefined): FormSchema {
  const condition = draft && toCondition(draft);
  return patch(form, key, ({ visibleWhen, ...rest }) => (condition ? { ...rest, visibleWhen: condition } : rest));
}

// Điều kiện đã đặt nhưng form bị sửa sau đó (đổi kiểu, bỏ lựa chọn): báo để HR chọn lại, nếu không trường sẽ không bao giờ hiện.
export function conditionIssues(form: FormSchema): Issue[] {
  return form.fields.flatMap((field, index) => {
    const draft = field.visibleWhen ? fromCondition(field.visibleWhen) : null;
    return (draft?.rules ?? []).flatMap((rule) => {
      const source = form.fields.slice(0, index).find((f) => f.key === rule.field);
      if (!source) return []; // thiếu hoặc đứng sau: parseForm đã báo
      const prefix = t('Điều kiện hiện của "{label}" dùng trường "{label2}"', { label: field.label, label2: source.label });
      if (!operatorsFor(source.type).includes(rule.op)) return [{ field: field.key, message: t('{prefix} nhưng kiểu trường đó đã đổi, hãy chọn lại điều kiện.', { prefix }) }];
      if (isChoice(source.type) && !source.options?.some((o) => o.value === rule.value)) return [{ field: field.key, message: t('{prefix} nhưng lựa chọn được so sánh đã bị bỏ, hãy chọn lại.', { prefix }) }];
      return [];
    });
  });
}
