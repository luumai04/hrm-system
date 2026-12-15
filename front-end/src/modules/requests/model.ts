import { fmtDate, fmtDay, fmtNumber, shiftDate, todayText } from '@/lib/format';
import { useFetch } from '@/lib/hooks';
import { REQUEST_GROUP_OF } from '@/lib/labels';
import type { ProfileRequest } from '@/modules/core/ProfileRequests';
import type { InboxItem } from '@/modules/home/InboxPage';

// Màn Đơn từ gộp ở giao diện: đơn nghỉ, Onsite thuộc LVO; điều chỉnh công, đổi ca, OT thuộc ATT; mỗi module giữ bảng của mình.
export type RequestKind = 'leave' | 'adjustment' | 'shift-change' | 'ot' | 'late-early' | 'onsite' | 'resignation' | 'profile';
// 3 nhóm đơn (chốt 13/12/2026).
export type RequestGroup = 'Đơn vắng mặt' | 'Đơn sửa công' | 'Đơn nhân sự';

export interface RequestItem {
  kind: RequestKind;
  id: number;
  code: string;
  title: string;
  group: RequestGroup;
  employeeId: number;
  employeeName: string;
  // Các ngày đơn phủ, để vẽ lịch biểu.
  dates: string[];
  when: string;
  status: string;
  reason: string | null;
  decisionReason: string | null;
  createdAt: string;
  // Đơn cập nhật hồ sơ: các trường đổi và file minh chứng, hiện ở chi tiết đơn.
  profile?: Pick<ProfileRequest, 'changes' | 'files'>;
}

export interface LeaveRow {
  request: { id: number; code: string; employeeId: number; fromDate: string; toDate: string; days: number; status: string; reason: string | null; decisionReason: string | null; createdAt: string };
  typeName: string;
  employeeName: string;
}

interface AdjustmentRow {
  request: { id: number; code: string; employeeId: number; date: string; kind: string; checkIn: string | null; checkOut: string | null; reason: string; status: string; decisionReason: string | null; createdAt: string };
  employeeName: string;
  shiftCode: string;
}

interface ChangeRow {
  request: { id: number; code: string; employeeId: number; reason: string; status: string; decisionReason: string | null; createdAt: string };
  employeeName: string;
  dates: string[];
}

interface OtRow {
  request: { id: number; code: string; employeeId: number; date: string; startTime: string; endTime: string; reason: string; status: string; decisionReason: string | null; createdAt: string };
  employeeName: string;
}

interface LateEarlyRow {
  request: { id: number; code: string; employeeId: number; date: string; kind: 'LATE' | 'EARLY'; minutes: number; reason: string; status: string; decisionReason: string | null; createdAt: string };
  employeeName: string;
  shiftCode: string;
}

interface ResignationRow {
  request: { id: number; code: string; employeeId: number; lastDate: string; reason: string; status: string; decisionReason: string | null; createdAt: string };
  employeeName: string;
}

interface OnsiteRow {
  onsite: { id: number; code: string; employeeId: number; title: string; fromDate: string; toDate: string; purpose: string; status: string; decisionReason: string | null; createdAt: string };
  employeeName: string;
  locationName: string;
}

// Đường dẫn API theo loại đơn, dùng cho duyệt / từ chối / yêu cầu bổ sung / hủy và quy trình duyệt.
export const REQUEST_ENDPOINTS: Record<RequestKind, string> = { leave: '/lvo/leave', adjustment: '/att/adjustments', 'shift-change': '/att/shift-changes', ot: '/att/ot', 'late-early': '/att/late-early', onsite: '/lvo/onsite', resignation: '/resignations', profile: '/profile-requests' };
export const INBOX_TYPE: Record<RequestKind, InboxItem['type']> = { leave: 'leave', adjustment: 'adjustment', 'shift-change': 'shift-change', ot: 'ot', 'late-early': 'late-early', onsite: 'onsite', resignation: 'resignation', profile: 'profile' };

function eachDay(from: string, to: string) {
  const days: string[] = [];
  for (let d = from; d <= to && days.length < 62; d = shiftDate(d, 1)) days.push(d);
  return days;
}

