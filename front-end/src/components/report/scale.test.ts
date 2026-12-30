import { describe, expect, it } from 'vitest';
import { axisTicks } from './scale';

describe('axisTicks', () => {
  it('chia trục sát số lớn nhất', () => {
    expect(axisTicks(126)).toEqual([0, 50, 100, 150]);
    expect(axisTicks(2046.83).at(-1)).toBe(2500);
    expect(axisTicks(100).at(-1)).toBe(100);
  });
  it('luôn đủ chỗ cho số lớn nhất, 3 đến 5 khoảng', () => {
    for (const max of [0.3, 1.7, 7, 12, 80.6, 126, 190, 999, 1001, 2783]) {
      const ticks = axisTicks(max);
      expect(ticks.at(-1)!).toBeGreaterThanOrEqual(max);
      expect(ticks.length - 1).toBeGreaterThanOrEqual(3);
      expect(ticks.length - 1).toBeLessThanOrEqual(5);
    }
  });
  it('số nguyên thì vạch chia cũng là số nguyên', () => {
    expect(axisTicks(1, true)).toEqual([0, 1]);
    expect(axisTicks(3, true)).toEqual([0, 1, 2, 3]);
  });
  it('không có số liệu vẫn có trục', () => {
    expect(axisTicks(0)).toEqual([0, 1, 2, 3, 4]);
  });
});
