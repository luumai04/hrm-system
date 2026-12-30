import { t } from '@i18n';
import type { NavAction } from './nav';

export interface SettingsLink {
  label: string;
  to: string;
  // Đủ một trong các quyền là thấy, cùng quy ước với menu chính.
  access: [string, NavAction?][];
}

// Trang Cấu hình (chủ dự án chốt 25/12/2026): một mục trên menu chính, bên trong là menu trái theo mảng.
// Danh mục và tham số của cùng một mảng nằm cạnh nhau, mỗi mục là một trang riêng.
export const SETTINGS_NAV: { label: string; items: SettingsLink[] }[] = [
  {
    label: t('Tổ chức'),
    items: [
      { label: t('Công ty'), to: '/cau-hinh/cong-ty', access: [['core.org', 'update']] },
      { label: t('Phòng ban@@menu'), to: '/cau-hinh/phong-ban', access: [['core.department', 'update']] },
      { label: t('Chức danh@@menu'), to: '/cau-hinh/chuc-danh', access: [['core.position', 'update']] },
      { label: t('Hợp đồng@@menu'), to: '/cau-hinh/hop-dong', access: [['contract.settings', 'update']] },
      { label: t('Loại văn bản@@menu'), to: '/cau-hinh/tai-lieu', access: [['document.settings', 'update']] },
    ],
  },
  {
    label: t('Chấm công'),
    items: [
      { label: t('Ca làm việc@@menu'), to: '/cau-hinh/ca', access: [['att.setup', 'create']] },
      { label: t('Mẫu ca trong ngày'), to: '/cau-hinh/khung-gio', access: [['att.setup', 'create']] },
      { label: t('Mẫu lịch làm việc'), to: '/cau-hinh/lich-mau', access: [['att.setup', 'create']] },
      { label: t('Cách xếp lịch'), to: '/cau-hinh/cach-xep-lich', access: [['att.setup', 'update']] },
      { label: t('Ngày lễ, ngày làm bù'), to: '/cau-hinh/lich-lam-viec', access: [['att.calendar', 'update']] },
      { label: t('Thiết bị chấm công'), to: '/cau-hinh/thiet-bi', access: [['att.device']] },
      { label: t('Tham số chấm công'), to: '/cau-hinh/cham-cong', access: [['att.settings', 'update'], ['core.settings', 'update']] },
      { label: t('Cảnh báo quá tải'), to: '/cau-hinh/canh-bao', access: [['alerts.settings', 'update']] },
    ],
  },
  {
    label: t('Đơn từ'),
    items: [
      { label: t('Loại đơn@@menu'), to: '/cau-hinh/loai-don', access: [['core.approval', 'update']] },
      { label: t('Địa điểm làm việc'), to: '/cau-hinh/dia-diem', access: [['lvo.location', 'create']] },
      { label: t('Ngưỡng nhân sự'), to: '/cau-hinh/nguong-nhan-su', access: [['lvo.staffing', 'create']] },
      { label: t('Tham số nghỉ phép, công tác'), to: '/cau-hinh/nghi-phep', access: [['lvo.settings', 'update']] },
    ],
  },
  {
    label: t('Tuyển dụng'),
    items: [
      { label: t('Tham số tuyển dụng'), to: '/cau-hinh/tuyen-dung', access: [['rec.settings', 'update'], ['core.approval', 'update']] },
      { label: t('Mẫu thư ứng viên'), to: '/cau-hinh/mau-thu', access: [['rec.settings', 'update']] },
      { label: t('Đánh giá AI'), to: '/cau-hinh/danh-gia-ai', access: [['aie.settings', 'update']] },
    ],
  },
  {
    label: 'AI',
    items: [
      { label: t('Mô hình AI'), to: '/cau-hinh/mo-hinh-ai', access: [['aie.model']] },
      { label: t('Giới hạn xử lý AI'), to: '/cau-hinh/xu-ly-ai', access: [['aieops.settings', 'update']] },
      { label: t('Trợ lý AI'), to: '/cau-hinh/tro-ly-ai', access: [['agt.settings', 'update']] },
    ],
  },
  {
    label: t('Hệ thống'),
    items: [
      { label: t('Tài khoản@@menu'), to: '/cau-hinh/tai-khoan', access: [['core.account']] },
      { label: t('Vai trò, phân quyền'), to: '/cau-hinh/vai-tro', access: [['core.role']] },
      { label: t('Tham số hệ thống'), to: '/cau-hinh/he-thong', access: [['core.settings', 'update']] },
      { label: t('Nhật ký thao tác'), to: '/cau-hinh/nhat-ky', access: [['core.audit']] },
      // AGT-02: Admin xem nhật ký trợ lý, không kèm nội dung hội thoại.
      { label: t('Nhật ký trợ lý AI'), to: '/cau-hinh/nhat-ky-tro-ly', access: [['agt.log']] },
    ],
  },
];

export const SETTINGS_ACCESS = SETTINGS_NAV.flatMap((group) => group.items.flatMap((item) => item.access));

// Mục đang mở, kể cả trang chi tiết bên trong (loại đơn).
export const settingsItemOf = (pathname: string) => SETTINGS_NAV.flatMap((group) => group.items).find((item) => pathname === item.to || pathname.startsWith(`${item.to}/`));
