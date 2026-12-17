import { z } from 'zod';
import { blankToNull, dateStr, id, optionalId, optionalText } from '../../../shared/http.ts';
import { PERSONAL_FIELDS } from './policy.ts';

// Dữ liệu hồ sơ nhân viên (CORE F04.3, F04.4), dùng chung cho form, đề nghị cập nhật và import Excel.
export const profileSchema = z.object({
  fullName: z.string().trim().min(2, 'Họ tên từ 2 đến 100 ký tự.').max(100, 'Họ tên từ 2 đến 100 ký tự.'),
  gender: z.enum(['Nam', 'Nữ', 'Khác'], { error: 'Vui lòng chọn giới tính.' }),
  birthDate: dateStr,
  nationalId: blankToNull(z.string().regex(/^\d{12}$/, 'Số CCCD gồm đúng 12 chữ số.')),
  phone: z.string().regex(/^0\d{9}$/, 'Số điện thoại gồm 10 chữ số, bắt đầu bằng 0.'),
  workEmail: z.string().trim().toLowerCase().email('Email công ty không hợp lệ.'),
  personalEmail: blankToNull(z.string().trim().email('Email cá nhân không hợp lệ.')),
  address: optionalText(255),
  joinDate: dateStr,
  employeeType: z.enum(['PROBATION', 'OFFICIAL']).default('PROBATION'),
  officialDate: blankToNull(dateStr),
  workType: z.enum(['FULL_TIME', 'PART_TIME']).default('FULL_TIME'),
  workMode: z.enum(['OFFICE', 'REMOTE', 'HYBRID']).default('OFFICE'),
  birthPlace: optionalText(255),
  hometown: optionalText(255),
  nationality: optionalText(50),
  ethnicity: optionalText(50),
  maritalStatus: blankToNull(z.enum(['SINGLE', 'MARRIED', 'OTHER'])),
  nationalIdDate: blankToNull(dateStr),
  nationalIdPlace: optionalText(255),
  permanentAddress: optionalText(255),
  emergencyName: optionalText(100),
  emergencyRelation: optionalText(50),
  emergencyPhone: blankToNull(z.string().regex(/^0\d{9}$/, 'SĐT liên hệ khẩn cấp gồm 10 chữ số, bắt đầu bằng 0.')),
  educationLevel: blankToNull(z.enum(['HIGH_SCHOOL', 'VOCATIONAL', 'COLLEGE', 'BACHELOR', 'MASTER', 'DOCTOR', 'OTHER'])),
  major: optionalText(100),
  school: optionalText(255),
});

export const newEmployeeSchema = profileSchema.extend({
  departmentId: id,
  positionId: id,
  managerId: optionalId,
});

// CORE-05: phần nhân viên được tự đề nghị sửa.
export const personalSchema = profileSchema.pick(Object.fromEntries(PERSONAL_FIELDS.map((field) => [field, true])) as { [K in (typeof PERSONAL_FIELDS)[number]]: true });
