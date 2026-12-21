import { identityTemplate, templateField as f, type EffectDef } from '../../core/index.ts';

// Đầu vào effect của đơn OT: khung giờ làm thêm của từng người (tính OT, kiểm tra trùng ca).
export const otEffect: EffectDef = {
  spec: {
    params: [
      { name: 'date', label: 'Ngày làm thêm', types: ['date'], required: true },
      { name: 'startTime', label: 'Giờ bắt đầu', types: ['time'], required: true },
      { name: 'endTime', label: 'Giờ kết thúc', types: ['time'], required: true },
      { name: 'reason', label: 'Lý do', types: ['text', 'textarea'], required: true },
      { name: 'employeeIds', label: 'Nhân viên làm thêm', types: ['employees'], required: false },
    ],
  },
  template: identityTemplate(
    [f('date', 'date', 'Ngày làm thêm', true), f('startTime', 'time', 'Giờ bắt đầu', true), f('endTime', 'time', 'Giờ kết thúc', true), f('reason', 'textarea', 'Lý do', true), f('employeeIds', 'employees', 'Tạo cho nhân viên trong Team', false, { help: 'Bỏ trống là tạo cho bạn. Tạo cho Team thì được duyệt ngay.' })],
    { date: ['date'], time: ['startTime', 'endTime'], reason: ['reason'], employeeIds: ['employeeIds'] },
  ),
};
