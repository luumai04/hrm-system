export type Tone = 'good' | 'warn' | 'bad' | 'off' | 'none' | 'info';

// Một nơi duy nhất ánh xạ mã trạng thái sang nhãn tiếng Việt và màu.
const pair = (label: string, tone: Tone) => ({ label, tone });

export const STATUS = {
  ACTIVE: pair('Đang làm việc', 'good'),
  ON_LEAVE: pair('Tạm nghỉ', 'warn'),
  RESIGNED: pair('Đã nghỉ việc', 'none'),
  INACTIVE: pair('Ngừng hoạt động', 'none'),
  LOCKED: pair('Khóa', 'bad'),
  TEMP_LOCKED: pair('Khóa tạm', 'warn'),

  PENDING: pair('Chờ duyệt', 'warn'),
  APPROVED: pair('Đã duyệt', 'good'),
  REJECTED: pair('Từ chối', 'bad'),
  CANCELLED: pair('Đã hủy', 'none'),
  EXPIRED: pair('Hết hạn', 'none'),
  COMPLETED: pair('Hoàn thành', 'good'),

  FULL: pair('Đủ công', 'good'),
  LATE: pair('Đi muộn', 'warn'),
  EARLY: pair('Về sớm', 'warn'),
  LATE_EARLY: pair('Đi muộn và về sớm', 'warn'),
  MISSING_IN: pair('Thiếu check-in', 'bad'),
  MISSING_OUT: pair('Thiếu check-out', 'bad'),
  ABSENT: pair('Vắng mặt', 'bad'),
  LEAVE: pair('Nghỉ phép', 'off'),
  UNPAID: pair('Nghỉ không lương', 'off'),
  HOLIDAY: pair('Lễ', 'off'),

  OPEN: pair('Mở', 'good'),
  CLOSED: pair('Đã chốt', 'none'),
  DRAFT: pair('Nháp', 'none'),
  PUBLISHED: pair('Đã xuất bản', 'good'),
  PAUSED: pair('Tạm dừng', 'warn'),

  SCHEDULED: pair('Đã lên lịch', 'info'),
  DONE: pair('Hoàn thành', 'good'),
  NO_SHOW: pair('Ứng viên vắng', 'bad'),
  SUBMITTED: pair('Đã nộp', 'good'),

  CONFIRMING: pair('Chờ xác nhận', 'warn'),
  NEW: pair('Mới', 'info'),
  SCREENING: pair('Sàng lọc', 'info'),
  INTERVIEW: pair('Phỏng vấn', 'warn'),
  OFFER: pair('Đề nghị', 'warn'),
  HIRED: pair('Đã tuyển', 'good'),
  WITHDRAWN: pair('Ứng viên rút', 'none'),
  ANONYMIZED: pair('Đã ẩn danh', 'none'),
} satisfies Record<string, { label: string; tone: Tone }>;

export type StatusCode = keyof typeof STATUS;

export const statusLabel = (code: string) => STATUS[code as StatusCode]?.label ?? code;

// Giai đoạn hồ sơ ứng tuyển theo thứ tự pipeline (BR-REC-11). REJECTED của hồ sơ đọc là "Loại", không phải "Từ chối" của đơn.
export const BOARD_STAGES = ['CONFIRMING', 'NEW', 'SCREENING', 'INTERVIEW', 'OFFER', 'HIRED'];
export const ENDED_STAGES = ['REJECTED', 'WITHDRAWN'];
export const stageLabel = (code: string) => (code === 'REJECTED' ? 'Loại' : statusLabel(code));

export const toOptions = (map: Record<string, string>) => Object.entries(map).map(([value, label]) => ({ value, label }));

export const DAY_TYPES: Record<string, string> = {
  WORK: 'Làm việc',
  WEEKLY_OFF: 'Nghỉ tuần',
  HOLIDAY: 'Lễ',
  SPECIAL_OFF: 'Nghỉ đặc biệt',
  MAKEUP: 'Làm bù',
};

