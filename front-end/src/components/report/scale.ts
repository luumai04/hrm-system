// Vạch chia của trục giá trị: bước tròn (1, 2, 2,5, 5 × 10ⁿ), 3 đến 5 khoảng, đỉnh trục sát số lớn nhất để cột không bị lùn.
export function axisTicks(max: number, whole = false): number[] {
  if (max <= 0) return [0, 1, 2, 3, 4];
  const magnitude = 10 ** Math.floor(Math.log10(max));
  const options = [0.1, 0.2, 0.25, 0.5, 1, 2, 2.5, 5]
    .map((m) => m * magnitude)
    .filter((step) => !whole || Number.isInteger(step))
    .map((step) => ({ step, count: Math.ceil(max / step - 1e-9) }))
    .filter(({ count }) => count >= (whole && max < 3 ? 1 : 3) && count <= 5);
  // Cùng đỉnh trục thì lấy ít vạch hơn cho dễ đọc.
  const best = options.reduce((a, b) => (b.step * b.count <= a.step * a.count * (1 + 1e-9) ? b : a));
  return Array.from({ length: best.count + 1 }, (_, i) => Number((best.step * i).toPrecision(12)));
}
