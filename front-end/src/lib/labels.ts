import { t } from '@i18n';

export type Tone = 'good' | 'warn' | 'bad' | 'off' | 'none' | 'info';

// Một nơi duy nhất ánh xạ mã trạng thái sang nhãn tiếng Việt và màu.
const pair = (label: string, tone: Tone) => ({ label, tone });

export const STATUS = {
  ACTIVE: pair(t('Đang làm việc'), 'good'),
  ON_LEAVE: pair(t('Tạm nghỉ'), 'warn'),
  RESIGNED: pair(t('Đã nghỉ việc'), 'none'),
  INACTIVE: pair(t('Ngừng hoạt động'), 'none'),
  LOCKED: pair(t('Khóa@@trạng thái'), 'bad'),
  TEMP_LOCKED: pair(t('Khóa tạm'), 'warn'),

  PENDING: pair(t('Chờ duyệt'), 'warn'),
  APPROVED: pair(t('Đã duyệt'), 'good'),
  REJECTED: pair(t('Từ chối@@trạng thái'), 'bad'),
  CANCELLED: pair(t('Đã hủy'), 'none'),
  EXPIRED: pair(t('Hết hạn'), 'none'),
  COMPLETED: pair(t('Hoàn thành'), 'good'),

  FULL: pair(t('Đủ công'), 'good'),
  LATE: pair(t('Đi muộn'), 'warn'),
  EARLY: pair(t('Về sớm'), 'warn'),
  LATE_EARLY: pair(t('Đi muộn và về sớm'), 'warn'),
  MISSING_IN: pair(t('Thiếu giờ vào'), 'bad'),
  MISSING_OUT: pair(t('Thiếu giờ ra'), 'bad'),
  ABSENT: pair(t('Vắng không phép'), 'bad'),
  LEAVE: pair(t('Nghỉ phép'), 'off'),
  UNPAID: pair(t('Nghỉ không lương'), 'off'),
  HOLIDAY: pair(t('Nghỉ lễ'), 'off'),

  OPEN: pair(t('Mở@@trạng thái'), 'good'),
  CLOSED: pair(t('Đã chốt'), 'none'),
  DRAFT: pair(t('Nháp'), 'none'),
  PUBLISHED: pair(t('Đã công bố'), 'good'),
  PAUSED: pair(t('Tạm dừng@@trạng thái'), 'warn'),

  SCHEDULED: pair(t('Đã lên lịch'), 'info'),
  DONE: pair(t('Hoàn thành'), 'good'),
  NO_SHOW: pair(t('Ứng viên vắng'), 'bad'),
  SUBMITTED: pair(t('Đã nộp'), 'good'),

  CONFIRMING: pair(t('Chờ xác nhận'), 'warn'),
  NEW: pair(t('Mới'), 'info'),
  SCREENING: pair(t('Sàng lọc'), 'info'),
  INTERVIEW: pair(t('Phỏng vấn'), 'warn'),
  OFFER: pair(t('Mời nhận việc'), 'warn'),
  HIRED: pair(t('Đã tuyển'), 'good'),
  WITHDRAWN: pair(t('Ứng viên rút hồ sơ'), 'none'),
  ANONYMIZED: pair(t('Đã ẩn danh'), 'none'),
} satisfies Record<string, { label: string; tone: Tone }>;

export type StatusCode = keyof typeof STATUS;

export const statusLabel = (code: string) => STATUS[code as StatusCode]?.label ?? code;

// Giai đoạn hồ sơ ứng tuyển theo thứ tự pipeline (BR-REC-11). REJECTED của hồ sơ đọc là "Không trúng tuyển", không phải "Từ chối" của đơn.
export const BOARD_STAGES = ['CONFIRMING', 'NEW', 'SCREENING', 'INTERVIEW', 'OFFER', 'HIRED'];
export const ENDED_STAGES = ['REJECTED', 'WITHDRAWN'];
export const stageLabel = (code: string) => (code === 'REJECTED' ? t('Không trúng tuyển') : statusLabel(code));

export const toOptions = (map: Record<string, string>) => Object.entries(map).map(([value, label]) => ({ value, label }));

export const DAY_TYPES: Record<string, string> = {
  WORK: t('Làm việc'),
  WEEKLY_OFF: t('Nghỉ hằng tuần'),
  HOLIDAY: t('Lễ'),
  SPECIAL_OFF: t('Nghỉ đặc biệt'),
  MAKEUP: t('Làm bù'),
};

