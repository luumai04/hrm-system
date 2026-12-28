import type { Absence } from './models/policy.ts';

// Port do ATT khai báo, LVO cài đặt, container.ts nối. Nhờ vậy ATT không phụ thuộc LVO.
export interface AbsencePort {
  absencesOn(employeeId: number, date: string): Promise<Absence[]>;
  hasOnsite(employeeId: number, date: string): Promise<boolean>;
  relatedRequests(employeeId: number, date: string): Promise<{ type: string; code: string; status: string }[]>;
  countPendingInRange(from: string, to: string): Promise<number>;
  // Ngày có đơn làm việc từ xa chờ duyệt hoặc đã duyệt, để báo HR khi đặt hình thức chấm Online.
  remoteRequestDays(employeeId: number, from: string, to: string): Promise<{ date: string; code: string }[]>;
  // Báo cáo chấm công: tên loại đơn để đặt tên cột công theo loại đơn.
  typeNames(): Promise<{ code: string; name: string }[]>;
}

export interface GeoPosition {
  lat: number;
  lng: number;
  accuracy: number;
}

// LVO giữ địa điểm và quy tắc GPS (LVO-F13), ATT chỉ cần biết lượt chấm nằm ở đâu.
export interface LocationPort {
  matchSite(position: GeoPosition): Promise<{ name: string; distance: number }>;
  placeOf(position: GeoPosition): Promise<{ name: string; distance: number | null }>;
}