export const EMPLOYEE_TYPES: Record<string, string> = { PROBATION: 'Thử việc', OFFICIAL: 'Chính thức' };
export const WORK_TYPES: Record<string, string> = { FULL_TIME: 'Toàn thời gian', PART_TIME: 'Bán thời gian' };
export const WORK_PLACES: Record<string, string> = { OFFICE: 'Tại văn phòng', REMOTE: 'Từ xa', HYBRID: 'Hybrid' };
export const MARITAL_STATUSES: Record<string, string> = { SINGLE: 'Độc thân', MARRIED: 'Đã kết hôn', OTHER: 'Khác' };
export const EDUCATION_LEVELS: Record<string, string> = { HIGH_SCHOOL: 'THPT', VOCATIONAL: 'Trung cấp', COLLEGE: 'Cao đẳng', BACHELOR: 'Đại học', MASTER: 'Thạc sĩ', DOCTOR: 'Tiến sĩ', OTHER: 'Khác' };
export const GENDERS: Record<string, string> = { Nam: 'Nam', Nữ: 'Nữ', Khác: 'Khác' };
export const WORK_MODES: Record<string, string> = { FIXED: 'Cố định', SHIFT: 'Theo ca', MIXED: 'Kết hợp' };
export const PUNCH_SOURCES: Record<string, string> = { WEB: 'Web', GPS: 'GPS', FILE: 'File import', DEVICE: 'Máy chấm công (API)', ADJUST: 'Điều chỉnh' };
export const ONSITE_KINDS: Record<string, string> = { CUSTOMER: 'Onsite khách hàng', CONFERENCE: 'Hội nghị', TRAINING: 'Tập huấn' };
export const SCOPES: Record<string, string> = { SELF: 'Cá nhân', TEAM: 'Team', DEPT: 'Phòng ban', ALL: 'Toàn hệ thống' };
export const REQUEST_REASONS: Record<string, string> = { REPLACE: 'Thay thế', EXPAND: 'Mở rộng', NEW: 'Vị trí mới' };
export const CRITERION_KINDS: Record<string, string> = { REQUIRED: 'Bắt buộc', PREFERRED: 'Ưu tiên' };
export const RECOMMENDATIONS: Record<string, string> = { PASS: 'Đạt', FAIL: 'Không đạt', CONSIDER: 'Cân nhắc' };
// Kết quả vòng phỏng vấn và tag kết quả của hồ sơ (tách khỏi giai đoạn, chốt 13/12/2026).
export const OUTCOMES: Record<string, { label: string; tone: Tone }> = { PASS: { label: 'Đạt', tone: 'good' }, FAIL: { label: 'Không đạt', tone: 'bad' }, CONSIDER: { label: 'Cân nhắc', tone: 'warn' } };
export const INTERVIEW_MODES: Record<string, string> = { ONSITE: 'Trực tiếp', ONLINE: 'Online' };
// Trạng thái phụ của nhu cầu tuyển dụng đang Chờ duyệt.
export const JOB_STATUSES: Record<string, string> = { DRAFT: 'Nháp', OPEN: 'Đang tuyển', PAUSED: 'Tạm dừng', CLOSED: 'Đã đóng' };
export const jobStatusLabel = (status: string) => JOB_STATUSES[status] ?? status;
export const REQUEST_SUB_STATUSES: Record<string, string> ={ DRAFTING: 'Chờ HR soạn JD', CONFIRMING: 'Chờ người tạo xác nhận' };
export const REQUEST_STATUSES: Record<string, string> = { PENDING: 'Chờ duyệt', APPROVED: 'Đã duyệt', REJECTED: 'Từ chối', CANCELLED: 'Đã hủy', COMPLETED: 'Hoàn thành' };
export const CONTRACT_TYPES: Record<string, string> = { PROBATION: 'Thử việc', FIXED_TERM: 'Xác định thời hạn', INDEFINITE: 'Không xác định thời hạn' };

export const CONTRACT_STATUSES: Record<string, { label: string; tone: Tone }> = {
  EXPIRED: pair('Đã hết hạn', 'bad'),
  EXPIRING: pair('Sắp hết hạn', 'warn'),
  UPCOMING: pair('Chưa hiệu lực', 'info'),
  ACTIVE: pair('Đang hiệu lực', 'good'),
  ENDED: pair('Đã kết thúc', 'none'),
  TERMINATED: pair('Đã chấm dứt', 'none'),
};