const fromLeave = (r: LeaveRow): RequestItem => ({
  kind: 'leave',
  id: r.request.id,
  code: r.request.code,
  title: r.typeName,
  group: 'Đơn vắng mặt',
  employeeId: r.request.employeeId,
  employeeName: r.employeeName,
  dates: eachDay(r.request.fromDate, r.request.toDate),
  when: `${r.request.fromDate === r.request.toDate ? fmtDate(r.request.fromDate) : `${fmtDate(r.request.fromDate)} – ${fmtDate(r.request.toDate)}`}, ${fmtNumber(r.request.days, 1)} ngày`,
  status: r.request.status,
  reason: r.request.reason,
  decisionReason: r.request.decisionReason,
  createdAt: r.request.createdAt,
});

const fromAdjustment = (r: AdjustmentRow): RequestItem => ({
  kind: 'adjustment',
  id: r.request.id,
  code: r.request.code,
  title: 'Điều chỉnh chấm công',
  group: 'Đơn sửa công',
  employeeId: r.request.employeeId,
  employeeName: r.employeeName,
  dates: [r.request.date],
  when: `${fmtDate(r.request.date)}, ca ${r.shiftCode}: vào ${r.request.checkIn ?? '–'}, ra ${r.request.checkOut ?? '–'}`,
  status: r.request.status,
  reason: r.request.reason,
  decisionReason: r.request.decisionReason,
  createdAt: r.request.createdAt,
});

const fromChange = (r: ChangeRow): RequestItem => ({
  kind: 'shift-change',
  id: r.request.id,
  code: r.request.code,
  title: 'Đổi ca',
  group: 'Đơn sửa công',
  employeeId: r.request.employeeId,
  employeeName: r.employeeName,
  dates: r.dates,
  when: r.dates.map(fmtDay).join(', '),
  status: r.request.status,
  reason: r.request.reason,
  decisionReason: r.request.decisionReason,
  createdAt: r.request.createdAt,
});

const fromOt = (r: OtRow): RequestItem => ({
  kind: 'ot',
  id: r.request.id,
  code: r.request.code,
  title: 'Làm thêm giờ',
  group: 'Đơn sửa công',
  employeeId: r.request.employeeId,
  employeeName: r.employeeName,
  dates: [r.request.date],
  when: `${fmtDate(r.request.date)}, ${r.request.startTime}–${r.request.endTime}`,
  status: r.request.status,
  reason: r.request.reason,
  decisionReason: r.request.decisionReason,
  createdAt: r.request.createdAt,
});

const fromLateEarly = (r: LateEarlyRow): RequestItem => ({
  kind: 'late-early',
  id: r.request.id,
  code: r.request.code,
  title: `${r.request.kind === 'LATE' ? 'Đi muộn' : 'Về sớm'} ${r.request.minutes} phút`,
  group: 'Đơn sửa công',
  employeeId: r.request.employeeId,
  employeeName: r.employeeName,
  dates: [r.request.date],
  when: `${fmtDate(r.request.date)}, ca ${r.shiftCode}`,
  status: r.request.status,
  reason: r.request.reason,
  decisionReason: r.request.decisionReason,
  createdAt: r.request.createdAt,
});

const fromOnsite = (r: OnsiteRow): RequestItem => ({
  kind: 'onsite',
  id: r.onsite.id,
  code: r.onsite.code,
  title: `Onsite: ${r.onsite.title}`,
  group: 'Đơn vắng mặt',
  employeeId: r.onsite.employeeId,
  employeeName: r.employeeName,
  dates: eachDay(r.onsite.fromDate, r.onsite.toDate),
  when: `${r.onsite.fromDate === r.onsite.toDate ? fmtDate(r.onsite.fromDate) : `${fmtDate(r.onsite.fromDate)} – ${fmtDate(r.onsite.toDate)}`}, ${r.locationName}`,
  status: r.onsite.status,
  reason: r.onsite.purpose,
  decisionReason: r.onsite.decisionReason,
  createdAt: r.onsite.createdAt,
});

