import type { ComponentType, ReactNode } from 'react';
import type { Field, FormValues, Option } from '@/components/data/form';
import type { FormSchema } from '@form';
import { t } from '@i18n';
import type { Lookups } from '../form/schema-fields';
import type { RequestItem, RequestKind } from '../model';

// Strategy theo nhóm đơn: mỗi nhóm khai báo phần riêng của mình, các màn chỉ đọc từ đây.
export interface RequestGroup {
  label: string;
  kinds: RequestKind[];
  // Phần riêng ở khung chi tiết đơn. Là component để mỗi nhóm tự tải thêm dữ liệu của nó.
  Detail: ComponentType<DetailProps>;
  // Hook: phần của nhóm trong form Tạo đơn từ.
  useCreate(context: CreateContext): CreateForm;
}

export interface HistoryRow {
  key: string;
  at: string;
  text: string;
  note: string | null;
}

export interface DetailProps {
  item: RequestItem;
  // Đơn còn chờ và người xem được duyệt hoặc là HR.
  showImpact: boolean;
  actsAsHr: boolean;
  children: (parts: DetailParts) => ReactNode;
}

export interface DetailParts {
  cancelNeedsReason: boolean;
  whenLabel?: string;
  reasonLabel?: string;
  actions?: ReactNode;
  // Trước ô Lý do và sau Phản hồi của người duyệt.
  before?: ReactNode;
  after?: ReactNode;
  // Lịch sử riêng của loại đơn; có thì thay các bước Duyệt, Từ chối của bộ duyệt.
  history?: HistoryRow[];
}

// Loại đơn trong danh mục đang dùng (GET /request-types/active).
export interface ActiveType {
  id: number;
  name: string;
  base: string;
  description: string | null;
  groupLabel: string;
  isSystem: boolean;
  // Form hiện hành của loại đơn; null với Cập nhật hồ sơ (gửi từ trang hồ sơ, không có form).
  version: number | null;
  form: FormSchema | null;
  // Tên tham số effect -> key trường đã gắn.
  binding: Record<string, string> | null;
  // Cấu hình effect của loại đơn; bỏ trống mục nào là theo cấu hình công ty.
  effectConfig?: Record<string, string>;
}

export interface CreateContext {
  open: boolean;
  draft: FormValues;
  types: ActiveType[];
}

// Loại đơn đang chọn, tạo theo form HR dựng: gửi câu trả lời theo từng trường.
export interface Selection {
  form: FormSchema;
  note?: string | null;
  success?: string;
  // Danh sách tra cứu nhóm đơn tự lọc (ví dụ ca theo ngày đã chọn), thay cho danh sách chung.
  lookups?: Partial<Lookups>;
  // Phần nhóm đơn tự vẽ dưới form (ví dụ số ngày nghỉ, số dư sau nghỉ).
  extra?: ReactNode;
  // Giá trị mặc định theo key trường của loại đang chọn (dựng bằng byBinding); chỉ điền vào ô còn trống.
  defaults?: Record<string, unknown>;
  submit(answers: Record<string, unknown>): Promise<unknown>;
}

export interface CreateForm {
  options: Option[];
  // Nhóm còn đang tải loại đơn riêng của mình.
  loading?: boolean;
  initial?: FormValues;
  // Ô riêng của nhóm đứng trước form của loại đơn (ví dụ người nghỉ khi tạo hộ); mỗi ô tự ẩn hiện theo loại đang chọn.
  fields: Field[];
  // null khi loại đang chọn không thuộc nhóm này.
  selected: Selection | null;
}

export const typeOption = (item: ActiveType): Option => ({ value: `rt:${item.id}`, label: t(item.name), group: t(item.groupLabel) });
export const typeIn = (types: ActiveType[], v: FormValues) => types.find((item) => `rt:${item.id}` === v.type);

// Giá trị mặc định theo tên tham số effect -> theo key trường đã gắn, để form đặt key khác vẫn được điền sẵn.
export const byBinding = (binding: Record<string, string> | null | undefined, values: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(values).flatMap(([param, value]) => (binding?.[param] ? [[binding[param], value]] : [])));