export const AI_STATUSES: Record<string, { label: string; tone: Tone }> = {
  QUEUED: pair('Chờ xử lý', 'none'),
  PROCESSING: pair('Đang xử lý', 'info'),
  WAITING_CRITERIA: pair('Chờ tiêu chí', 'warn'),
  WAITING_CONFIRM: pair('Chờ xác nhận hồ sơ', 'warn'),
  REVIEW: pair('Chờ HR xem', 'warn'),
  CONFIRMED: pair('Đã xác nhận', 'good'),
  FAILED: pair('Lỗi', 'bad'),
  SUPERSEDED: pair('Đã thay thế', 'none'),
};

export const MATCH_LEVELS: Record<string, { label: string; tone: Tone }> = {
  EXCEEDS: pair('Vượt yêu cầu', 'good'),
  MEETS: pair('Đáp ứng', 'good'),
  PARTIAL: pair('Đáp ứng một phần', 'warn'),
  NOT_MET: pair('Không đáp ứng', 'bad'),
  UNKNOWN: pair('Không đủ thông tin', 'none'),
};

export const MODEL_KINDS: Record<string, string> = { LLM: 'LLM', EMBEDDING: 'Embedding' };
export const MODEL_STATUSES: Record<string, { label: string; tone: Tone }> = {
  UNTESTED: pair('Chưa kiểm tra', 'none'),
  READY: pair('Sẵn sàng', 'good'),
  ERROR: pair('Lỗi', 'bad'),
};

export const LEDGER_KINDS: Record<string, string> = { GRANT: 'Cấp tháng', CARRY: 'Chuyển năm', EXPIRE: 'Hết hạn', APPROVE: 'Duyệt đơn', CANCEL: 'Hủy đơn', ADJUST: 'HR điều chỉnh' };

// AGT: trạng thái lượt gọi công cụ của trợ lý (bảng 54).
export const AGT_CALL_STATUSES: Record<string, { label: string; tone: Tone }> = {
  PROPOSED: pair('Chờ xác nhận', 'warn'),
  CONFIRMED: pair('Đã xác nhận', 'info'),
  CANCELLED: pair('Đã hủy', 'none'),
  DONE: pair('Đã thực hiện', 'good'),
  FAILED: pair('Lỗi', 'bad'),
  DENIED: pair('Không có quyền', 'bad'),
  EXPIRED: pair('Hết hạn', 'off'),
};
export const AGT_DOCUMENT_STATUSES: Record<string, { label: string; tone: Tone }> = {
  READY: pair('Trợ lý đã đọc', 'info'),
  FAILED: pair('Trợ lý không đọc được', 'bad'),
  PROCESSING: pair('Trợ lý đang đọc', 'none'),
  PENDING: pair('Trợ lý chưa đọc', 'none'),
};

// Danh mục quy trình duyệt và loại đơn (chốt 13/12/2026).
export const APPROVER_KINDS: Record<string, string> = { MANAGER: 'Quản lý trực tiếp', UPPER_MANAGER: 'Quản lý cấp trên', HEAD: 'Trưởng phòng', ROLE: 'Vai trò', EMPLOYEE: 'Người cụ thể' };
// Cách duyệt của một cấp có nhiều người duyệt (chủ dự án chốt 24/12/2026).
export const LEVEL_MODES: Record<string, string> = { SEQUENCE: 'Tất cả (lần lượt)', ANY: 'Hoặc (một người là đủ)', ALL: 'Song song (tất cả cùng duyệt)' };
export const REQUEST_BASES: Record<string, string> = { leave: 'Nghỉ', onsite: 'Onsite', adjustment: 'Điều chỉnh chấm công', 'shift-change': 'Đổi ca', ot: 'Làm thêm giờ', 'late-early': 'Đi muộn, về sớm', resignation: 'Xin nghỉ việc', profile: 'Cập nhật hồ sơ', proposal: 'Đề xuất', 'hr-service': 'Dịch vụ nhân sự' };
