import { t } from '@i18n';
import type { Option } from '@/components/data/form';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { todayText } from '@/lib/format';
import { useFetch } from '@/lib/hooks';
import type { DayDetail } from '@/modules/att/shared';
import { answerOf } from '../form/create-form';
import { useTeamPeople } from '../form/SchemaForm';
import { StaffingImpact } from '../StaffingImpact';
import { Section } from './section';
import { typeIn, typeOption, type CreateContext, type CreateForm, type DetailProps, type RequestGroup, type Selection, byBinding } from './types';

// Đơn sửa công: điều chỉnh chấm công, đổi ca, OT, đi muộn về sớm.
const ADJUST = 'adjustment';
const CHANGE = 'shift-change';
const LATE_EARLY = 'late-early';
const NOTES: Record<string, string> = {
  [ADJUST]: t('Bổ sung giờ vào / ra khi quên chấm công hoặc máy chấm lỗi. Được duyệt thì công ngày đó tính lại.'),
  [CHANGE]: t('Đổi sang mẫu ca trong ngày khác cho các ngày đã có lịch. Được duyệt thì lịch mới thay lịch cũ.'),
  [LATE_EARLY]: t('Báo trước hoặc sau khi đi muộn, về sớm. Được duyệt thì số phút đăng ký không bị tính muộn / sớm, không trừ công; muộn hơn số phút đăng ký thì phần dư vẫn tính.'),
};

function Detail({ item, showImpact, children }: DetailProps) {
  return children({
    // Hủy đơn điều chỉnh đã duyệt phải ghi lý do vì công đã tính theo đơn.
    cancelNeedsReason: item.kind === ADJUST && item.status === 'APPROVED',
    after:
      showImpact && item.kind === CHANGE ? (
        <Section title={t('Người còn làm nếu duyệt')}>
          <StaffingImpact kind={CHANGE} id={item.id} />
        </Section>
      ) : null,
  });
}

function useCreate({ draft, types }: CreateContext): CreateForm {
  const { me, can } = useAuth();
  const creatable: Record<string, boolean> = { [ADJUST]: can('att.adjustment', 'create'), [CHANGE]: can('att.shift_change', 'create'), [LATE_EARLY]: can('att.late_early', 'create'), ot: can('att.ot', 'create') };

  const canTeam = can('att.ot', 'approve');
  const requestType = typeIn(types, draft);
  const base = requestType && creatable[requestType.base] ? requestType.base : '';
  const designed = requestType && base && requestType.form ? requestType : null;
  // Ô Ca chỉ liệt kê ca của ngày đã chọn ở trường gắn tham số Ngày.
  const byDay = base === LATE_EARLY || base === ADJUST;
  const pickedDate = designed?.binding?.date ? String(answerOf(draft, designed.binding.date) ?? '') : '';
  const day = useFetch<DayDetail>(designed && byDay && pickedDate && me?.employeeId ? `/att/timesheet/day/${me.employeeId}` : null, { date: pickedDate });
  // Điều chỉnh công chọn ca đã có kết quả chấm; đi muộn, về sớm chọn ca theo lịch, kể cả ngày chưa tới.
  const shifts: Option[] =
    base === LATE_EARLY
      ? (day.data?.scheduled ?? []).map((s) => ({ value: String(s.id), label: `${s.name} ${s.startTime}–${s.endTime}` }))
      : (day.data?.shifts ?? []).map((s) => ({ value: String(s.shiftId), label: `${s.shiftName} ${s.startTime}–${s.endTime}` }));
  const ENDPOINT: Record<string, string> = { [ADJUST]: '/att/adjustments', [CHANGE]: '/att/shift-changes', [LATE_EARLY]: '/att/late-early', ot: '/att/ot' };

  const teamKey = base === 'ot' && canTeam ? designed?.binding?.employeeIds : undefined;
  const team = useTeamPeople(Boolean(teamKey));

  // Chỉ người duyệt được tạo OT cho nhân viên trong Team; ô Làm bù cho ngày chỉ hiện khi loại đơn hoặc công ty bật làm bù.
  const makeup = designed?.effectConfig?.makeup ? designed.effectConfig.makeup === 'ON' : Boolean(me?.punch.otMakeup);
  const hiddenKeys = base === 'ot' ? [!canTeam && designed?.binding?.employeeIds, !makeup && designed?.binding?.makeupDate].filter(Boolean) : [];

  let selected: Selection | null = null;
  if (designed?.form)
    selected = {
      form: hiddenKeys.length ? { ...designed.form, fields: designed.form.fields.filter((f) => !hiddenKeys.includes(f.key)) } : designed.form,
      note: designed.description ?? NOTES[base],
      // Ngày mặc định hôm nay, các ngày đổi bắt đầu rỗng.
      defaults: byBinding(designed.binding, { date: todayText(), dates: [] }),
      lookups: byDay ? { shifts, shiftHint: !pickedDate ? t('Chọn ngày trước') : day.data && !shifts.length ? t('Ngày này không có ca') : undefined } : teamKey ? { peopleOf: { [teamKey]: team } } : undefined,
      submit: (answers: Record<string, unknown>) => api.post(ENDPOINT[base]!, { requestTypeId: designed.id, answers }),
    };

  return {
    options: types.filter((item) => creatable[item.base]).map(typeOption),
    fields: [],
    selected,
  };
}

export const attendanceGroup: RequestGroup = { label: t('Đơn chấm công'), kinds: ['ot', 'adjustment', 'shift-change', 'late-early'], Detail, useCreate };
