// Port do CORE khai báo, ATT cài đặt, container.ts nối. Nhờ vậy CORE không phụ thuộc ATT.
export interface AttendancePort {
  isDateClosed(date: string): Promise<boolean>;
  hasAttendanceData(employeeId: number): Promise<boolean>;
}

// Port do CORE khai báo, LVO cài đặt: số ngày phép chưa nghỉ khi nghỉ việc.
export interface LeavePort {
  leftOnResign(employeeId: number, date: string): Promise<number>;
}

// Port do CORE khai báo, REC cài đặt: nhân viên được phân phỏng vấn mới có quyền xem ứng viên và nộp phiếu.
export interface InterviewPort {
  isInterviewer(employeeId: number): Promise<boolean>;
}

// Port do CORE khai báo, ATT cài đặt: hồ sơ đăng nhập cần biết người này có gì để chấm trên ứng dụng.
export interface PunchProfilePort {
  profile(employeeId: number): Promise<{ app: boolean; alwaysOnline: boolean; otMakeup: boolean }>;
}

