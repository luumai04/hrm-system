import { t } from '@i18n';
import type { Field } from '@/components/data/form';
import { EDUCATION_LEVELS, GENDERS, toOptions } from '@/lib/labels';

// Thông tin thêm của ứng viên, không bắt buộc; dùng chung cho Thêm, Sửa và Xác nhận hồ sơ.
export const candidateProfileFields: Field[] = [
  { name: 'birthDate', label: t('Ngày sinh'), type: 'date', section: t('Cá nhân') },
  { name: 'gender', label: t('Giới tính'), type: 'select', options: toOptions(GENDERS), section: t('Cá nhân') },
  { name: 'address', label: t('Địa chỉ'), full: true, section: t('Cá nhân') },
  { name: 'currentCompany', label: t('Công ty hiện tại'), section: t('Kinh nghiệm và học vấn') },
  { name: 'currentTitle', label: t('Chức danh hiện tại'), section: t('Kinh nghiệm và học vấn') },
  { name: 'yearsExperience', label: t('Số năm kinh nghiệm'), type: 'number', step: '0.5', section: t('Kinh nghiệm và học vấn') },
  { name: 'educationLevel', label: t('Trình độ'), type: 'select', options: toOptions(EDUCATION_LEVELS), section: t('Kinh nghiệm và học vấn') },
  { name: 'school', label: t('Trường'), section: t('Kinh nghiệm và học vấn') },
  { name: 'major', label: t('Chuyên ngành'), section: t('Kinh nghiệm và học vấn') },
  { name: 'expectedSalary', label: t('Mức lương mong muốn (đồng)'), type: 'number', section: t('Mong muốn') },
  { name: 'availableDate', label: t('Ngày có thể đi làm'), type: 'date', section: t('Mong muốn') },
  { name: 'profileLink', label: t('Đường dẫn hồ sơ'), placeholder: t('https://linkedin.com/in/...'), full: true, section: t('Mong muốn') },
];

export const CANDIDATE_PROFILE_KEYS = candidateProfileFields.map((f) => f.name);

// Hai ô đồng ý (Luật 91/2025/QH15, chốt 13/12/2026): xử lý cho đợt tuyển này là bắt buộc, lưu hồ sơ cho cơ hội sau là tùy chọn.
export const CONSENT_FIELD: Field = { name: 'consent', label: t('Ứng viên đồng ý xử lý dữ liệu cá nhân cho đợt tuyển này'), type: 'bool', full: true, section: t('Đồng ý') };
export const RETAIN_FIELD: Field = {
  name: 'retainConsent',
  label: t('Ứng viên đồng ý lưu hồ sơ cho cơ hội sau (không bắt buộc)'),
  type: 'bool',
  full: true,
  help: t('Không đồng ý thì 30 ngày sau khi không trúng tuyển hoặc rút hồ sơ, hệ thống xóa CV, thông tin cá nhân và kết quả AI. Có đồng ý thì hồ sơ được giữ và có thể được gợi ý cho vị trí khác.'),
  section: t('Đồng ý'),
};
