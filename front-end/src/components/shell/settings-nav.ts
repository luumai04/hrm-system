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
    label: 'Tổ chức',
    items: [
      { label: 'Công ty', to: '/cau-hinh/cong-ty', access: [['core.org', 'update']] },
      { label: 'Phòng ban', to: '/cau-hinh/phong-ban', access: [['core.department', 'update']] },
      { label: 'Chức danh', to: '/cau-hinh/chuc-danh', access: [['core.position', 'update']] },
      { label: 'Hợp đồng', to: '/cau-hinh/hop-dong', access: [['contract.settings', 'update']] },
      { label: 'Loại văn bản', to: '/cau-hinh/tai-lieu', access: [['document.settings', 'update']] },
    ],
  },
  {
    label: 'Chấm công',
    items: [
      { label: 'Ca làm việc', to: '/cau-hinh/ca', access: [['att.setup', 'create']] },
      { label: 'Mẫu ca trong ngày', to: '/cau-hinh/khung-gio', access: [['att.setup', 'create']] },
      { label: 'Mẫu lịch làm việc', to: '/cau-hinh/lich-mau', access: [['att.setup', 'create']] },
      { label: 'Cách xếp lịch', to: '/cau-hinh/cach-xep-lich', access: [['att.setup', 'update']] },
      { label: 'Lịch làm việc', to: '/cau-hinh/lich-lam-viec', access: [['att.calendar', 'update']] },
      { label: 'Thiết bị chấm công', to: '/cau-hinh/thiet-bi', access: [['att.device']] },
      { label: 'Tham số chấm công', to: '/cau-hinh/cham-cong', access: [['att.settings', 'update'], ['core.settings', 'update']] },
      { label: 'Cảnh báo quá tải', to: '/cau-hinh/canh-bao', access: [['alerts.settings', 'update']] },
    ],
  },
  {
    label: 'Đơn từ',
    items: [
      { label: 'Loại đơn', to: '/cau-hinh/loai-don', access: [['core.approval', 'update']] },
      { label: 'Địa điểm làm việc', to: '/cau-hinh/dia-diem', access: [['lvo.location', 'create']] },
      { label: 'Ngưỡng nhân sự', to: '/cau-hinh/nguong-nhan-su', access: [['lvo.staffing', 'create']] },
      { label: 'Tham số nghỉ phép, công tác', to: '/cau-hinh/nghi-phep', access: [['lvo.settings', 'update']] },
    ],
  },
  {
    label: 'Tuyển dụng',
    items: [
      { label: 'Tham số tuyển dụng', to: '/cau-hinh/tuyen-dung', access: [['rec.settings', 'update'], ['core.approval', 'update']] },
      { label: 'Đánh giá AI', to: '/cau-hinh/danh-gia-ai', access: [['aie.settings', 'update']] },
    ],
  },
  {
    label: 'AI',
    items: [
      { label: 'Mô hình AI', to: '/cau-hinh/mo-hinh-ai', access: [['aie.model']] },
      { label: 'Giới hạn xử lý AI', to: '/cau-hinh/xu-ly-ai', access: [['aieops.settings', 'update']] },
      { label: 'Trợ lý AI', to: '/cau-hinh/tro-ly-ai', access: [['agt.settings', 'update']] },
    ],
  },
  {
    label: 'Hệ thống',
    items: [
      { label: 'Tài khoản', to: '/cau-hinh/tai-khoan', access: [['core.account']] },
      { label: 'Vai trò, phân quyền', to: '/cau-hinh/vai-tro', access: [['core.role']] },
      { label: 'Tham số hệ thống', to: '/cau-hinh/he-thong', access: [['core.settings', 'update']] },
      { label: 'Nhật ký thao tác', to: '/cau-hinh/nhat-ky', access: [['core.audit']] },
      // AGT-02: Admin xem nhật ký trợ lý, không kèm nội dung hội thoại.
      { label: 'Nhật ký trợ lý AI', to: '/cau-hinh/nhat-ky-tro-ly', access: [['agt.log']] },
    ],
  },
];

export const SETTINGS_ACCESS = SETTINGS_NAV.flatMap((group) => group.items.flatMap((item) => item.access));

// Mục đang mở, kể cả trang chi tiết bên trong (loại đơn).
export const settingsItemOf = (pathname: string) => SETTINGS_NAV.flatMap((group) => group.items).find((item) => pathname === item.to || pathname.startsWith(`${item.to}/`));
