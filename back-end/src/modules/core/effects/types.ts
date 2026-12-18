import type { Binding, EffectSpec, Field, FormSchema } from '../../../shared/form/index.ts';

// Form mặc định của một đơn gốc: trường hệ thống đã thành trường của form, key trùng tên tham số effect.
// slots: cụm trường hệ thống của form cũ -> key các trường, để chuyển loại đơn cũ giữ đúng chỗ HR đã xếp.
export interface FormTemplate {
  form: FormSchema;
  binding: Binding;
  slots: Record<string, string[]>;
}

// Mỗi module khai báo cho đơn gốc của mình: tham số effect cần và form mặc định.
export interface EffectDef {
  spec: EffectSpec;
  template: FormTemplate;
}

export const templateField = (key: string, type: Field['type'], label: string, required: boolean, more: Partial<Field> = {}): Field => ({ key, type, label, required, ...more });
export const options = (...pairs: [string, string][]) => pairs.map(([value, label]) => ({ value, label }));

// Form mặc định mà mọi trường đều gắn tham số cùng tên.
export const identityTemplate = (fields: Field[], slots: Record<string, string[]>): FormTemplate => ({ form: { fields }, binding: Object.fromEntries(fields.map((f) => [f.key, f.key])), slots });
