import { identityTemplate, options, templateField as f, type EffectDef } from '../../core/index.ts';

// Đầu vào effect của đơn đi muộn, về sớm: phủ đúng số phút trong ca, không tính muộn/sớm.
export const lateEarlyEffect: EffectDef = {
  spec: {
    params: [
      { name: 'date', label: 'Ngày', types: ['date'], required: true },
      { name: 'shiftId', label: 'Ca', types: ['shift'], required: true },
      { name: 'kind', label: 'Đi muộn hay về sớm', types: ['select'], required: true, values: ['LATE', 'EARLY'] },
      { name: 'minutes', label: 'Số phút', types: ['number'], required: true },
      { name: 'reason', label: 'Lý do', types: ['text', 'textarea'], required: true },
    ],
  },
  template: identityTemplate(
    [
      f('date', 'date', 'Ngày', true),
      f('shiftId', 'shift', 'Ca', true),
      f('kind', 'select', 'Đi muộn hay về sớm', true, { options: options(['LATE', 'Đi muộn'], ['EARLY', 'Về sớm']) }),
      f('minutes', 'number', 'Số phút', true, { min: 1 }),
      f('reason', 'textarea', 'Lý do', true),
    ],
    { day: ['date', 'shiftId'], lateKind: ['kind'], minutes: ['minutes'], reason: ['reason'] },
  ),
};
