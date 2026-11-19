import { useEffect, useState } from 'react';
import { FormDialog, toFormData, type Field, type FormValues, type Option } from '@/components/data/form';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fmtNumber, todayText } from '@/lib/format';
import { useAction, useFetch, type EmployeePick } from '@/lib/hooks';
import type { DayDetail } from '@/modules/att/shared';
import { TeamAbsenceHint } from '@/modules/lvo/AbsenceCalendarPage';

interface LeaveType {
  id: number;
  name: string;
  allowHalfDay: boolean;
  requireAttachment: boolean;
  description: string | null;
  status: string;
}

interface Preview {
  total: number;
  available: number;
  afterLeave: number;
  approvers: string[];
}

const ADJUST = 'adjustment';
const CHANGE = 'shift-change';
const RESIGN = 'resignation';
const SELF = 'self';
const NOTES: Record<string, string> = {
  [ADJUST]: 'Bổ sung giờ vào / ra khi quên chấm công hoặc máy chấm lỗi. Được duyệt thì công ngày đó tính lại.',
  [CHANGE]: 'Đổi sang mẫu khung giờ khác cho các ngày đã có lịch. Được duyệt thì lịch mới thay lịch cũ.',
  [RESIGN]: 'Đơn đi qua Quản lý trực tiếp rồi HR. Duyệt xong HR hoàn tất thủ tục nghỉ việc; trong thời gian đó bạn vẫn làm việc bình thường.',
};

