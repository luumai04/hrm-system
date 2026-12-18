import { isChoice, isNumeric, type Field, type FieldType, type FormSchema } from '@form';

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
