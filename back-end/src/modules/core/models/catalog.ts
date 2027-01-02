import type { Action, Permission, Scope } from '../../../shared/actor.ts';

// Danh mục chức năng và quyền mặc định khi cài đặt, lấy từ mục 2.2 của từng tài liệu module.
// Quyền ghi dạng 'PHẠM VI:hành động' với v = Xem, c = Tạo, u = Sửa, d = Xóa, a = Duyệt.
// EMP là Employee.
// System Admin không ghi ở đây: có mọi hành động của mọi chức năng, phạm vi toàn công ty (chủ dự án chốt 13/12/2026).
type GrantKey = 'BOARD' | 'HR' | 'MANAGER' | 'EMP';

interface FunctionDef {
  key: string;
  name: string;
  actions: string;
  grants: Partial<Record<GrantKey, string>>;
}

const F = (key: string, name: string, actions: string, grants: FunctionDef['grants'] = {}): FunctionDef => ({ key, name, actions, grants });

// BOARD (Ban giám đốc): xem toàn công ty, chỉ đọc; đơn từ và nhu cầu tuyển dụng có thêm Duyệt (quyết định của chủ dự án).
export const FUNCTIONS: FunctionDef[] = [
  F('core.org', 'Cây tổ chức, thông tin công ty', 'vu', { BOARD: 'ALL:v', HR: 'ALL:vu', MANAGER: 'ALL:v', EMP: 'ALL:v' }),
  F('core.department', 'Phòng ban', 'vcu', { BOARD: 'ALL:v', HR: 'ALL:vcu', MANAGER: 'ALL:v', EMP: 'ALL:v' }),
  F('core.position', 'Chức danh', 'vcu', { BOARD: 'ALL:v', HR: 'ALL:vcu', MANAGER: 'ALL:v', EMP: 'ALL:v' }),
  F('core.employee', 'Hồ sơ nhân viên', 'vcu', { BOARD: 'ALL:v', HR: 'ALL:vcu', MANAGER: 'TEAM:v', EMP: 'SELF:v' }),
  // Đơn xin nghỉ việc: ai cũng tự gửi; Manager xem và duyệt Team, Ban giám đốc duyệt khi nằm trong chuỗi duyệt (quyết định của chủ dự án 19/11/2026).
  F('core.resignation', 'Đơn xin nghỉ việc', 'vca', { BOARD: 'ALL:vca', HR: 'ALL:vc', MANAGER: 'TEAM:vca', EMP: 'SELF:vc' }),
  // Đơn đề xuất: ai cũng tự gửi; Manager xem và duyệt Team, HR và Ban giám đốc xem toàn công ty (chủ dự án chốt 18/12/2026).
  F('core.proposal', 'Đơn đề xuất', 'vca', { BOARD: 'ALL:vca', HR: 'ALL:vc', MANAGER: 'TEAM:vca', EMP: 'SELF:vc' }),
  // Yêu cầu dịch vụ nhân sự: ai cũng tự gửi; HR duyệt và xem toàn công ty (chủ dự án chốt 22/12/2026).
  F('core.hr_service', 'Yêu cầu dịch vụ nhân sự', 'vca', { BOARD: 'ALL:vc', HR: 'ALL:vca', MANAGER: 'SELF:vc', EMP: 'SELF:vc' }),
  F('core.assignment', 'Điều chuyển nhân viên', 'vu', { BOARD: 'ALL:v', HR: 'ALL:vu' }),
  F('core.history', 'Lịch sử nhân viên', 'v', { BOARD: 'ALL:v', HR: 'ALL:v', MANAGER: 'TEAM:v', EMP: 'SELF:v' }),
  // CORE-05: ai có hồ sơ cũng tự đề nghị sửa được; chỉ HR duyệt (quyết định của chủ dự án).
  F('core.profile_request', 'Đề nghị cập nhật hồ sơ', 'vca', { BOARD: 'SELF:vc', HR: 'ALL:vca', MANAGER: 'SELF:vc', EMP: 'SELF:vc' }),
  // HR quản lý, ai cũng chỉ xem hợp đồng của mình; Manager không xem hợp đồng người khác (quyết định của chủ dự án).
  F('core.contract', 'Hợp đồng lao động', 'vcud', { BOARD: 'ALL:v', HR: 'ALL:vcud', MANAGER: 'SELF:v', EMP: 'SELF:v' }),
  F('contract.settings', 'Cấu hình nhắc hạn hợp đồng', 'vu', { HR: 'ALL:vu' }),
  F('core.account', 'Tài khoản', 'vcu', { HR: 'ALL:vcu' }),
  F('core.role', 'Vai trò', 'vcud'),
  F('core.permission', 'Quyền chức năng, phạm vi dữ liệu', 'vu'),
  F('core.settings', 'Tham số hệ thống', 'vu'),
  F('core.audit', 'Nhật ký thao tác', 'v', { HR: 'ALL:v' }),
  F('core.approval', 'Quy trình duyệt đơn', 'vu', { HR: 'ALL:vu' }),
  F('home.board', 'Trang số liệu công ty', 'v', { BOARD: 'ALL:v' }),
  // Báo cáo theo kỳ (quyết định của chủ dự án 18/11/2026): nhân sự có hợp đồng nên chỉ HR và Ban giám đốc; chấm công, phép thì Manager xem team.
  F('core.report', 'Báo cáo nhân sự', 'v', { BOARD: 'ALL:v', HR: 'ALL:v' }),
  F('att.report', 'Báo cáo chấm công và làm thêm giờ', 'v', { BOARD: 'ALL:v', HR: 'ALL:v', MANAGER: 'TEAM:v' }),
  F('lvo.report', 'Báo cáo phép và vắng mặt', 'v', { BOARD: 'ALL:v', HR: 'ALL:v', MANAGER: 'TEAM:v' }),
  // HOME-01: HR đăng tin (quyết định của chủ dự án); mọi người đọc qua trang Tổng quan, không cần quyền này.
  F('core.announcement', 'Bảng tin nội bộ', 'vcud', { HR: 'ALL:vcud' }),
  // Tài liệu công ty: HR quản lý; mọi người đọc văn bản đang áp dụng, không cần quyền này (chủ dự án chốt 18/11/2026).
  F('core.document', 'Tài liệu công ty', 'vcud', { HR: 'ALL:vcud' }),
  F('document.settings', 'Loại văn bản', 'vu', { HR: 'ALL:vu' }),
  // SHR-04: HR đặt ngưỡng cảnh báo quá tải.
  F('alerts.settings', 'Ngưỡng cảnh báo quá tải', 'vu', { HR: 'ALL:vu' }),

  F('att.calendar', 'Lịch làm việc', 'vu', { BOARD: 'ALL:v', HR: 'ALL:vu', MANAGER: 'ALL:v', EMP: 'ALL:v' }),
  F('att.setup', 'Cách xếp lịch, ca mẫu, mẫu lịch làm việc', 'vcu', { BOARD: 'ALL:v', HR: 'ALL:vcu', MANAGER: 'ALL:v' }),
  F('att.assign', 'Phân ca, công bố lịch', 'vcu', { HR: 'ALL:vcu', MANAGER: 'TEAM:vcu' }),
  F('att.schedule', 'Xem lịch làm việc', 'v', { BOARD: 'ALL:v', HR: 'ALL:v', MANAGER: 'TEAM:v', EMP: 'SELF:v' }),
  F('att.shift_change', 'Yêu cầu đổi ca', 'vca', { BOARD: 'ALL:va', HR: 'ALL:v', MANAGER: 'TEAM:vca', EMP: 'SELF:vc' }),
  F('att.settings', 'Cấu hình nguồn chấm công, làm thêm giờ', 'vu', { HR: 'ALL:vu' }),
  F('att.punch', 'Chấm công, lượt chấm', 'vc', { BOARD: 'ALL:v', HR: 'ALL:vc', MANAGER: 'TEAM:vc', EMP: 'SELF:vc' }),
  F('att.import', 'Nhập tệp chấm công', 'vc', { HR: 'ALL:vc' }),
  // Khóa API cho máy chấm công / phần mềm bên thứ 3; chỉ Admin quản lý (quyết định của chủ dự án).
  F('att.device', 'Thiết bị chấm công, khóa API', 'vcu'),
  F('att.result', 'Kết quả chấm công', 'v', { BOARD: 'ALL:v', HR: 'ALL:v', MANAGER: 'TEAM:v', EMP: 'SELF:v' }),
  F('att.adjustment', 'Điều chỉnh chấm công', 'vcua', { BOARD: 'ALL:va', HR: 'ALL:vu', MANAGER: 'TEAM:vca', EMP: 'SELF:vc' }),
  // Đơn đi muộn, về sớm (chủ dự án chốt 13/12/2026): cùng phạm vi như điều chỉnh chấm công.
  F('att.late_early', 'Đơn đi muộn, về sớm', 'vca', { BOARD: 'ALL:va', HR: 'ALL:v', MANAGER: 'TEAM:vca', EMP: 'SELF:vc' }),
  F('att.ot', 'Đơn làm thêm giờ', 'vca', { BOARD: 'ALL:va', HR: 'ALL:v', MANAGER: 'TEAM:vca', EMP: 'SELF:vc' }),
  F('att.timesheet', 'Bảng công', 'vu', { BOARD: 'ALL:v', HR: 'ALL:vu', MANAGER: 'TEAM:v', EMP: 'SELF:v' }),
  F('att.export', 'Xuất Excel bảng công', 'v', { BOARD: 'ALL:v', HR: 'ALL:v', MANAGER: 'TEAM:v' }),
  F('att.closing', 'Chốt kỳ công', 'vu', { HR: 'ALL:vu' }),

  F('lvo.leave_type', 'Loại nghỉ', 'vcu', { BOARD: 'ALL:v', HR: 'ALL:vcu', MANAGER: 'ALL:v', EMP: 'ALL:v' }),
  F('lvo.settings', 'Chính sách phép, cấu hình công tác', 'vu', { HR: 'ALL:vu', MANAGER: 'ALL:v', EMP: 'ALL:v' }),
  F('lvo.balance', 'Số dư phép', 'vu', { BOARD: 'ALL:v', HR: 'ALL:vu', MANAGER: 'TEAM:v', EMP: 'SELF:v' }),
  F('lvo.leave', 'Đơn nghỉ', 'vcua', { BOARD: 'ALL:va', HR: 'ALL:vcu', MANAGER: 'TEAM:vca', EMP: 'SELF:vc' }),
  F('lvo.location', 'Địa điểm làm việc', 'vcu', { BOARD: 'ALL:v', HR: 'ALL:vcu', MANAGER: 'ALL:vcu', EMP: 'ALL:v' }),
  F('lvo.onsite', 'Đơn công tác', 'vca', { BOARD: 'ALL:va', HR: 'ALL:vc', MANAGER: 'TEAM:vca', EMP: 'SELF:vc' }),
  // LVO-05: HR đặt ngưỡng; người duyệt thấy cảnh báo qua đơn nên không cần quyền này.
  F('lvo.staffing', 'Ngưỡng nhân sự tối thiểu', 'vcu', { BOARD: 'ALL:v', HR: 'ALL:vcu' }),
  F('lvo.gps', 'Chấm công GPS, dữ liệu GPS', 'vc', { BOARD: 'ALL:v', HR: 'ALL:vc', MANAGER: 'TEAM:vc', EMP: 'SELF:vc' }),

  F('rec.settings', 'Cấu hình tuyển dụng', 'vu', { HR: 'ALL:vu' }),
  F('rec.request', 'Yêu cầu tuyển dụng', 'vcua', { BOARD: 'ALL:va', HR: 'ALL:vcua', MANAGER: 'DEPT:vcu' }),
  F('rec.job', 'Vị trí tuyển dụng, JD', 'vcu', { BOARD: 'ALL:v', HR: 'ALL:vcu', MANAGER: 'DEPT:v', EMP: 'SELF:v' }),
  F('rec.criteria', 'Bộ tiêu chí đánh giá', 'vu', { BOARD: 'ALL:v', HR: 'ALL:vu', MANAGER: 'DEPT:v', EMP: 'SELF:v' }),
  F('rec.candidate', 'Ứng viên, CV', 'vcu', { BOARD: 'ALL:v', HR: 'ALL:vcu', MANAGER: 'DEPT:v', EMP: 'SELF:v' }),
  F('rec.interview', 'Lịch phỏng vấn', 'vcu', { BOARD: 'ALL:v', HR: 'ALL:vcu', MANAGER: 'DEPT:v', EMP: 'SELF:v' }),
  F('rec.evaluation', 'Phiếu đánh giá phỏng vấn', 'vc', { BOARD: 'ALL:v', HR: 'ALL:vc', MANAGER: 'DEPT:vc', EMP: 'SELF:c' }),
  F('rec.pipeline', 'Quy trình tuyển dụng, kết luận hồ sơ', 'vu', { BOARD: 'ALL:v', HR: 'ALL:vu', MANAGER: 'DEPT:v' }),
  // REC-07: báo cáo hiệu quả tuyển dụng cho HR và Ban giám đốc.
  F('rec.report', 'Báo cáo tuyển dụng', 'v', { BOARD: 'ALL:v', HR: 'ALL:v' }),

  // Manager chỉ thấy lượt đã xác nhận; Ban giám đốc xem như HR nhưng chỉ đọc (quyết định của chủ dự án).
  F('aie.result', 'Kết quả đánh giá AI', 'vu', { BOARD: 'ALL:v', HR: 'ALL:vu', MANAGER: 'DEPT:v' }),
  F('aie.settings', 'Cấu hình đánh giá AI', 'vu', { HR: 'ALL:vu' }),
  F('aie.model', 'Mô hình AI, nhật ký xử lý', 'vu'),
  F('aieops.settings', 'Giới hạn xử lý AI', 'vu'),

  // AGT: mọi vai trò dùng trợ lý; dữ liệu trả lời vẫn theo quyền của từng chức năng. Chỉ Admin xem nhật ký, đặt thời hạn lưu.
  F('agt.chat', 'Trợ lý AI', 'v', { BOARD: 'SELF:v', HR: 'SELF:v', MANAGER: 'SELF:v', EMP: 'SELF:v' }),
  F('agt.log', 'Nhật ký trợ lý AI', 'v'),
  F('agt.settings', 'Thời hạn lưu hội thoại trợ lý', 'vu'),
];

