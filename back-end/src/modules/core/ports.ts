// Port do CORE khai báo, ATT cài đặt, container.ts nối. Nhờ vậy CORE không phụ thuộc ATT.
export interface AttendancePort {
  isDateClosed(date: string): Promise<boolean>;
  hasAttendanceData(employeeId: number): Promise<boolean>;
}
