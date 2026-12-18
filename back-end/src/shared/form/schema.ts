import { z } from 'zod';

// Schema form đơn từ (chủ dự án chốt 18/12/2026). Thư mục này không import gì ngoài zod để front-end dùng chung.
export const FIELD_TYPES = ['text', 'textarea', 'number', 'money', 'date', 'daterange', 'dates', 'time', 'select', 'multiselect', 'employee', 'employees', 'shift', 'dayTemplate', 'location', 'boolean', 'file'] as const;
export type FieldType = (typeof FIELD_TYPES)[number];

export const MAX_FIELDS = 30;
export const MAX_OPTIONS = 50;
export const MAX_FILES = 3;
export const MAX_DATES = 31;

// Điều kiện hiện theo cú pháp json-logic, chỉ các toán tử ở conditions.ts.
export type Condition = Record<string, unknown>;

const option = z.object({ value: z.string().min(1).max(100), label: z.string().trim().min(1, 'Lựa chọn chưa có tên.').max(100) });

const fieldSchema = z.object({
  // Không đổi sau khi tạo: đơn đã gửi, liên kết effect và điều kiện đều trỏ tới key.
  key: z.string().regex(/^[a-z0-9_]{1,40}$/i, 'Key của trường không hợp lệ.'),
  type: z.enum(FIELD_TYPES, 'Kiểu trường không hợp lệ.'),
  label: z.string().trim().min(1, 'Vui lòng nhập tên trường.').max(100),
  required: z.boolean(),
  help: z.string().max(300).optional(),
  options: z.array(option).optional(),
  min: z.number().optional(),
  max: z.number().optional(),
  visibleWhen: z.record(z.string(), z.unknown()).optional(),
});

// Thứ tự trong mảng là thứ tự hiển thị.
export const formSchema = z.object({ fields: z.array(fieldSchema).max(MAX_FIELDS, `Mỗi loại đơn tối đa ${MAX_FIELDS} trường.`) });

export type Field = z.infer<typeof fieldSchema>;
export type FormSchema = z.infer<typeof formSchema>;

// field rỗng là lỗi của cả form hoặc của tham số effect.
export interface Issue {
  field: string;
  message: string;
}

export const isChoice = (type: FieldType) => type === 'select' || type === 'multiselect';
export const isNumeric = (type: FieldType) => type === 'number' || type === 'money';
