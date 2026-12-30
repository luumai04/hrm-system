import { expect, test } from 'vitest';
import { countChanges } from './unsaved';

test('Đếm mục đã sửa: ô trống viết khác nhau không tính là thay đổi, sửa rồi trả lại như cũ thì về 0', () => {
  const saved = { name: 'Nghỉ phép', note: null, days: 14, types: ['A'] };
  expect(countChanges({ ...saved, note: '' }, saved)).toBe(0);
  expect(countChanges({ ...saved, days: 15, types: ['A', 'B'] }, saved)).toBe(2);
  expect(countChanges({ ...saved, types: ['A'] }, saved)).toBe(0);
});
