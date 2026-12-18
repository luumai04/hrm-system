import type { EffectSpec } from '../../../shared/form/index.ts';

// Đầu vào effect của đơn OT: khung giờ làm thêm của từng người (tính OT, kiểm tra trùng ca).
export const otEffect: EffectSpec = {
  params: [
    { name: 'date', label: 'Ngày làm thêm', types: ['date'], required: true },
    { name: 'startTime', label: 'Giờ bắt đầu', types: ['time'], required: true },
    { name: 'endTime', label: 'Giờ kết thúc', types: ['time'], required: true },
    { name: 'reason', label: 'Lý do', types: ['text', 'textarea'], required: true },
    { name: 'employeeIds', label: 'Nhân viên làm thêm', types: ['employees'], required: false },
  ],
};
