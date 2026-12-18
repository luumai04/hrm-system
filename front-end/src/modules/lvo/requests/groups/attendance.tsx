import type { Field, FormValues, Option } from '@/components/data/form';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { todayText } from '@/lib/format';
import { useFetch } from '@/lib/hooks';
import type { DayDetail } from '@/modules/att/shared';
import { answerOf } from '../form/create-form';
import { StaffingImpact } from '../StaffingImpact';
import { Section } from './section';
import { typeIn, typeOption, type CreateContext, type CreateForm, type DetailProps, type RequestGroup, type Selection } from './types';

// Đơn sửa công: điều chỉnh chấm công, đổi ca, OT, đi muộn về sớm.
const ADJUST = 'adjustment';
const CHANGE = 'shift-change';
const LATE_EARLY = 'late-early';
const NOTES: Record<string, string> = {
  [ADJUST]: 'Bổ sung giờ vào / ra khi quên chấm công hoặc máy chấm lỗi. Được duyệt thì công ngày đó tính lại.',
  [CHANGE]: 'Đổi sang mẫu khung giờ khác cho các ngày đã có lịch. Được duyệt thì lịch mới thay lịch cũ.',
  [LATE_EARLY]: 'Báo trước hoặc sau khi đi muộn, về sớm. Được duyệt thì số phút đăng ký không bị tính muộn / sớm, không trừ công; muộn hơn số phút đăng ký thì phần dư vẫn tính.',
};

function Detail({ item, showImpact, children }: DetailProps) {
  return children({
    cancelNeedsReason: false,
    after:
      showImpact && item.kind === CHANGE ? (
        <Section title="Người còn làm nếu duyệt">
          <StaffingImpact kind={CHANGE} id={item.id} />
        </Section>
      ) : null,
  });
}

function useCreate({ open, draft, types }: CreateContext): CreateForm {
  const { me, can } = useAuth();
  const templates = useFetch<{ id: number; name: string; status: string }[]>(open && can('att.shift_change', 'create') ? '/att/day-templates' : null);
  const creatable: Record<string, boolean> = { [ADJUST]: can('att.adjustment', 'create'), [CHANGE]: can('att.shift_change', 'create'), [LATE_EARLY]: can('att.late_early', 'create'), ot: can('att.ot', 'create') };

  const requestType = typeIn(types, draft);
  const base = requestType && creatable[requestType.base] ? requestType.base : '';
  const baseOf = (v: FormValues) => typeIn(types, v)?.base;
  // Đi muộn, về sớm dùng form HR dựng: ô Ca chỉ liệt kê ca theo lịch của ngày đã chọn ở trường gắn tham số Ngày.
  const lateEarly = requestType?.base === LATE_EARLY && base === LATE_EARLY ? requestType : null;
  const lateDate = lateEarly?.binding?.date ? String(answerOf(draft, lateEarly.binding.date) ?? '') : '';
  const pickedDate = base === LATE_EARLY ? lateDate : String(draft.date ?? '');
  const day = useFetch<DayDetail>((base === ADJUST || base === LATE_EARLY) && pickedDate && me?.employeeId ? `/att/timesheet/day/${me.employeeId}` : null, { date: pickedDate });
  // Điều chỉnh công chọn ca đã có kết quả chấm; đi muộn, về sớm chọn ca theo lịch, kể cả ngày chưa tới.
  const scheduled: Option[] = (day.data?.scheduled ?? []).map((s) => ({ value: String(s.id), label: `${s.name} ${s.startTime}–${s.endTime}` }));
  const shifts: Option[] = (day.data?.shifts ?? []).map((s) => ({ value: String(s.shiftId), label: `${s.shiftName} ${s.startTime}–${s.endTime}` }));
  const hasShift = (v: FormValues) => baseOf(v) === ADJUST;
  const fields: Field[] = [
    { name: 'date', label: 'Ngày cần điều chỉnh', type: 'date', required: true, when: hasShift },
    { name: 'shiftId', label: 'Ca', type: 'select', required: true, options: shifts, placeholder: day.data && !shifts.length ? 'Ngày này không có ca' : 'Chọn ca', when: (v) => hasShift(v) && Boolean(v.date) },
    { name: 'kind', label: 'Bổ sung', type: 'select', required: true, options: [{ value: 'IN', label: 'Giờ vào' }, { value: 'OUT', label: 'Giờ ra' }, { value: 'BOTH', label: 'Cả giờ vào và ra' }], when: (v) => baseOf(v) === ADJUST },
    { name: 'checkIn', label: 'Giờ vào', type: 'time', when: (v) => baseOf(v) === ADJUST && v.kind !== 'OUT' },
    { name: 'checkOut', label: 'Giờ ra', type: 'time', when: (v) => baseOf(v) === ADJUST && v.kind !== 'IN' },
    { name: 'dates', label: 'Các ngày đổi', type: 'dates', required: true, help: 'Chọn từng ngày, không cần liên tiếp, tối đa 31 ngày', when: (v) => baseOf(v) === CHANGE },
    { name: 'dayTemplateId', label: 'Mẫu khung giờ mới', type: 'select', required: true, options: (templates.data ?? []).filter((t) => t.status === 'ACTIVE').map((t) => ({ value: String(t.id), label: t.name })), when: (v) => baseOf(v) === CHANGE },
  ];

  const submit = (v: FormValues, extra: Record<string, unknown>) => {
    const requestTypeId = requestType!.id;
    if (base === ADJUST) return api.post('/att/adjustments', { requestTypeId, date: v.date, shiftId: Number(v.shiftId), kind: v.kind, checkIn: v.kind === 'OUT' ? null : v.checkIn, checkOut: v.kind === 'IN' ? null : v.checkOut, reason: v.reason, extra });
    return api.post('/att/shift-changes', { requestTypeId, reason: v.reason, days: ((v.dates as string[] | undefined) ?? []).map((date) => ({ date, dayTemplateId: Number(v.dayTemplateId), shiftId: null })), extra });
  };
  let selected: Selection | null = null;
  if (base === 'ot') selected = { redirect: `/don-tu/ot?tao=${requestType!.id}` };
  else if (lateEarly?.form)
    selected = {
      form: lateEarly.form,
      note: lateEarly.description ?? NOTES[LATE_EARLY],
      lookups: { shifts: scheduled, shiftHint: !lateDate ? 'Chọn ngày trước' : day.data && !scheduled.length ? 'Ngày này không có ca' : undefined },
      submit: (answers: Record<string, unknown>) => api.post('/att/late-early', { requestTypeId: lateEarly.id, answers }),
    };
  else if (base) selected = { base, layout: requestType!.fields, note: requestType!.description ?? NOTES[base], submit };

  return {
    options: types.filter((t) => creatable[t.base]).map(typeOption),
    // f_date: ô Ngày của form đi muộn, về sớm mặc định hôm nay (ô của form có tiền tố f_).
    initial: { date: todayText(), f_date: todayText(), kind: 'BOTH', dates: [] },
    fields,
    selected,
  };
}

export const attendanceGroup: RequestGroup = { label: 'Đơn sửa công', kinds: ['ot', 'adjustment', 'shift-change', 'late-early'], Detail, useCreate };
