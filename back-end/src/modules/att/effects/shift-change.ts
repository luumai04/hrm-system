import type { EffectSpec } from '../../../shared/form/index.ts';

// Đầu vào effect của đơn đổi ca: các ngày cần đổi và mẫu khung giờ mới.
export const shiftChangeEffect: EffectSpec = {
  params: [
    { name: 'dates', label: 'Các ngày đổi', types: ['dates'], required: true },
    { name: 'dayTemplateId', label: 'Mẫu khung giờ mới', types: ['dayTemplate'], required: true },
    { name: 'reason', label: 'Lý do', types: ['text', 'textarea'], required: true },
  ],
};
