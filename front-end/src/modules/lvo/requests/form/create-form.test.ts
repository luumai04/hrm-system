import { describe, expect, it } from 'vitest';
import { answerOf, formFields, stripPrefix } from './create-form';
import { NO_LOOKUPS } from './schema-fields';
import type { FormSchema } from '@form';

const form: FormSchema = {
  fields: [
    { key: 'type', type: 'select', label: 'Loại', required: true, options: [{ value: 'A', label: 'A' }, { value: 'B', label: 'B' }] },
    { key: 'detail', type: 'text', label: 'Chi tiết', required: true, visibleWhen: { '==': [{ var: 'type' }, 'B'] } },
  ],
};

describe('biểu mẫu Tạo đơn từ', () => {
  it('trường tên trùng ô chọn loại đơn không đụng nhau nhờ tiền tố', () => {
    expect(formFields(form, NO_LOOKUPS).map((f) => f.name)).toEqual(['f_type', 'f_detail']);
    expect(stripPrefix({ type: 'rt:3', f_type: 'B', f_detail: 'x' })).toEqual({ type: 'B', detail: 'x' });
  });
  it('ô ẩn hiện theo điều kiện trên giá trị đang nhập', () => {
    const [, detail] = formFields(form, NO_LOOKUPS);
    expect(detail!.when!({ type: 'rt:3', f_type: 'A' })).toBe(false);
    expect(detail!.when!({ type: 'rt:3', f_type: 'B' })).toBe(true);
  });
  it('ô Ca lấy danh sách và gợi ý do nhóm đơn đưa vào; đọc được giá trị của một trường', () => {
    const shifts: FormSchema = { fields: [{ key: 'shiftId', type: 'shift', label: 'Ca', required: true }] };
    const [shift] = formFields(shifts, { ...NO_LOOKUPS, shifts: [{ value: '3', label: 'Sáng 08:00–12:00' }], shiftHint: 'Chọn ngày trước' });
    expect(shift!.options).toEqual([{ value: '3', label: 'Sáng 08:00–12:00' }]);
    expect(shift!.placeholder).toBe('Chọn ngày trước');
    expect(formFields(shifts, NO_LOOKUPS)[0]!.placeholder).toBe('Chọn ca');
    expect(answerOf({ f_date: '2026-12-18', date: 'x' }, 'date')).toBe('2026-12-18');
  });
});
