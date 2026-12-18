import type { EffectSpec } from '../../../shared/form/index.ts';

// Đầu vào effect của đơn nghỉ: khoảng ngày kèm buổi đầu, buổi cuối để tính số ngày trừ phép.
export const leaveEffect: EffectSpec = {
  params: [
    { name: 'period', label: 'Thời gian nghỉ', types: ['daterange'], required: true },
    { name: 'firstSession', label: 'Buổi đầu', types: ['select'], required: false, values: ['ALL', 'AM', 'PM'] },
    { name: 'lastSession', label: 'Buổi cuối', types: ['select'], required: false, values: ['ALL', 'AM', 'PM'] },
    { name: 'reason', label: 'Lý do', types: ['text', 'textarea'], required: true },
    { name: 'files', label: 'Đính kèm', types: ['file'], required: false },
  ],
};
