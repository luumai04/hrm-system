import { identityTemplate, templateField as f, type EffectDef } from '../../core/index.ts';

// Đầu vào effect của đơn OT: khung giờ làm thêm của từng người (tính OT, kiểm tra trùng ca).
// makeup: làm bù đi muộn, về sớm theo loại đơn; bỏ trống là theo cấu hình công ty.
export const otEffect: EffectDef = {
  spec: {
    params: [
      { name: 'date', label: 'Ngày làm thêm', types: ['date'], required: true },
      { name: 'startTime', label: 'Giờ bắt đầu', types: ['time'], required: true },
      { name: 'endTime', label: 'Giờ kết thúc', types: ['time'], required: true },
      { name: 'reason', label: 'Lý do', types: ['text', 'textarea'], required: true },
      { name: 'employeeIds', label: 'Nhân viên làm thêm', types: ['employees'], required: false },
      { name: 'makeupDate', label: 'Làm bù cho ngày', types: ['date'], required: false },
    ],
    config: [{ name: 'makeup', label: 'Cho dùng giờ làm thêm để bù đi muộn, về sớm', values: ['ON', 'OFF'], labels: { ON: 'Bật', OFF: 'Tắt' } }],
  },
  template: identityTemplate([
    f('date', 'date', 'Ngày làm thêm', true),
    f('startTime', 'time', 'Giờ bắt đầu', true),
    f('endTime', 'time', 'Giờ kết thúc', true),
    f('reason', 'textarea', 'Lý do', true),
    f('employeeIds', 'employees', 'Tạo cho nhân viên dưới quyền', false, { help: 'Bỏ trống là tạo cho bạn. Tạo cho nhân viên dưới quyền thì được duyệt ngay.' }),
    f('makeupDate', 'date', 'Làm bù cho ngày', false, { help: 'Chọn một ngày đi muộn hoặc về sớm trong cùng kỳ công. Phút làm thêm thực tế bù vào phút đi muộn, về sớm của ngày đó; phần đã bù không tính làm thêm giờ.' }),
  ]),
};
