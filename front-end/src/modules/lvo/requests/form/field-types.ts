import type { FieldType } from '@form';

// Tên kiểu trường HR nhìn thấy; thứ tự là thứ tự trong menu Thêm trường.
export const FIELD_TYPE_LABELS: Record<FieldType, string> = {
  text: 'Chữ ngắn',
  textarea: 'Đoạn văn',
  number: 'Số',
  money: 'Số tiền',
  date: 'Ngày',
  daterange: 'Khoảng ngày',
  dates: 'Nhiều ngày',
  time: 'Giờ',
  select: 'Chọn một',
  multiselect: 'Chọn nhiều',
  employee: 'Chọn một nhân viên',
  employees: 'Chọn nhiều nhân viên',
  shift: 'Chọn ca',
  dayTemplate: 'Mẫu ca trong ngày',
  location: 'Chọn địa điểm',
  boolean: 'Có / Không',
  file: 'Tệp đính kèm',
};
export const FIELD_TYPES = Object.keys(FIELD_TYPE_LABELS) as FieldType[];
