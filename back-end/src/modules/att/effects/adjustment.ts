import { identityTemplate, options, templateField as f, type EffectDef } from '../../core/index.ts';

// Đầu vào effect của đơn điều chỉnh chấm công: bổ sung giờ vào, giờ ra cho một ca.
export const adjustmentEffect: EffectDef = {
  spec: {
    params: [
      { name: 'date', label: 'Ngày', types: ['date'], required: true },
      { name: 'shiftId', label: 'Ca', types: ['shift'], required: true },
      { name: 'kind', label: 'Giờ cần bổ sung', types: ['select'], required: true, values: ['IN', 'OUT', 'BOTH'] },
      { name: 'checkIn', label: 'Giờ vào', types: ['time'], required: false },
      { name: 'checkOut', label: 'Giờ ra', types: ['time'], required: false },
      { name: 'reason', label: 'Lý do', types: ['text', 'textarea'], required: true },
    ],
  },
  // Giờ vào, giờ ra chỉ hiện khi loại bổ sung cần đến chúng.
  template: identityTemplate(
    [
      f('date', 'date', 'Ngày', true),
      f('shiftId', 'shift', 'Ca', true),
      f('kind', 'select', 'Giờ cần bổ sung', true, { options: options(['IN', 'Giờ vào'], ['OUT', 'Giờ ra'], ['BOTH', 'Cả giờ vào và ra']) }),
      f('checkIn', 'time', 'Giờ vào', true, { visibleWhen: { in: [{ var: 'kind' }, ['IN', 'BOTH']] } }),
      f('checkOut', 'time', 'Giờ ra', true, { visibleWhen: { in: [{ var: 'kind' }, ['OUT', 'BOTH']] } }),
      f('reason', 'textarea', 'Lý do', true),
    ],
    { day: ['date', 'shiftId'], punch: ['kind', 'checkIn', 'checkOut'], reason: ['reason'] },
  ),
};