export const EMPLOYEE_TYPES: Record<string, string> = { PROBATION: t('Thử việc'), OFFICIAL: t('Chính thức') };
export const WORK_TYPES: Record<string, string> = { FULL_TIME: t('Toàn thời gian'), PART_TIME: t('Bán thời gian') };
export const WORK_PLACES: Record<string, string> = { OFFICE: t('Tại văn phòng'), REMOTE: t('Từ xa'), HYBRID: 'Hybrid' };
export const MARITAL_STATUSES: Record<string, string> = { SINGLE: t('Độc thân'), MARRIED: t('Đã kết hôn'), OTHER: t('Khác') };
export const EDUCATION_LEVELS: Record<string, string> = { HIGH_SCHOOL: t('THPT'), VOCATIONAL: t('Trung cấp'), COLLEGE: t('Cao đẳng'), BACHELOR: t('Đại học'), MASTER: t('Thạc sĩ'), DOCTOR: t('Tiến sĩ'), OTHER: t('Khác') };
export const GENDERS: Record<string, string> = { Nam: t('Nam'), Nữ: t('Nữ'), Khác: t('Khác') };
export const WORK_MODES: Record<string, string> = { FIXED: t('Cố định'), SHIFT: t('Theo ca'), MIXED: t('Kết hợp') };
export const PUNCH_SOURCES: Record<string, string> = { WEB: 'Web', GPS: 'GPS', FILE: t('Nhập từ tệp'), DEVICE: t('Máy chấm công (API)'), ADJUST: t('Điều chỉnh') };
export const ONSITE_KINDS: Record<string, string> = { CUSTOMER: t('Làm việc tại khách hàng'), CONFERENCE: t('Hội nghị'), TRAINING: t('Tập huấn') };
export const SCOPES: Record<string, string> = { SELF: t('Cá nhân'), TEAM: t('Nhân viên dưới quyền'), DEPT: t('Phòng ban'), ALL: t('Toàn hệ thống') };
export const REQUEST_REASONS: Record<string, string> = { REPLACE: t('Thay thế'), EXPAND: t('Mở rộng@@lý do tuyển'), NEW: t('Vị trí mới') };
export const CRITERION_KINDS: Record<string, string> = { REQUIRED: t('Bắt buộc'), PREFERRED: t('Ưu tiên') };
export const RECOMMENDATIONS: Record<string, string> = { PASS: t('Đạt'), FAIL: t('Không đạt'), CONSIDER: t('Cân nhắc') };
// Kết quả vòng phỏng vấn và tag kết quả của hồ sơ (tách khỏi giai đoạn, chốt 13/12/2026).
export const OUTCOMES: Record<string, { label: string; tone: Tone }> = { PASS: { label: t('Đạt'), tone: 'good' }, FAIL: { label: t('Không đạt'), tone: 'bad' }, CONSIDER: { label: t('Cân nhắc'), tone: 'warn' } };
export const OFFER_STATUSES: Record<string, { label: string; tone: Tone }> = {
  PENDING: { label: t('Chờ duyệt'), tone: 'warn' },
  APPROVED: { label: t('Đã duyệt, chờ gửi'), tone: 'info' },
  REJECTED: { label: t('Bị trả lại'), tone: 'bad' },
  SENT: { label: t('Chờ ứng viên phản hồi'), tone: 'warn' },
  ACCEPTED: { label: t('Đã nhận việc'), tone: 'good' },
  DECLINED: { label: t('Đã từ chối'), tone: 'bad' },
  EXPIRED: { label: t('Hết hạn'), tone: 'none' },
  CANCELLED: { label: t('Đã hủy'), tone: 'none' },
};
// Trạng thái phụ của hồ sơ trong từng giai đoạn, máy chủ suy ra (chốt 02/01/2027). Đã hẹn thì nhãn kèm ngày.
export const SUB_STATUSES: Record<string, { label: string; tone: Tone }> = {
  ...OUTCOMES,
  ...OFFER_STATUSES,
  PENDING: { label: t('Chờ duyệt thư'), tone: 'warn' },
  WAIT_RESULT: { label: t('Chờ kết quả'), tone: 'warn' },
  NO_ROUND: { label: t('Chưa xếp lịch'), tone: 'warn' },
  SCHEDULED: { label: t('Đã hẹn'), tone: 'info' },
  WAIT_CLOSING: { label: t('Chờ chốt kết quả'), tone: 'warn' },
  NO_OFFER: { label: t('Chưa soạn thư'), tone: 'warn' },
  WAIT_EMPLOYEE: { label: t('Chờ tạo hồ sơ nhân viên'), tone: 'warn' },
  EMPLOYEE: { label: t('Đã là nhân viên'), tone: 'good' },
};
export const INTERVIEW_MODES: Record<string, string> = { ONSITE: t('Trực tiếp'), ONLINE: 'Online' };
// Trạng thái phụ của nhu cầu tuyển dụng đang Chờ duyệt.
export const JOB_STATUSES: Record<string, string> = { DRAFT: t('Nháp'), OPEN: t('Đang tuyển'), PAUSED: t('Tạm dừng@@trạng thái'), CLOSED: t('Đã đóng') };
export const jobStatusLabel = (status: string) => JOB_STATUSES[status] ?? status;
export const REQUEST_SUB_STATUSES: Record<string, string> ={ DRAFTING: t('Chờ HR soạn JD'), CONFIRMING: t('Chờ người tạo xác nhận') };
export const REQUEST_STATUSES: Record<string, string> = { PENDING: t('Chờ duyệt'), APPROVED: t('Đã duyệt'), REJECTED: t('Từ chối@@trạng thái'), CANCELLED: t('Đã hủy'), COMPLETED: t('Hoàn thành') };
export const CONTRACT_TYPES: Record<string, string> = { PROBATION: t('Thử việc'), FIXED_TERM: t('Xác định thời hạn'), INDEFINITE: t('Không xác định thời hạn') };