// Một nút Tạo đơn từ cho mọi loại: loại nghỉ (LVO) và điều chỉnh công, đổi ca (ATT); gửi đúng API của module sở hữu.
export function CreateRequest({ open, onOpenChange, initialType }: { open: boolean; onOpenChange: (open: boolean) => void; initialType?: string }) {
  const { me, can } = useAuth();
  const [draft, setDraft] = useState<FormValues>({});
  const [computed, setComputed] = useState<Preview | null>(null);
  const { data: types } = useFetch<LeaveType[]>(open && can('lvo.leave', 'create') ? '/lvo/types' : null);
  const templates = useFetch<{ id: number; name: string; status: string }[]>(open && can('att.shift_change', 'create') ? '/att/day-templates' : null);
  // HR tạo hộ cho nhân viên không tự gửi được; chỉ áp dụng cho đơn nghỉ.
  const canProxy = can('lvo.leave', 'update');
  const staff = useFetch<EmployeePick[]>(open && canProxy ? '/employees/pick' : null, { status: 'ACTIVE' });
  const type = String(draft.type ?? '');
  const leaveType = type.startsWith('leave:') ? types?.find((t) => `leave:${t.id}` === type) : undefined;
  const day = useFetch<DayDetail>(type === ADJUST && draft.date && me?.employeeId ? `/att/timesheet/day/${me.employeeId}` : null, { date: String(draft.date ?? '') });

  const options: Option[] = [
    ...(types ?? []).filter((t) => t.status === 'ACTIVE').map((t) => ({ value: `leave:${t.id}`, label: t.name, group: 'Nghỉ' })),
    ...(can('att.adjustment', 'create') ? [{ value: ADJUST, label: 'Điều chỉnh chấm công', group: 'Chấm công' }] : []),
    ...(can('att.shift_change', 'create') ? [{ value: CHANGE, label: 'Đổi ca', group: 'Chấm công' }] : []),
    ...(me?.employeeId && can('core.resignation', 'create') ? [{ value: RESIGN, label: 'Xin nghỉ việc', group: 'Nghỉ việc' }] : []),
  ];

  const targetId = draft.employeeId && draft.employeeId !== SELF ? String(draft.employeeId) : undefined;
  const autoApprove = Boolean(targetId && draft.autoApprove);
  const refresh = ['/lvo', '/att', '/home', '/resignations'];
  const done = { refresh, success: autoApprove ? 'Đã tạo và duyệt đơn nghỉ.' : 'Đã gửi đơn, người duyệt sẽ nhận thông báo.', onDone: () => onOpenChange(false) };
  const create = useAction((v: FormValues) => {
    if (leaveType) return api.post('/lvo/leave', toFormData({ ...v, type: undefined, typeId: leaveType.id, employeeId: targetId, autoApprove }));
    if (v.type === RESIGN) return api.post('/resignations', { lastDate: v.lastDate, reason: v.reason });
    if (v.type === ADJUST) return api.post('/att/adjustments', { date: v.date, shiftId: Number(v.shiftId), kind: v.kind, checkIn: v.kind === 'OUT' ? null : v.checkIn, checkOut: v.kind === 'IN' ? null : v.checkOut, reason: v.reason });
    return api.post('/att/shift-changes', { reason: v.reason, days: ((v.dates as string[] | undefined) ?? []).map((date) => ({ date, dayTemplateId: Number(v.dayTemplateId), shiftId: null })) });
  }, done);

  // Tính thử số ngày nghỉ và số dư sau nghỉ mỗi khi đổi loại, ngày hoặc buổi (LVO F02.2).
  const check = useAction((v: FormValues) => api.post<Preview>('/lvo/leave/preview', v), { onDone: (r: Preview) => setComputed(r), onError: () => { setComputed(null); return true; } });
  const leaveReady = Boolean(leaveType && draft.fromDate && draft.toDate);
  useEffect(() => {
    setComputed(null);
    if (open && leaveReady) check.mutate({ typeId: leaveType!.id, fromDate: draft.fromDate, toDate: draft.toDate, firstSession: draft.firstSession ?? 'ALL', lastSession: draft.lastSession ?? 'ALL', employeeId: targetId });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, leaveReady, type, targetId, draft.fromDate, draft.toDate, draft.firstSession, draft.lastSession]);

  const single = draft.fromDate && draft.fromDate === draft.toDate;
  const isLeave = (v: FormValues) => String(v.type ?? '').startsWith('leave:');
  const halfDay = leaveType?.allowHalfDay !== false;
  const people: Option[] = [
    ...(me?.employeeId ? [{ value: SELF, label: 'Chính tôi' }] : []),
    ...(staff.data ?? []).filter((e) => e.id !== me?.employeeId).map((e) => ({ value: String(e.id), label: `${e.fullName} (${e.code})` })),
  ];
  const fields: Field[] = [
    { name: 'type', label: 'Loại đơn', type: 'select', required: true, options, placeholder: 'Chọn loại đơn' },
    { name: 'employeeId', label: 'Người nghỉ', type: 'select', required: true, options: people, placeholder: 'Chọn nhân viên', help: 'Tạo hộ khi nhân viên không tự gửi được, không xét hạn báo trước', when: (v) => isLeave(v) && canProxy },
    { name: 'autoApprove', label: 'Duyệt luôn, không qua quy trình duyệt', type: 'bool', when: (v) => isLeave(v) && Boolean(v.employeeId) && v.employeeId !== SELF },
    { name: 'fromDate', label: 'Từ ngày', type: 'date', required: true, when: isLeave },
    { name: 'toDate', label: 'Đến ngày', type: 'date', required: true, when: isLeave },
    {
      name: 'firstSession',
      label: single ? 'Buổi nghỉ' : 'Buổi ngày đầu',
      type: 'select',
      required: true,
      options: single ? [{ value: 'ALL', label: 'Cả ngày' }, { value: 'AM', label: 'Buổi sáng' }, { value: 'PM', label: 'Buổi chiều' }] : [{ value: 'ALL', label: 'Cả ngày' }, { value: 'PM', label: 'Buổi chiều' }],
      when: (v) => isLeave(v) && halfDay,
    },
    { name: 'lastSession', label: 'Buổi ngày cuối', type: 'select', required: true, options: [{ value: 'ALL', label: 'Cả ngày' }, { value: 'AM', label: 'Buổi sáng' }], when: (v) => isLeave(v) && halfDay && !single },
    { name: 'lastDate', label: 'Ngày nghỉ việc dự kiến', type: 'date', required: true, help: 'Ngày làm việc cuối cùng của bạn', when: (v) => v.type === RESIGN },
    { name: 'date', label: 'Ngày cần điều chỉnh', type: 'date', required: true, when: (v) => v.type === ADJUST },
    {
      name: 'shiftId',
      label: 'Ca',
      type: 'select',
      required: true,
      options: (day.data?.shifts ?? []).map((s) => ({ value: String(s.shiftId), label: `${s.shiftName} ${s.startTime}–${s.endTime}` })),
      placeholder: day.data && !day.data.shifts.length ? 'Ngày này không có ca' : 'Chọn ca',
      when: (v) => v.type === ADJUST && Boolean(v.date),
    },
    { name: 'kind', label: 'Bổ sung', type: 'select', required: true, options: [{ value: 'IN', label: 'Giờ vào' }, { value: 'OUT', label: 'Giờ ra' }, { value: 'BOTH', label: 'Cả giờ vào và ra' }], when: (v) => v.type === ADJUST },
    { name: 'checkIn', label: 'Giờ vào', type: 'time', when: (v) => v.type === ADJUST && v.kind !== 'OUT' },
    { name: 'checkOut', label: 'Giờ ra', type: 'time', when: (v) => v.type === ADJUST && v.kind !== 'IN' },
    { name: 'dates', label: 'Các ngày đổi', type: 'dates', required: true, help: 'Chọn từng ngày, không cần liên tiếp, tối đa 31 ngày', when: (v) => v.type === CHANGE },
    { name: 'dayTemplateId', label: 'Mẫu khung giờ mới', type: 'select', required: true, options: (templates.data ?? []).filter((t) => t.status === 'ACTIVE').map((t) => ({ value: String(t.id), label: t.name })), when: (v) => v.type === CHANGE },
    { name: 'reason', label: 'Lý do', type: 'textarea', required: true, when: (v) => Boolean(v.type) },
    {
      name: 'files',
      label: leaveType?.requireAttachment ? 'Đính kèm (bắt buộc)' : 'Đính kèm',
      type: 'files',
      accept: 'image/jpeg,image/png,application/pdf',
      help: 'JPG, PNG, PDF. Tối đa 3 file, mỗi file 5 MB.',
      when: isLeave,
    },
  ];

  const note = leaveType?.description ?? NOTES[type];
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Tạo đơn từ"
      submitLabel="Gửi đơn"
      busy={create.isPending}
      initial={{ type: initialType, employeeId: me?.employeeId ? SELF : undefined, lastDate: todayText(), fromDate: todayText(), toDate: todayText(), date: todayText(), firstSession: 'ALL', lastSession: 'ALL', kind: 'BOTH', dates: [] }}
      onChange={setDraft}
      fields={fields}
      onSubmit={(v) => create.mutate(v)}
    >
      {note ? <p className="tone-good rounded-lg px-3 py-2 text-sm">{note}</p> : null}
      {leaveType && computed ? (
        <p className="bg-muted rounded-lg px-3 py-2 text-sm">
          Số ngày nghỉ: <b className="num">{fmtNumber(computed.total, 1)}</b>. Số dư phép sau khi nghỉ: <b className="num">{fmtNumber(computed.afterLeave, 1)}</b> ngày.
          {autoApprove ? null : <span className="text-muted-foreground block">Người duyệt: {computed.approvers.join(', sau đó ')}</span>}
        </p>
      ) : null}
      {leaveType && leaveReady && !targetId ? <TeamAbsenceHint from={String(draft.fromDate)} to={String(draft.toDate)} excludeId={me?.employeeId} /> : null}
    </FormDialog>
  );
}
