import type { FieldValue } from '@/lib/request-fields';

export interface InboxItem {
  type: 'leave' | 'onsite' | 'ot' | 'adjustment' | 'shift-change' | 'late-early' | 'resignation' | 'hiring-request' | 'profile' | 'offer' | 'proposal' | 'hr-service';
  id: number;
  code: string;
  employeeName: string;
  title: string;
  detail: string;
  reason: string | null;
  createdAt: string;
  employeeId?: number;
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

// Mỗi loại yêu cầu chỉ khác đường dẫn API, nên thêm loại mới là thêm một dòng.
export const INBOX_ENDPOINTS: Record<InboxItem['type'], string> = {
  leave: '/lvo/leave',
  onsite: '/lvo/onsite',
  ot: '/att/ot',
  adjustment: '/att/adjustments',
  'shift-change': '/att/shift-changes',
  'late-early': '/att/late-early',
  resignation: '/resignations',
  proposal: '/proposals',
  'hr-service': '/hr-services',
  'hiring-request': '/rec/requests',
  profile: '/profile-requests',
  offer: '/rec/offers',
};

// Việc duyệt của Tuyển dụng không thuộc trang Đơn từ (và số trên menu Đơn từ).
export const isRequestItem = (item: { type: string }) => item.type !== 'hiring-request' && item.type !== 'offer';
