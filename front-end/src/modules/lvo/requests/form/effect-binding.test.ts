import { describe, expect, it } from 'vitest';
import type { EffectSpec } from '@form';
import { boundFields, setParam } from './effect-binding';

const spec: EffectSpec = {
  params: [
    { name: 'minutes', label: 'Số phút', types: ['number'], required: true },
    { name: 'reason', label: 'Lý do', types: ['text', 'textarea'], required: true },
    { name: 'note', label: 'Ghi chú', types: ['text'], required: false },
  ],
};

describe('boundFields', () => {
  it('cho trình dựng biết trường nào đang gắn, với tham số nào và kiểu nào được đổi sang', () => {
    expect(boundFields(spec, { minutes: 'm1', reason: 'r1' })).toEqual({
      m1: { param: 'Số phút', types: ['number'], required: true },
      r1: { param: 'Lý do', types: ['text', 'textarea'], required: true },
    });
  });
  it('không có liên kết thì không khóa trường nào', () => {
    expect(boundFields(spec, {})).toEqual({});
  });
  it('bỏ qua liên kết của tham số không còn trong đơn gốc', () => {
    expect(boundFields(spec, { cu: 'x' })).toEqual({});
  });
});

describe('setParam', () => {
  it('gắn, đổi và bỏ gắn một tham số', () => {
    const one = setParam({}, 'minutes', 'm1');
    expect(one).toEqual({ minutes: 'm1' });
    expect(setParam(one, 'minutes', 'm2')).toEqual({ minutes: 'm2' });
    expect(setParam(one, 'minutes', null)).toEqual({});
  });
  it('không sửa liên kết cũ', () => {
    const before = { minutes: 'm1' };
    setParam(before, 'reason', 'r1');
    expect(before).toEqual({ minutes: 'm1' });
  });
});
