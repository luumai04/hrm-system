import type { FieldType } from '@form';

// Bản chụp một trường của đơn lúc gửi (theo form của loại đơn).
export interface FieldValue {
  key: string;
  label: string;
  type: FieldType;
  text: string;
  files?: { id: number; name: string }[];
}
