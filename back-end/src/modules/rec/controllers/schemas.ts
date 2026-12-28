import { z } from 'zod';

// Dùng chung cho tin tuyển dụng (yêu cầu học vấn) và hồ sơ ứng viên.
export const educationLevel = z.enum(['HIGH_SCHOOL', 'VOCATIONAL', 'COLLEGE', 'BACHELOR', 'MASTER', 'DOCTOR', 'OTHER']);

// Tiêu chí và trọng số của vị trí, cũng dùng cho nhu cầu tuyển dụng.
export const criterionSchema = z.object({
  name: z.string().trim().min(1, 'Vui lòng nhập tên tiêu chí.').max(100),
  groupName: z.string().trim().min(1, 'Vui lòng chọn nhóm.'),
  level: z.string().trim().min(1, 'Vui lòng nhập mức yêu cầu.').max(500, 'Mức yêu cầu tối đa 500 ký tự.'),
  weight: z.coerce.number().int().min(1).max(100),
  kind: z.enum(['REQUIRED', 'PREFERRED']).default('PREFERRED'),
  interviewOnly: z.boolean().default(false),
});
