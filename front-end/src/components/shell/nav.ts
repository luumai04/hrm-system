import {
  BarChart3,
  BookOpen,
  BotMessageSquare,
  BriefcaseBusiness,
  CalendarCheck,
  FileText,
  Fingerprint,
  Home,
  MapPin,
  Settings,
  UserRound,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { t } from '@i18n';
import { SETTINGS_ACCESS } from './settings-nav';

export type NavAction = 'view' | 'create' | 'update' | 'approve';

// Một mục menu. Mục có children là mục cha mở ra (drill-down); mục có tabs là nhiều trang gộp làm một,
// mở vào tab đầu tiên đủ quyền và hiện thanh tab phía trên trang.
export interface NavItem {
  label: string;
  icon?: LucideIcon;
  // Nhãn nhóm trên thanh menu; các mục cùng nhóm phải đứng liền nhau.
  group?: string;
  to?: string;
  // Đủ một trong các quyền là thấy (vd. HR xem cả công ty, Manager xem team); không khai báo là ai cũng thấy.
  // Ban giám đốc chỉ đọc nên không có quyền sửa; trang quản lý nào cần cho họ xem thì thêm ['home.board'].
  access?: [string, NavAction?][];
  needsEmployee?: boolean;
  // Chỉ có khi Admin chọn chấm công trên hệ thống (core.attendance_mode = SYSTEM).
  needsAppPunch?: boolean;
  badge?: 'inbox';
  // Trang chi tiết thuộc mục này, để menu vẫn sáng khi mở hồ sơ, vị trí...
  prefix?: string;
  tabs?: NavItem[];
  children?: NavItem[];
}

export const NAV: NavItem[] = [
  { label: t('Tổng quan'), icon: Home, to: '/' },
  // AGT: mọi vai trò; trợ lý chỉ trả dữ liệu trong quyền của người hỏi.
  { label: t('Trợ lý AI'), icon: BotMessageSquare, to: '/tro-ly', access: [['agt.chat']] },
  {
    label: t('Của tôi'),
    group: t('Cá nhân'),
    icon: UserRound,
    children: [
      { label: t('Chấm công@@nút'), to: '/cham-cong', access: [['att.punch', 'create']], needsEmployee: true, needsAppPunch: true },
      { label: t('Công của tôi'), to: '/cham-cong/cua-toi', access: [['att.punch', 'create']], needsEmployee: true },
      { label: t('Quỹ phép của tôi'), to: '/phep-cua-toi', access: [['lvo.balance']], needsEmployee: true },
      { label: t('Hồ sơ của tôi'), to: '/ho-so', needsEmployee: true },
    ],
  },
  {
    // Module Đơn từ: nghỉ phép, điều chỉnh chấm công, đổi ca là các loại đơn trong mục Đơn từ.
    label: t('Đơn từ'),
    group: t('Cá nhân'),
    icon: FileText,
    children: [
      // Duyệt đơn cũng ở đây (tab Cần tôi duyệt), số đơn chờ duyệt hiện cạnh tên mục.
      { label: t('Đơn từ'), to: '/don-tu', badge: 'inbox', access: [['lvo.leave'], ['att.adjustment'], ['att.shift_change'], ['att.ot'], ['lvo.onsite']] },
      { label: t('Làm thêm giờ'), to: '/don-tu/ot', access: [['att.ot']] },
      { label: t('Công tác'), to: '/onsite', access: [['lvo.onsite']] },
      // LVO-06: xem ai vắng trước khi tạo đơn; HR, Ban giám đốc xem cả công ty.
      { label: t('Lịch vắng mặt'), to: '/don-tu/lich-vang', access: [['lvo.leave']] },
      { label: t('Quỹ phép'), to: '/don-tu/quy-phep', access: [['lvo.balance', 'update'], ['home.board']] },
    ],
  },
  // Nội quy, quy chế của công ty: mọi người xem, HR đăng.
  { label: t('Tài liệu'), group: t('Cá nhân'), icon: BookOpen, to: '/tai-lieu' },
  {
    label: t('Nhân sự'),
    group: t('Quản lý'),
    icon: Users,
    children: [
      // Gồm danh sách, thẻ và sơ đồ tổ chức. HR thấy cả công ty, Manager thấy team.
      { label: t('Nhân viên@@menu'), to: '/nhan-vien', prefix: '/nhan-vien', access: [['core.assignment'], ['att.ot', 'approve']] },
      { label: t('Hợp đồng@@menu'), to: '/hop-dong', access: [['core.contract', 'create'], ['home.board']] },
      // HOME-01: HR quản lý tin; mọi người đọc ở Tổng quan và trang Bảng tin.
      { label: t('Bảng tin'), to: '/bang-tin', access: [['core.announcement', 'create']] },
    ],
  },
  {
    // Quản lý thông tin chấm công. Việc tự chấm của từng người nằm ở Của tôi.
    label: t('Chấm công'),
    group: t('Quản lý'),
    icon: Fingerprint,
    children: [
      { label: t('Phân ca'), to: '/cham-cong/phan-ca', access: [['att.assign', 'create'], ['home.board']] },
      {
        label: t('Bảng công'),
        tabs: [
          { label: t('Bảng công'), to: '/cham-cong/bang-cong', access: [['att.export']] },
          // Chế độ máy chấm công thì trang này có thêm tab Import file.
          { label: t('Lượt chấm'), to: '/cham-cong/luot-cham', access: [['att.import'], ['home.board']] },
        ],
      },
    ],
  },
  {
    label: t('Tuyển dụng'),
    group: t('Quản lý'),
    icon: BriefcaseBusiness,
    prefix: '/tuyen-dung',
    tabs: [
      // Nhu cầu tuyển dụng nằm ở đầu trang Vị trí (chốt 15/12/2026); ai có rec.request đều có rec.job.
      { label: t('Vị trí@@menu'), to: '/tuyen-dung/vi-tri', access: [['rec.job']] },
      { label: t('Ứng viên@@menu'), to: '/tuyen-dung/ung-vien', access: [['rec.candidate']] },
      { label: t('Phỏng vấn@@menu'), to: '/tuyen-dung/phong-van', access: [['rec.interview']] },
    ],
  },
  {
    // Báo cáo theo kỳ: Nhân sự, Tuyển dụng, Chất lượng AI (HR, Ban giám đốc); Chấm công và OT, Phép và vắng mặt (thêm Manager, phạm vi team).
    label: t('Báo cáo'),
    group: t('Quản lý'),
    icon: BarChart3,
    prefix: '/bao-cao',
    tabs: [
      { label: t('Nhân sự'), to: '/bao-cao/nhan-su', access: [['core.report']] },
      { label: t('Chấm công và làm thêm giờ'), to: '/bao-cao/cham-cong', access: [['att.report']] },
      { label: t('Phép và vắng mặt'), to: '/bao-cao/phep', access: [['lvo.report']] },
      { label: t('Tuyển dụng'), to: '/bao-cao/tuyen-dung', access: [['rec.report']] },
      // AC-06.10: HR, Ban giám đốc (cùng nhóm quyền báo cáo tuyển dụng); Manager không xem.
      { label: t('Chất lượng AI'), to: '/bao-cao/chat-luong-ai', access: [['rec.report']] },
    ],
  },
  // Mọi danh mục và tham số nằm trong một trang có menu trái riêng (chủ dự án chốt 25/12/2026).
  { label: t('Cấu hình'), group: t('Hệ thống'), icon: Settings, to: '/cau-hinh', prefix: '/cau-hinh', access: SETTINGS_ACCESS },
];

// Thanh đáy trên điện thoại: 4 việc thường làm nhất của nhân viên.
export const MOBILE_NAV: NavItem[] = [
  { label: t('Tổng quan'), to: '/', icon: Home },
  { label: t('Chấm công@@nút'), to: '/cham-cong', icon: Fingerprint, access: [['att.punch', 'create']], needsEmployee: true, needsAppPunch: true },
  { label: t('Công@@menu'), to: '/cham-cong/cua-toi', icon: CalendarCheck, access: [['att.punch', 'create']], needsEmployee: true },
  { label: t('Đơn từ'), to: '/don-tu', icon: FileText, access: [['lvo.leave', 'create']], needsEmployee: true },
];
