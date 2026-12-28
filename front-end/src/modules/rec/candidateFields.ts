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
  { name: 'profileLink', label: 'Đường dẫn hồ sơ', placeholder: 'https://linkedin.com/in/...', full: true, section: 'Mong muốn' },
];

export const CANDIDATE_PROFILE_KEYS = candidateProfileFields.map((f) => f.name);

// Hai ô đồng ý (Luật 91/2025/QH15, chốt 13/12/2026): xử lý cho đợt tuyển này là bắt buộc, lưu hồ sơ cho cơ hội sau là tùy chọn.
export const CONSENT_FIELD: Field = { name: 'consent', label: 'Ứng viên đồng ý xử lý dữ liệu cá nhân cho đợt tuyển này', type: 'bool', full: true, section: 'Đồng ý' };
export const RETAIN_FIELD: Field = {
  name: 'retainConsent',
  label: 'Ứng viên đồng ý lưu hồ sơ cho cơ hội sau (không bắt buộc)',
  type: 'bool',
  full: true,
  help: 'Không đồng ý thì 30 ngày sau khi không trúng tuyển hoặc rút hồ sơ, hệ thống xóa CV, thông tin cá nhân và kết quả AI. Có đồng ý thì hồ sơ được giữ và có thể được gợi ý cho vị trí khác.',
  section: 'Đồng ý',
};
