import { identityTemplate, options, templateField as f, type EffectDef } from '../../core/index.ts';

// Đầu vào effect của đơn Onsite: địa điểm để chấm GPS, khoảng ngày và người đi cùng.
export const onsiteEffect: EffectDef = {
  spec: {
    params: [
      { name: 'kind', label: 'Loại onsite', types: ['select'], required: true, values: ['CUSTOMER', 'CONFERENCE', 'TRAINING'] },
      { name: 'title', label: 'Tiêu đề', types: ['text'], required: true },
      { name: 'locationId', label: 'Địa điểm', types: ['location'], required: true },
      { name: 'period', label: 'Từ ngày, đến ngày', types: ['daterange'], required: true },
      { name: 'purpose', label: 'Mục đích', types: ['text', 'textarea'], required: true },
      { name: 'memberIds', label: 'Nhân viên tham gia', types: ['employees'], required: false },
    ],
  },
  template: identityTemplate(
    [
      f('title', 'text', 'Tiêu đề', true),
      f('kind', 'select', 'Loại onsite', true, { options: options(['CUSTOMER', 'Onsite khách hàng'], ['CONFERENCE', 'Hội nghị'], ['TRAINING', 'Tập huấn']) }),
      f('locationId', 'location', 'Địa điểm', true),
      f('period', 'daterange', 'Từ ngày, đến ngày', true),
      f('purpose', 'textarea', 'Mục đích', true),
      f('memberIds', 'employees', 'Nhân viên tham gia', false, { help: 'Bỏ trống là chỉ bạn tham gia. Nhân viên Team được duyệt ngay.' }),
    ],
    { title: ['title'], kind: ['kind'], locationId: ['locationId'], period: ['period'], purpose: ['purpose'], memberIds: ['memberIds'] },
  ),
};
