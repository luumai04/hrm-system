import { expect, test } from 'vitest';
import { autoColon, autoSlash, parseDateText, parseTimeText } from './date-text';

test('ngày gõ theo dd/mm/yyyy, liền số hoặc dán YYYY-MM-DD đều đọc được', () => {
  expect(parseDateText('30/12/2026')).toBe('2026-12-30');
  expect(parseDateText('1/2/2026')).toBe('2026-02-01');
  expect(parseDateText('30122026')).toBe('2026-12-30');
  expect(parseDateText('2026-12-30')).toBe('2026-12-30');
});

test('ngày không có thật hoặc gõ dở thì bỏ', () => {
  for (const text of ['31/02/2026', '29/02/2026', '12/30/2026', '30/12', '30/12/26', '']) expect(parseDateText(text)).toBeNull();
  expect(parseDateText('29/02/2028')).toBe('2028-02-29');
});

test('giờ 24h', () => {
  expect(parseTimeText('8:30')).toBe('08:30');
  expect(parseTimeText('0830')).toBe('08:30');
  expect(parseTimeText('17:30:00')).toBe('17:30');
  for (const text of ['24:00', '12:60', '8', '']) expect(parseTimeText(text)).toBeNull();
});

test('tự thêm dấu khi gõ tới, không thêm khi đang xóa', () => {
  expect(autoSlash('30', '3')).toBe('30/');
  expect(autoSlash('30/12', '30/1')).toBe('30/12/');
  expect(autoSlash('30', '30/')).toBe('30');
  expect(autoColon('08', '0')).toBe('08:');
});
