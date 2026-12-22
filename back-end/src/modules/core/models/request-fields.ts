import type { FieldType } from '../../../shared/form/index.ts';

export type RawValue = string | number | boolean | string[] | number[] | { from: string; to: string };
// Bản chụp lúc gửi đơn: HR đổi form sau đó thì đơn cũ vẫn đọc đúng.
export interface FieldValue {
  key: string;
  label: string;
  type: FieldType;
  value: RawValue;
  text: string;
  // Trường file: tên từng file để người xem mở được.
  files?: { id: number; name: string }[];
  // Tham số effect mà nghiệp vụ của đơn đã tự lưu (tiêu đề, lý do...): chỉ giữ để tra cứu, không hiện lại trong phần trường thêm.
  param?: string;
}