export const CONTRACT_STATUSES: Record<string, { label: string; tone: Tone }> = {
  EXPIRED: pair(t('Đã hết hạn'), 'bad'),
  EXPIRING: pair(t('Sắp hết hạn'), 'warn'),
  UPCOMING: pair(t('Chưa hiệu lực'), 'info'),
  ACTIVE: pair(t('Đang hiệu lực'), 'good'),
  ENDED: pair(t('Đã kết thúc'), 'none'),
  TERMINATED: pair(t('Đã chấm dứt'), 'none'),
};

export const AI_STATUSES: Record<string, { label: string; tone: Tone }> = {
  QUEUED: pair(t('Chờ xử lý'), 'none'),
  PROCESSING: pair(t('Đang xử lý'), 'info'),
  WAITING_CRITERIA: pair(t('Chờ tiêu chí'), 'warn'),
  WAITING_CONFIRM: pair(t('Chờ xác nhận hồ sơ'), 'warn'),
  REVIEW: pair(t('Chờ HR xem'), 'warn'),
  CONFIRMED: pair(t('Đã xác nhận'), 'good'),
  FAILED: pair(t('Lỗi'), 'bad'),
  SUPERSEDED: pair(t('Đã thay thế'), 'none'),
};

export const MATCH_LEVELS: Record<string, { label: string; tone: Tone }> = {
  EXCEEDS: pair(t('Vượt yêu cầu'), 'good'),
  MEETS: pair(t('Đáp ứng'), 'good'),
  PARTIAL: pair(t('Đáp ứng một phần'), 'warn'),
  NOT_MET: pair(t('Không đáp ứng'), 'bad'),
  UNKNOWN: pair(t('Không đủ thông tin'), 'none'),
};

export const MODEL_KINDS: Record<string, string> = { LLM: 'LLM', EMBEDDING: 'Embedding' };
export const MODEL_STATUSES: Record<string, { label: string; tone: Tone }> = {
  UNTESTED: pair(t('Chưa kiểm tra'), 'none'),
  READY: pair(t('Sẵn sàng'), 'good'),
  ERROR: pair(t('Lỗi'), 'bad'),
};

// Loại lỗi của lượt đánh giá AI (back-end shared/adapters/llm.ts).
const AI_ERRORS: Record<string, string> = {
  HTTP_401: t('Khóa dịch vụ không đúng'),
  HTTP_402: t('Tài khoản dịch vụ hết tiền'),
  HTTP_429: t('Vượt giới hạn số lượt gọi'),
  HTTP_503: t('Dịch vụ quá tải'),
  TIMEOUT: t('Dịch vụ trả lời quá lâu'),
  CONNECTION: t('Không kết nối được dịch vụ'),
  SCHEMA: t('Kết quả sai định dạng'),
  CV_UNREADABLE: t('Không đọc được CV'),
  INTERNAL: t('Lỗi hệ thống'),
};
export const aiErrorLabel = (type: string) => AI_ERRORS[type] ?? t('Dịch vụ báo lỗi {code}', { code: type.replace('HTTP_', '') });

