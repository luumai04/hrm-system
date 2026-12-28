import type { FieldType } from '@form';
import { t } from '@i18n';

// Tên kiểu trường HR nhìn thấy; thứ tự là thứ tự trong menu Thêm trường.
export const FIELD_TYPE_LABELS: Record<FieldType, string> = {
  text: t('Chữ ngắn'),
  textarea: t('Đoạn văn'),
  number: t('Số'),
  money: t('Số tiền'),
  date: t('Ngày'),
  daterange: t('Khoảng ngày'),
  dates: t('Nhiều ngày'),
  time: t('Giờ'),
  select: t('Chọn một'),
  multiselect: t('Chọn nhiều'),
  employee: t('Chọn một nhân viên'),
  employees: t('Chọn nhiều nhân viên'),
  shift: t('Chọn ca'),
  dayTemplate: t('Mẫu ca trong ngày'),
  location: t('Chọn địa điểm'),
  boolean: t('Có / Không'),
  file: t('Tệp đính kèm'),
};
export const FIELD_TYPES = Object.keys(FIELD_TYPE_LABELS) as FieldType[];
