import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { ProfileRequest } from '@/modules/core/ProfileRequests';

// Màn Đơn từ đọc một danh sách từ LVO (GET /lvo/requests); dữ liệu và quy tắc của từng loại vẫn ở module của nó.
export type RequestKind = 'leave' | 'adjustment' | 'shift-change' | 'ot' | 'late-early' | 'onsite' | 'resignation' | 'profile' | 'proposal' | 'hr-service';

export interface RequestItem {
  kind: RequestKind;
  id: number;
  code: string;
  title: string;
  group: string;
  employeeId: number;
  employeeName: string;
  // Các ngày đơn phủ, để vẽ lịch biểu.
  dates: string[];
  when: string;
  status: string;
  reason: string | null;
  decisionReason: string | null;
  createdAt: string;
  // API của đơn: `${path}/approve`, `/reject`, `/cancel`, `/approval`...
  path: string;
  // Đơn cập nhật hồ sơ: các trường đổi và file minh chứng, hiện ở chi tiết đơn.
  profile?: Pick<ProfileRequest, 'changes' | 'files'>;
}

export const keyOf = (i: { kind: string; id: number }) => `${i.kind}-${i.id}`;

// Đơn cũng được tạo ở trang khác (OT, Onsite, hồ sơ) nên lần nào mở màn cũng tải lại.
export const useRequests = () => useQuery({ queryKey: ['/lvo/requests'], queryFn: () => api.get<RequestItem[]>('/lvo/requests'), refetchOnMount: 'always' });
