import type { EffectSpec } from '../../../shared/form/index.ts';

// Đầu vào effect của đơn Onsite: địa điểm để chấm GPS, khoảng ngày và người đi cùng.
export const onsiteEffect: EffectSpec = {
  params: [
    { name: 'kind', label: 'Loại onsite', types: ['select'], required: true, values: ['CUSTOMER', 'CONFERENCE', 'TRAINING'] },
    { name: 'title', label: 'Tiêu đề', types: ['text'], required: true },
    { name: 'locationId', label: 'Địa điểm', types: ['location'], required: true },
    { name: 'period', label: 'Từ ngày, đến ngày', types: ['daterange'], required: true },
    { name: 'purpose', label: 'Mục đích', types: ['text', 'textarea'], required: true },
    { name: 'memberIds', label: 'Nhân viên tham gia', types: ['employees'], required: false },
  ],
};
