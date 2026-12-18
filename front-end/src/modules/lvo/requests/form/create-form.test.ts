import { describe, expect, it } from 'vitest';
import { formFields, stripPrefix } from './create-form';
import { NO_LOOKUPS } from './schema-fields';
import type { FormSchema } from '@form';

const form: FormSchema = {
  fields: [
    { key: 'type', type: 'select', label: 'Loại', required: true, options: [{ value: 'A', label: 'A' }, { value: 'B', label: 'B' }] },
    { key: 'detail', type: 'text', label: 'Chi tiết', required: true, visibleWhen: { '==': [{ var: 'type' }, 'B'] } },
  ],
};

describe('form Tạo đơn từ', () => {
  it('trường tên trùng ô chọn loại đơn không đụng nhau nhờ tiền tố', () => {
    expect(formFields(form, NO_LOOKUPS).map((f) => f.name)).toEqual(['f_type', 'f_detail']);
    expect(stripPrefix({ type: 'rt:3', f_type: 'B', f_detail: 'x' })).toEqual({ type: 'B', detail: 'x' });
  });
  it('ô ẩn hiện theo điều kiện trên giá trị đang nhập', () => {
    const [, detail] = formFields(form, NO_LOOKUPS);
    expect(detail!.when!({ type: 'rt:3', f_type: 'A' })).toBe(false);
    expect(detail!.when!({ type: 'rt:3', f_type: 'B' })).toBe(true);
  });
});
