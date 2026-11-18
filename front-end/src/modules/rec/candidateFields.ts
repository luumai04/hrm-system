import type { Field } from '@/components/data/form';
import { EDUCATION_LEVELS, GENDERS, toOptions } from '@/lib/labels';

// Thông tin thêm của ứng viên, không bắt buộc; dùng chung cho Thêm, Sửa và Xác nhận hồ sơ.
export const candidateProfileFields: Field[] = [
  { name: 'birthDate', label: 'Ngày sinh', type: 'date', section: 'Cá nhân' },
  { name: 'gender', label: 'Giới tính', type: 'select', options: toOptions(GENDERS), section: 'Cá nhân' },
  { name: 'address', label: 'Địa chỉ', full: true, section: 'Cá nhân' },
  { name: 'currentCompany', label: 'Công ty hiện tại', section: 'Kinh nghiệm và học vấn' },
  { name: 'currentTitle', label: 'Chức danh hiện tại', section: 'Kinh nghiệm và học vấn' },
  { name: 'yearsExperience', label: 'Số năm kinh nghiệm', type: 'number', step: '0.5', section: 'Kinh nghiệm và học vấn' },
  { name: 'educationLevel', label: 'Trình độ', type: 'select', options: toOptions(EDUCATION_LEVELS), section: 'Kinh nghiệm và học vấn' },
  { name: 'school', label: 'Trường', section: 'Kinh nghiệm và học vấn' },
  { name: 'major', label: 'Chuyên ngành', section: 'Kinh nghiệm và học vấn' },
  { name: 'expectedSalary', label: 'Mức lương mong muốn (đồng)', type: 'number', section: 'Mong muốn' },
  { name: 'availableDate', label: 'Ngày có thể đi làm', type: 'date', section: 'Mong muốn' },
  { name: 'profileLink', label: 'Link hồ sơ', placeholder: 'https://linkedin.com/in/...', full: true, section: 'Mong muốn' },
];

export const CANDIDATE_PROFILE_KEYS = candidateProfileFields.map((f) => f.name);
