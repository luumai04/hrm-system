// Bảng khai báo mọi đơn gốc (Registry), back-end và front-end dùng chung nên không phụ thuộc thư viện nào.
// Thêm một đơn gốc: thêm một dòng ở đây, rồi viết spec duyệt ở module sở hữu đơn.
export const GROUP_LABELS = { ABSENCE: 'Đơn vắng mặt', LOCATION: 'Địa điểm làm việc', ATTENDANCE: 'Đơn chấm công', HR: 'Đơn nhân sự', PROPOSAL: 'Đơn đề xuất' } as const;
export type RequestGroup = keyof typeof GROUP_LABELS;

interface RequestBase {
  // Tên đầy đủ trong quy trình duyệt; tên ngắn ở màn Loại đơn.
  label: string;
  shortLabel: string;
  group: RequestGroup;
  // API của đơn: `${path}/:id/approve`, `/reject`, `/cancel`, `/approval`...
  path: string;
  // Tạo đơn bằng form HR tự dựng; Cập nhật hồ sơ gửi từ trang hồ sơ nên không có form.
  hasForm: boolean;
  // Tên hiển thị của đơn trong danh sách. CUSTOM: tên loại HR tự tạo thay tên đơn gốc; ALWAYS: luôn theo tên loại vì các đơn
  // chỉ phân biệt nhau bằng tên loại; NEVER: giữ tiêu đề người gửi đặt.
  typeName: 'CUSTOM' | 'ALWAYS' | 'NEVER';
  // Việc duyệt của Tuyển dụng không thuộc trang Đơn từ và danh mục loại đơn.
  recruitment: boolean;
}

type Preset = 'hasForm' | 'typeName' | 'recruitment';
const base = (row: Omit<RequestBase, Preset> & Partial<Pick<RequestBase, Preset>>): RequestBase => ({ hasForm: true, typeName: 'CUSTOM', recruitment: false, ...row });

export const REQUEST_BASES = {
  leave: base({ label: 'Đơn nghỉ', shortLabel: 'Nghỉ@@đơn', group: 'ABSENCE', path: '/lvo/leave' }),
  ot: base({ label: 'Đơn làm thêm giờ', shortLabel: 'Làm thêm giờ', group: 'ATTENDANCE', path: '/att/ot' }),
  adjustment: base({ label: 'Điều chỉnh chấm công', shortLabel: 'Điều chỉnh chấm công', group: 'ATTENDANCE', path: '/att/adjustments' }),
  'shift-change': base({ label: 'Đổi ca', shortLabel: 'Đổi ca', group: 'ATTENDANCE', path: '/att/shift-changes' }),
  'late-early': base({ label: 'Đi muộn, về sớm', shortLabel: 'Đi muộn, về sớm', group: 'ATTENDANCE', path: '/att/late-early' }),
  onsite: base({ label: 'Công tác', shortLabel: 'Công tác', group: 'LOCATION', path: '/lvo/onsite', typeName: 'NEVER' }),
  resignation: base({ label: 'Xin nghỉ việc', shortLabel: 'Xin nghỉ việc', group: 'HR', path: '/resignations' }),
  profile: base({ label: 'Cập nhật hồ sơ', shortLabel: 'Cập nhật hồ sơ', group: 'HR', path: '/profile-requests', hasForm: false }),
  offer: base({ label: 'Thư mời nhận việc', shortLabel: 'Thư mời nhận việc', group: 'HR', path: '/rec/offers', hasForm: false, recruitment: true }),
  'hiring-request': base({ label: 'Yêu cầu tuyển dụng', shortLabel: 'Yêu cầu tuyển dụng', group: 'HR', path: '/rec/requests', hasForm: false, recruitment: true }),
  proposal: base({ label: 'Đơn đề xuất', shortLabel: 'Đề xuất@@đơn', group: 'PROPOSAL', path: '/proposals', typeName: 'ALWAYS' }),
  'hr-service': base({ label: 'Dịch vụ nhân sự', shortLabel: 'Dịch vụ nhân sự', group: 'HR', path: '/hr-services', typeName: 'ALWAYS' }),
};

export type ApprovalType = keyof typeof REQUEST_BASES;
// Đơn nằm ở trang Đơn từ.
export type RequestKind = Exclude<ApprovalType, 'offer' | 'hiring-request'>;

export const APPROVAL_TYPES = Object.keys(REQUEST_BASES) as [ApprovalType, ...ApprovalType[]];
export const REQUEST_KINDS = APPROVAL_TYPES.filter((t) => !REQUEST_BASES[t].recruitment) as [RequestKind, ...RequestKind[]];
export const isRequestKind = (type: string): type is RequestKind => (REQUEST_KINDS as string[]).includes(type);