const fromResignation = (r: ResignationRow): RequestItem => ({
  kind: 'resignation',
  id: r.request.id,
  code: r.request.code,
  title: 'Xin nghỉ việc',
  group: 'Đơn nhân sự',
  employeeId: r.request.employeeId,
  employeeName: r.employeeName,
  dates: [r.request.lastDate],
  when: `Ngày nghỉ việc dự kiến ${fmtDate(r.request.lastDate)}`,
  status: r.request.status,
  reason: r.request.reason,
  decisionReason: r.request.decisionReason,
  createdAt: r.request.createdAt,
});

const fromProfile = (r: ProfileRequest): RequestItem => ({
  kind: 'profile',
  id: r.id,
  code: r.code ?? r.employeeCode,
  title: 'Cập nhật hồ sơ',
  group: 'Đơn nhân sự',
  employeeId: r.employeeId,
  employeeName: r.employeeName,
  dates: [],
  when: `Thay đổi: ${r.changes.map((c) => c.label).join(', ')}`,
  status: r.status,
  reason: r.note,
  decisionReason: r.decisionReason,
  createdAt: r.createdAt,
  profile: { changes: r.changes, files: r.files },
});

// Người duyệt ngoài phạm vi xem dữ liệu (quản lý cấp trên, người cụ thể, vai trò trong quy trình) vẫn thấy đơn chờ mình duyệt: dựng từ hàng đợi.
export const fromInbox = (i: InboxItem): RequestItem => ({
  kind: i.type as RequestKind,
  id: i.id,
  code: i.code,
  title: i.title,
  group: REQUEST_GROUP_OF[i.type] as RequestGroup,
  employeeId: i.employeeId ?? 0,
  employeeName: i.employeeName,
  dates: [],
  when: i.detail,
  status: 'PENDING',
  reason: i.reason,
  decisionReason: null,
  createdAt: i.createdAt,
});

// Đọc các nguồn theo quyền của người xem; nguồn nào không có quyền thì bỏ qua.
export function useRequests(can: (fn: string) => boolean) {
  const year = Number(todayText().slice(0, 4));
  const leave = useFetch<LeaveRow[]>(can('lvo.leave') ? '/lvo/leave' : null, { year });
  const adjust = useFetch<AdjustmentRow[]>(can('att.adjustment') ? '/att/adjustments' : null, { from: `${year}-01-01`, to: `${year}-12-31` });
  const change = useFetch<ChangeRow[]>(can('att.shift_change') ? '/att/shift-changes' : null);
  const ot = useFetch<OtRow[]>(can('att.ot') ? '/att/ot' : null, { from: shiftDate(todayText(), -120), to: shiftDate(todayText(), 90) });
  const lateEarly = useFetch<LateEarlyRow[]>(can('att.late_early') ? '/att/late-early' : null, { from: `${year}-01-01`, to: `${year}-12-31` });
  const onsite = useFetch<OnsiteRow[]>(can('lvo.onsite') ? '/lvo/onsite' : null);
  const resignation = useFetch<ResignationRow[]>(can('core.resignation') ? '/resignations' : null);
  const profile = useFetch<ProfileRequest[]>(can('core.profile_request') ? '/profile-requests' : null);
  const queries = [leave, adjust, change, ot, lateEarly, onsite, resignation, profile];
  const items = [
    ...(leave.data ?? []).map(fromLeave),
    ...(adjust.data ?? []).map(fromAdjustment),
    ...(change.data ?? []).map(fromChange),
    ...(ot.data ?? []).map(fromOt),
    ...(lateEarly.data ?? []).map(fromLateEarly),
    ...(onsite.data ?? []).map(fromOnsite),
    ...(resignation.data ?? []).map(fromResignation),
    ...(profile.data ?? []).map(fromProfile),
  ].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return {
    data: queries.some((q) => q.isLoading) ? undefined : items,
    isLoading: queries.some((q) => q.isLoading),
    error: queries.find((q) => q.error)?.error ?? null,
    refetch: () => queries.forEach((q) => q.refetch()),
  };
}
