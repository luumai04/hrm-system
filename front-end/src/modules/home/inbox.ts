import { isRequestKind, type ApprovalType } from '@request-bases';
import type { FieldValue } from '@/lib/request-fields';

export interface InboxItem {
  type: ApprovalType;
  id: number;
  code: string;
  employeeName: string;
  title: string;
  detail: string;
  reason: string | null;
  createdAt: string;
  employeeId: number;
  // Trường HR thêm cho loại đơn.
  fields?: FieldValue[];
  // Duyệt nhiều cấp: cấp hiện tại / tổng số cấp, đơn có đang chờ người gửi bổ sung không.
  level?: number;
  levels?: number;
  needsInfo?: boolean;
  // Trang cần mở để xem đủ trước khi duyệt, vd. hồ sơ có đề nghị cập nhật.
  link?: string;
  // LVO-05: duyệt xong thì có ca dưới ngưỡng nhân sự tối thiểu.
  warning?: string | null;
}

// Việc duyệt của Tuyển dụng không thuộc trang Đơn từ (và số trên menu Đơn từ).
export const isRequestItem = (item: { type: string }) => isRequestKind(item.type);