export const LEDGER_KINDS: Record<string, string> = { GRANT: t('Cấp tháng'), CARRY: t('Phép năm trước chuyển sang'), EXPIRE: t('Hết hạn'), APPROVE: t('Duyệt đơn@@quỹ phép'), CANCEL: t('Hủy đơn@@quỹ phép'), ADJUST: t('HR điều chỉnh') };

// AGT: trạng thái lượt gọi công cụ của trợ lý (bảng 54).
// Tên công cụ của trợ lý trong nhật ký; công cụ mới chưa có tên thì hiện mã.
export const AGT_TOOLS: Record<string, string> = {
  search_company_documents: t('Tìm trong tài liệu công ty'),
  get_my_profile: t('Xem hồ sơ của mình'),
  search_employees: t('Tìm nhân viên'),
  get_celebrations: t('Xem sinh nhật, thâm niên'),
  get_employee_detail: t('Xem hồ sơ nhân viên'),
  get_org_structure: t('Xem cây tổ chức'),
  get_employee_history: t('Xem lịch sử nhân viên'),
  get_workforce_report: t('Xem báo cáo nhân sự'),
  get_work_schedule: t('Xem lịch làm việc'),
  get_attendance_results: t('Xem kết quả chấm công'),
  get_timesheet: t('Xem bảng công'),
  get_attendance_report: t('Xem báo cáo chấm công'),
  get_ot_summary: t('Xem tổng hợp làm thêm giờ'),
  get_pending_requests: t('Xem đơn chờ duyệt'),
  create_attendance_adjustment: t('Tạo đơn điều chỉnh chấm công'),
  create_ot_request: t('Tạo đơn làm thêm giờ'),
  get_leave_balance: t('Xem số dư phép'),
  get_leave_types: t('Xem loại nghỉ'),
  get_leave_requests: t('Xem đơn nghỉ'),
  get_leave_report: t('Xem báo cáo phép'),
  get_absences: t('Xem người vắng mặt'),
  get_onsite_list: t('Xem lịch công tác'),
  create_leave_request: t('Tạo đơn nghỉ'),
  list_job_openings: t('Xem vị trí đang tuyển'),
  get_recruitment_report: t('Xem báo cáo tuyển dụng'),
  get_pipeline_summary: t('Xem tiến độ tuyển dụng'),
  search_candidates: t('Tìm ứng viên'),
  get_candidate_summary: t('Xem tóm tắt ứng viên'),
  get_my_interviews: t('Xem lịch phỏng vấn của mình'),
  get_ranking: t('Xem bảng tổng hợp ứng viên'),
  get_evaluation_explanation: t('Xem giải thích đánh giá AI'),
};
export const AGT_CALL_STATUSES: Record<string, { label: string; tone: Tone }> = {
  PROPOSED: pair(t('Chờ xác nhận'), 'warn'),
  CONFIRMED: pair(t('Đã xác nhận'), 'info'),
  CANCELLED: pair(t('Đã hủy'), 'none'),
  DONE: pair(t('Đã thực hiện'), 'good'),
  FAILED: pair(t('Lỗi'), 'bad'),
  DENIED: pair(t('Không có quyền'), 'bad'),
  EXPIRED: pair(t('Hết hạn'), 'off'),
};
export const AGT_DOCUMENT_STATUSES: Record<string, { label: string; tone: Tone }> = {
  READY: pair(t('Trợ lý đã đọc'), 'info'),
  FAILED: pair(t('Trợ lý không đọc được'), 'bad'),
  PROCESSING: pair(t('Trợ lý đang đọc'), 'none'),
  PENDING: pair(t('Trợ lý chưa đọc'), 'none'),
};

// Danh mục quy trình duyệt và loại đơn (chốt 13/12/2026).
export const APPROVER_KINDS: Record<string, string> = { MANAGER: t('Quản lý trực tiếp'), UPPER_MANAGER: t('Quản lý cấp trên'), HEAD: t('Trưởng phòng'), ROLE: t('Vai trò'), EMPLOYEE: t('Người cụ thể') };
// Cách duyệt của một cấp có nhiều người duyệt (chủ dự án chốt 24/12/2026).
export const LEVEL_MODES: Record<string, string> = { SEQUENCE: t('Tất cả (lần lượt)'), ANY: t('Hoặc (một người là đủ)'), ALL: t('Song song (tất cả cùng duyệt)') };
