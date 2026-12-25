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

export type NavAction = 'view' | 'create' | 'update' | 'approve';

// Một mục menu. Mục có children là mục cha mở ra (drill-down); mục có tabs là nhiều trang gộp làm một,
// mở vào tab đầu tiên đủ quyền và hiện thanh tab phía trên trang.
export interface NavItem {
  label: string;
  icon?: LucideIcon;
  // Nhãn nhóm trên thanh menu; các mục cùng nhóm phải đứng liền nhau.
  group?: 'Cá nhân' | 'Quản lý' | 'Hệ thống';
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
  { label: 'Tổng quan', icon: Home, to: '/' },
  // AGT: mọi vai trò; trợ lý chỉ trả dữ liệu trong quyền của người hỏi.
  { label: 'Trợ lý AI', icon: BotMessageSquare, to: '/tro-ly', access: [['agt.chat']] },
  {
    label: 'Của tôi',
    group: 'Cá nhân',
    icon: UserRound,
    children: [
      { label: 'Chấm công', to: '/cham-cong', access: [['att.punch', 'create']], needsEmployee: true, needsAppPunch: true },
      { label: 'Công của tôi', to: '/cham-cong/cua-toi', access: [['att.punch', 'create']], needsEmployee: true },
      { label: 'Quỹ phép của tôi', to: '/phep-cua-toi', access: [['lvo.balance']], needsEmployee: true },
      { label: 'Hồ sơ của tôi', to: '/ho-so', needsEmployee: true },
    ],
  },
  {
    // Module Đơn từ: nghỉ phép, điều chỉnh chấm công, đổi ca là các loại đơn trong mục Đơn từ.
    label: 'Đơn từ',
    group: 'Cá nhân',
    icon: FileText,
    children: [
      // Duyệt đơn cũng ở đây (tab Cần tôi duyệt), số đơn chờ duyệt hiện cạnh tên mục.
      { label: 'Đơn từ', to: '/don-tu', badge: 'inbox', access: [['lvo.leave'], ['att.adjustment'], ['att.shift_change'], ['att.ot'], ['lvo.onsite']] },
      { label: 'OT', to: '/don-tu/ot', access: [['att.ot']] },
      { label: 'Onsite', to: '/onsite', access: [['lvo.onsite']] },
      // LVO-06: xem ai vắng trước khi tạo đơn; HR, Ban giám đốc xem cả công ty.
      { label: 'Lịch vắng mặt', to: '/don-tu/lich-vang', access: [['lvo.leave']] },
      { label: 'Quỹ phép', to: '/don-tu/quy-phep', access: [['lvo.balance', 'update'], ['home.board']] },
    ],
  },
  // Nội quy, quy chế của công ty: mọi người xem, HR đăng.
  { label: 'Tài liệu', group: 'Cá nhân', icon: BookOpen, to: '/tai-lieu' },
  {
    label: 'Nhân sự',
    group: 'Quản lý',
    icon: Users,
    children: [
      // Gồm danh sách, thẻ và sơ đồ tổ chức. HR thấy cả công ty, Manager thấy team.
      { label: 'Nhân viên', to: '/nhan-vien', prefix: '/nhan-vien', access: [['core.assignment'], ['att.ot', 'approve']] },
      { label: 'Hợp đồng', to: '/hop-dong', access: [['core.contract', 'create'], ['home.board']] },
      // HOME-01: HR quản lý tin; mọi người đọc ở Tổng quan và trang Bảng tin.
      { label: 'Bảng tin', to: '/bang-tin', access: [['core.announcement', 'create']] },
    ],
  },
  {
    // Quản lý thông tin chấm công. Việc tự chấm của từng người nằm ở Của tôi.
    label: 'Chấm công',
    group: 'Quản lý',
    icon: Fingerprint,
    children: [
      { label: 'Phân ca', to: '/cham-cong/phan-ca', access: [['att.assign', 'create'], ['home.board']] },
      {
        label: 'Bảng công',
        tabs: [
          { label: 'Bảng công', to: '/cham-cong/bang-cong', access: [['att.export']] },
          // Chế độ máy chấm công thì trang này có thêm tab Import file.
          { label: 'Lượt chấm', to: '/cham-cong/luot-cham', access: [['att.import'], ['home.board']] },
        ],
      },
    ],
  },
  {
    label: 'Tuyển dụng',
    group: 'Quản lý',
    icon: BriefcaseBusiness,
    prefix: '/tuyen-dung',
    tabs: [
      // Nhu cầu tuyển dụng nằm ở đầu trang Vị trí (chốt 15/12/2026); ai có rec.request đều có rec.job.
      { label: 'Vị trí', to: '/tuyen-dung/vi-tri', access: [['rec.job']] },
      { label: 'Ứng viên', to: '/tuyen-dung/ung-vien', access: [['rec.candidate']] },
      { label: 'Phỏng vấn', to: '/tuyen-dung/phong-van', access: [['rec.interview']] },
    ],
  },
  {
    // Báo cáo theo kỳ: Nhân sự, Tuyển dụng, Chất lượng AI (HR, Ban giám đốc); Chấm công và OT, Phép và vắng mặt (thêm Manager, phạm vi team).
    label: 'Báo cáo',
    group: 'Quản lý',
    icon: BarChart3,
    prefix: '/bao-cao',
    tabs: [
      { label: 'Nhân sự', to: '/bao-cao/nhan-su', access: [['core.report']] },
      { label: 'Chấm công và OT', to: '/bao-cao/cham-cong', access: [['att.report']] },
      { label: 'Phép và vắng mặt', to: '/bao-cao/phep', access: [['lvo.report']] },
      { label: 'Tuyển dụng', to: '/bao-cao/tuyen-dung', access: [['rec.report']] },
      // AC-06.10: HR, Ban giám đốc (cùng nhóm quyền báo cáo tuyển dụng); Manager không xem.
      { label: 'Chất lượng AI', to: '/bao-cao/chat-luong-ai', access: [['rec.report']] },
    ],
  },
  {
    label: 'Cấu hình',
    group: 'Hệ thống',
    icon: Settings,
    children: [
      { label: 'Tổ chức', to: '/to-chuc', access: [['core.org', 'update']] },
      {
        label: 'Thiết lập chấm công',
        tabs: [
          { label: 'Ca và lịch mẫu', to: '/cham-cong/ca', access: [['att.setup', 'create']] },
          { label: 'Lịch làm việc', to: '/cham-cong/lich', access: [['att.calendar', 'update']] },
          { label: 'Địa điểm làm việc', to: '/onsite/dia-diem', access: [['lvo.location', 'create']] },
        ],
      },
      {
        label: 'Thiết lập đơn từ',
        tabs: [
          { label: 'Loại đơn', to: '/don-tu/loai-don', access: [['core.approval', 'update']] },
          { label: 'Quy trình duyệt', to: '/don-tu/quy-trinh-duyet', access: [['core.approval']] },
          { label: 'Ngưỡng nhân sự', to: '/don-tu/nguong-nhan-su', access: [['lvo.staffing', 'create']] },
        ],
      },
      {
        label: 'Tài khoản, phân quyền',
        tabs: [
          { label: 'Tài khoản', to: '/he-thong/tai-khoan', access: [['core.account']] },
          { label: 'Vai trò, phân quyền', to: '/he-thong/vai-tro', access: [['core.role']] },
        ],
      },
      { label: 'Thiết bị chấm công', to: '/he-thong/thiet-bi', access: [['att.device']] },
      { label: 'Mô hình AI', to: '/he-thong/mo-hinh-ai', access: [['aie.model']] },
      { label: 'Cấu hình chung', to: '/he-thong/cau-hinh', access: [['att.settings'], ['core.settings'], ['agt.settings']] },
      {
        label: 'Nhật ký',
        tabs: [
          { label: 'Nhật ký thao tác', to: '/he-thong/nhat-ky', access: [['core.audit']] },
          // AGT-02: Admin xem nhật ký trợ lý, không kèm nội dung hội thoại.
          { label: 'Nhật ký trợ lý AI', to: '/he-thong/nhat-ky-tro-ly', access: [['agt.log']] },
        ],
      },
    ],
  },
];

// Thanh đáy trên điện thoại: 4 việc thường làm nhất của nhân viên.
export const MOBILE_NAV: NavItem[] = [
  { label: 'Tổng quan', to: '/', icon: Home },
  { label: 'Chấm công', to: '/cham-cong', icon: Fingerprint, access: [['att.punch', 'create']], needsEmployee: true, needsAppPunch: true },
  { label: 'Công', to: '/cham-cong/cua-toi', icon: CalendarCheck, access: [['att.punch', 'create']], needsEmployee: true },
  { label: 'Đơn từ', to: '/don-tu', icon: FileText, access: [['lvo.leave', 'create']], needsEmployee: true },
];
