import type { ComponentType, ReactNode } from 'react';
import type { Field, FormValues, Option } from '@/components/data/form';
import type { LayoutItem } from '@/lib/request-fields';
import type { FormSchema } from '@form';
import type { Lookups } from '../form/schema-fields';
import type { RequestItem, RequestKind } from '../model';

// Strategy theo nhóm đơn: mỗi nhóm khai báo phần riêng của mình, các màn chỉ đọc từ đây.
export interface RequestGroup {
  label: 'Đơn vắng mặt' | 'Đơn sửa công' | 'Đơn nhân sự' | 'Đơn đề xuất';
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
  fields: LayoutItem[];
  // Form hiện hành của loại đơn thuộc đơn gốc đã chuyển sang form mới; null là còn dùng trường cũ.
  version: number | null;
  form: FormSchema | null;
  // Tên tham số effect -> key trường đã gắn.
  binding: Record<string, string> | null;
}

export interface CreateContext {
  open: boolean;
  draft: FormValues;
  types: ActiveType[];
}

export type Selection =
  // Loại đơn tạo theo form của HR dựng: gửi câu trả lời theo từng trường.
  // lookups: danh sách tra cứu nhóm đơn tự lọc (ví dụ ca theo ngày đã chọn), thay cho danh sách chung.
  // extra: phần nhóm đơn tự vẽ dưới form (ví dụ số ngày nghỉ, số dư sau nghỉ).
  | { form: FormSchema; note?: string | null; success?: string; lookups?: Partial<Lookups>; extra?: ReactNode; submit(answers: Record<string, unknown>): Promise<unknown> }
  // base và layout để xếp các ô của form theo cấu hình loại đơn; extra là giá trị các trường HR thêm.
  | { base: string; layout: LayoutItem[]; reasonLabel?: string; note?: string | null; extra?: ReactNode; success?: string; submit(values: FormValues, extra: Record<string, unknown>): Promise<unknown> };

export interface CreateForm {
  options: Option[];
  initial?: FormValues;
  // Mỗi trường tự ẩn hiện theo loại đơn đang chọn.
  fields: Field[];
  // Trường đứng sau ô Lý do.
  tail?: Field[];
  // null khi loại đang chọn không thuộc nhóm này.
  selected: Selection | null;
}

export const typeOption = (t: ActiveType): Option => ({ value: `rt:${t.id}`, label: t.name, group: t.groupLabel });
export const typeIn = (types: ActiveType[], v: FormValues) => types.find((t) => `rt:${t.id}` === v.type);
