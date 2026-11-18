// REC-04: giờ có mặt của interviewer theo ca đã xuất bản, đã trừ ngày nghỉ (theo buổi), Onsite, kể cả đơn đang chờ.
// REC không phụ thuộc ATT, LVO nên khai báo port; LVO cài đặt, container.ts nối.
export interface AvailabilityPort {
  workingWindows(employeeIds: number[], from: string, to: string): Promise<{ employeeId: number; date: string; start: string; end: string }[]>;
}
