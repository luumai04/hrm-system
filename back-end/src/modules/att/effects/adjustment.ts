import type { EffectSpec } from '../../../shared/form/index.ts';

// Đầu vào effect của đơn điều chỉnh chấm công: bổ sung giờ vào, giờ ra cho một ca.
export const adjustmentEffect: EffectSpec = {
  params: [
    { name: 'date', label: 'Ngày', types: ['date'], required: true },
    { name: 'shiftId', label: 'Ca', types: ['shift'], required: true },
    { name: 'kind', label: 'Giờ cần bổ sung', types: ['select'], required: true, values: ['IN', 'OUT', 'BOTH'] },
    { name: 'checkIn', label: 'Giờ vào', types: ['time'], required: false },
    { name: 'checkOut', label: 'Giờ ra', types: ['time'], required: false },
    { name: 'reason', label: 'Lý do', types: ['text', 'textarea'], required: true },
  ],
};
