import { t } from '@i18n';
import type { Binding, EffectSpec, FieldType } from '@form';
import type { BoundField } from './FormBuilder';

// Cho trình dựng: trường nào đang gắn với tham số nào, để khóa việc bỏ trường và giới hạn kiểu.
export function boundFields(spec: EffectSpec, binding: Binding): Record<string, BoundField> {
  const bound: Record<string, BoundField> = {};
  for (const param of spec.params) {
    const key = binding[param.name];
    if (key) bound[key] = { param: t(param.label), types: param.types as FieldType[], required: param.required };
  }
  return bound;
}

export function setParam(binding: Binding, param: string, key: string | null): Binding {
  const { [param]: _old, ...rest } = binding;
  return key ? { ...rest, [param]: key } : rest;
}
