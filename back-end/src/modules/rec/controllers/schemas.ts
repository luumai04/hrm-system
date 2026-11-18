import { z } from 'zod';

// Dùng chung cho tin tuyển dụng (yêu cầu học vấn) và hồ sơ ứng viên.
export const educationLevel = z.enum(['HIGH_SCHOOL', 'VOCATIONAL', 'COLLEGE', 'BACHELOR', 'MASTER', 'DOCTOR', 'OTHER']);
