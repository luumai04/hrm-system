import { addDays, diffDays, round2 } from '../../../shared/clock.ts';
import type { EmployeeType, WorkType } from './schema.ts';

// Công thức quân số dùng chung cho báo cáo Nhân sự và Tổng quan điều hành. Hàm thuần, không đụng database.
export interface StaffRow {
  id: number;
  code: string;
  fullName: string;
  departmentName: string;
  employeeType: EmployeeType;
  workType: WorkType;
  officialDate: string | null;
  joinDate: string;
  resignDate: string | null;
  resignReason: string | null;
}

// Ngày nghỉ việc là ngày làm việc cuối cùng, nên người nghỉ ngày D vẫn đi làm ngày D và hết quân số từ ngày D+1.
// Đầu kỳ: còn làm ngày đầu kỳ. Cuối kỳ: còn quân số sau ngày cuối kỳ. Nhờ vậy cuối kỳ = đầu kỳ + vào − nghỉ.
// `to` là ngày cuối kỳ hoặc hôm nay nếu kỳ chưa kết thúc.
export function headcountOf(staff: StaffRow[], from: string, to: string) {
  const start = staff.filter((s) => s.joinDate < from && (!s.resignDate || s.resignDate >= from));
  const end = staff.filter((s) => s.joinDate <= to && (!s.resignDate || s.resignDate > to));
  const official = end.filter((s) => s.employeeType === 'OFFICIAL' && (!s.officialDate || s.officialDate <= to)).length;
  const joined = staff.filter((s) => s.joinDate >= from && s.joinDate <= to);
  const left = staff.filter((s) => s.resignDate && s.resignDate >= from && s.resignDate <= to);
  return {
    start: start.length,
    end: end.length,
    official,
    probation: end.length - official,
    joined: joined.length,
    left: left.length,
    turnoverRate: turnoverRate(left.length, start.length, end.length),
    people: { start, end, joined, left },
  };
}

// Tỷ lệ nghỉ việc = số người nghỉ trong kỳ / quân số bình quân (đầu kỳ + cuối kỳ) / 2 (quyết định của chủ dự án).
export function turnoverRate(left: number, start: number, end: number) {
  const average = (start + end) / 2;
  return average ? round2((left / average) * 100) : null;
}

export const TENURE_BANDS = ['Dưới 1 năm', '1 đến dưới 3 năm', '3 đến dưới 5 năm', 'Từ 5 năm'] as const;

export function tenureBand(joinDate: string, at: string) {
  const years = diffDays(joinDate, at) / 365.25;
  return years < 1 ? TENURE_BANDS[0] : years < 3 ? TENURE_BANDS[1] : years < 5 ? TENURE_BANDS[2] : TENURE_BANDS[3];
}

// Đếm theo nhãn, giữ thứ tự nhãn cho trước để biểu đồ và bảng luôn cùng một chiều.
export function countBy<T>(rows: T[], labelOf: (row: T) => string, order: readonly string[] = []) {
  const counts = new Map<string, number>(order.map((label) => [label, 0]));
  for (const row of rows) counts.set(labelOf(row), (counts.get(labelOf(row)) ?? 0) + 1);
  return [...counts].map(([label, count]) => ({ label, count }));
}

// Hợp đồng và thử việc sắp hết hạn trong số ngày cho trước, kể cả hợp đồng đã hết hạn mà chưa ký tiếp.
export const EXPIRY_HORIZON_DAYS = 90;

export function expiringContracts<T extends { endDate: string | null; terminatedDate: string | null; status: string }>(rows: T[], today: string) {
  const horizon = addDays(today, EXPIRY_HORIZON_DAYS);
  return rows
    .filter((c) => c.endDate && !c.terminatedDate && (c.status === 'EXPIRED' || (['ACTIVE', 'EXPIRING'].includes(c.status) && c.endDate <= horizon)))
    .sort((a, b) => a.endDate!.localeCompare(b.endDate!));
}
