import { identityTemplate, templateField as f, type EffectDef } from '../../core/index.ts';

// Đầu vào effect của đơn đổi ca: các ngày cần đổi và mẫu khung giờ mới.
export const shiftChangeEffect: EffectDef = {
  spec: {
    params: [
      { name: 'dates', label: 'Các ngày đổi', types: ['dates'], required: true },
      { name: 'dayTemplateId', label: 'Mẫu ca trong ngày mới', types: ['dayTemplate'], required: true },
      { name: 'reason', label: 'Lý do', types: ['text', 'textarea'], required: true },
    ],
  },
  template: identityTemplate([f('dates', 'dates', 'Các ngày đổi', true), f('dayTemplateId', 'dayTemplate', 'Mẫu ca trong ngày mới', true), f('reason', 'textarea', 'Lý do', true)]),
};
