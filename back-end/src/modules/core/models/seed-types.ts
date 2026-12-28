import type { Field } from '../../../shared/form/index.ts';
import type { ApprovalType } from './schema.ts';

// Loại đơn có sẵn khi cài đặt. fields là trường thêm vào cuối form mặc định của đơn gốc; binding gắn thêm tham số.
export interface SeedType {
  code: string;
  name: string;
  fields?: Field[];
  binding?: Record<string, string>;
}

const pick = (...pairs: [string, string][]) => pairs.map(([value, label]) => ({ value, label }));
const field = (key: string, type: Field['type'], label: string, required: boolean, more: Partial<Field> = {}): Field => ({ key, type, label, required, ...more });

// Đơn đề xuất: loại có sẵn đều hỏi số tiền (để chọn cấp duyệt) và cho đính kèm.
const proposal = (code: string, name: string): SeedType => ({
  code,
  name,
  fields: [field('amount', 'money', 'Số tiền dự kiến', true), field('attachment', 'file', 'Tài liệu kèm theo', false)],
  binding: { amount: 'amount' },
});

// Loại hệ thống của từng đơn gốc ngoài loại nghỉ (mã trùng tiền tố mã đơn), kèm loại tạo thêm một lần cùng loại hệ thống.
export const SEED_TYPES: { base: Exclude<ApprovalType, 'leave' | 'offer' | 'hiring-request'>; system: SeedType; extras?: SeedType[] }[] = [
  { base: 'onsite', system: { code: 'OS', name: 'Công tác' } },
  { base: 'ot', system: { code: 'OT', name: 'Làm thêm giờ' } },
  { base: 'adjustment', system: { code: 'DCC', name: 'Điều chỉnh chấm công' } },
  { base: 'shift-change', system: { code: 'DC', name: 'Đổi ca' } },
  { base: 'late-early', system: { code: 'MS', name: 'Đi muộn, về sớm' } },
  { base: 'resignation', system: { code: 'NV', name: 'Xin nghỉ việc' } },
  { base: 'profile', system: { code: 'HS', name: 'Cập nhật hồ sơ' } },
  { base: 'proposal', system: proposal('DXTB', 'Mua thiết bị'), extras: [proposal('DXCTP', 'Công tác phí'), proposal('DXDT', 'Chi phí đào tạo')] },
  // Dịch vụ nhân sự: 6 loại theo danh sách của chủ dự án (22/12/2026).
  {
    base: 'hr-service',
    system: {
      code: 'DVXN',
      name: 'Giấy xác nhận',
      fields: [
        field('paper', 'select', 'Loại giấy', true, { options: pick(['WORKING', 'Xác nhận đang công tác'], ['INCOME', 'Xác nhận thu nhập'], ['CONTRACT', 'Bản sao hợp đồng lao động']) }),
        field('copies', 'number', 'Số bản', false, { min: 1, max: 10 }),
      ],
    },
    extras: [
      {
        code: 'DVTB',
        name: 'Cấp hoặc trả thiết bị',
        fields: [
          field('action', 'select', 'Cấp hay trả', true, { options: pick(['ISSUE', 'Cấp mới'], ['RETURN', 'Trả lại'], ['REPLACE', 'Đổi cái khác']) }),
          field('items', 'multiselect', 'Thiết bị', true, { options: pick(['LAPTOP', 'Laptop'], ['CARD', 'Thẻ nhân viên'], ['UNIFORM', 'Đồng phục'], ['OTHER', 'Khác']) }),
        ],
      },
      {
        code: 'DVTK',
        name: 'Cấp tài khoản, email, thẻ ra vào',
        fields: [
          field('needs', 'multiselect', 'Cần cấp', true, { options: pick(['ACCOUNT', 'Tài khoản phần mềm'], ['EMAIL', 'Email công ty'], ['ACCESS', 'Thẻ ra vào']) }),
          field('forEmployee', 'employee', 'Cấp cho nhân viên', false, { help: 'Bỏ trống là cấp cho bạn' }),
        ],
      },
      {
        code: 'DVDT',
        name: 'Đăng ký đào tạo, khóa học',
        fields: [
          field('course', 'text', 'Tên khóa học', true),
          field('provider', 'text', 'Đơn vị tổ chức', false),
          field('studyPeriod', 'daterange', 'Thời gian học', false),
          field('cost', 'money', 'Chi phí dự kiến', false),
        ],
      },
      {
        code: 'DVBH',
        name: 'Hỗ trợ giấy tờ bảo hiểm',
        fields: [
          field('case', 'select', 'Loại hồ sơ', true, { options: pick(['SICK', 'Ốm đau'], ['MATERNITY', 'Thai sản'], ['ACCIDENT', 'Tai nạn lao động'], ['BOOK', 'Sổ bảo hiểm xã hội'], ['OTHER', 'Khác']) }),
          field('papers', 'file', 'Giấy tờ kèm theo', false),
        ],
      },
      {
        code: 'DVHC',
        name: 'Hỗ trợ hành chính',
        fields: [
          field('kind', 'select', 'Loại hỗ trợ', true, { options: pick(['CAR', 'Đặt xe công ty'], ['ROOM', 'Đặt phòng họp'], ['OTHER', 'Khác']) }),
          field('neededOn', 'date', 'Ngày cần', true),
        ],
      },
    ],
  },
];
