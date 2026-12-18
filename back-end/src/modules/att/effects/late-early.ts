import type { EffectSpec } from '../../../shared/form/index.ts';

// Đầu vào effect của đơn đi muộn, về sớm: phủ đúng số phút trong ca, không tính muộn/sớm.
export const lateEarlyEffect: EffectSpec = {
  params: [
    { name: 'date', label: 'Ngày', types: ['date'], required: true },
    { name: 'shiftId', label: 'Ca', types: ['shift'], required: true },
    { name: 'kind', label: 'Đi muộn hay về sớm', types: ['select'], required: true, values: ['LATE', 'EARLY'] },
    { name: 'minutes', label: 'Số phút', types: ['number'], required: true },
    { name: 'reason', label: 'Lý do', types: ['text', 'textarea'], required: true },
  ],
};