// Người phỏng vấn không phải vai trò (chủ dự án chốt 02/01/2027): với các chức năng này, phạm vi Cá nhân là phần được phân phỏng vấn,
// nên quyền chỉ có hiệu lực khi người đó đã được phân vào một vòng.
export const INTERVIEWER_FUNCTIONS = ['rec.job', 'rec.criteria', 'rec.candidate', 'rec.interview', 'rec.evaluation'];

export const ROLES = [
  { code: 'ADMIN', name: 'System Admin', description: 'Toàn quyền hệ thống: mọi chức năng, toàn công ty.' },
  { code: 'BOARD', name: 'Ban giám đốc', description: 'Xem số liệu toàn công ty, duyệt đơn và yêu cầu tuyển dụng, không sửa dữ liệu.' },
  { code: 'HR', name: 'HR', description: 'Quản lý hồ sơ, tổ chức, chấm công, nghỉ phép và tuyển dụng.' },
  { code: 'MANAGER', name: 'Manager', description: 'Quản lý nhân viên dưới quyền, phê duyệt yêu cầu.' },
  { code: 'EMPLOYEE', name: 'Employee', description: 'Xem thông tin cá nhân, chấm công, tạo yêu cầu.' },
];

const LETTERS: Record<string, Action> = { v: 'view', c: 'create', u: 'update', d: 'delete', a: 'approve' };

export function defaultGrant(fn: FunctionDef, roleCode: string): Permission | null {
  if (roleCode === 'ADMIN') return fullGrant(fn);
  const raw = fn.grants[roleCode === 'EMPLOYEE' ? 'EMP' : (roleCode as GrantKey)];
  if (!raw) return null;
  const [scope, letters] = raw.split(':');
  return grantOf(scope as Scope, letters);
}

export const fullGrant = (fn: FunctionDef) => grantOf('ALL', fn.actions);

function grantOf(scope: Scope, letters: string) {
  const grant: Permission & { scope: Scope } = { view: false, create: false, update: false, delete: false, approve: false, scope };
  for (const letter of letters) grant[LETTERS[letter]] = true;
  return grant;
}
