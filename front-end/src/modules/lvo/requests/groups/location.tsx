import { toast } from 'sonner';
import { t } from '@i18n';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { shiftDate, todayText } from '@/lib/format';
import { useTeamPeople } from '../form/SchemaForm';
import { StaffingImpact } from '../StaffingImpact';
import { Section } from './section';
import { typeIn, typeOption, type CreateContext, type CreateForm, type DetailProps, type RequestGroup, type Selection, byBinding } from './types';

// Địa điểm làm việc: Onsite là đi làm ở nơi khác, không phải vắng mặt (chủ dự án chốt 13/12/2026).
function Detail({ item, showImpact, children }: DetailProps) {
  return children({
    cancelNeedsReason: true,
    after: showImpact ? (
      <Section title={t('Người còn làm nếu duyệt')}>
        <StaffingImpact kind="onsite" id={item.id} />
      </Section>
    ) : null,
  });
}

function useCreate({ draft, types }: CreateContext): CreateForm {
  const { can } = useAuth();
  const requestType = typeIn(types, draft);
  const onsite = requestType?.base === 'onsite' && requestType.form && can('lvo.onsite', 'create') ? requestType : null;
  const canTeam = can('lvo.onsite', 'approve');
  const team = useTeamPeople(Boolean(onsite && canTeam));
  let selected: Selection | null = null;
  if (onsite?.form) {
    const members = onsite.binding?.memberIds;
    selected = {
      // Chỉ người duyệt được chọn nhân viên trong Team đi cùng; người khác không thấy trường này.
      form: canTeam ? onsite.form : { ...onsite.form, fields: onsite.form.fields.filter((f) => f.key !== members) },
      lookups: members ? { peopleOf: { [members]: team } } : undefined,
      note: onsite.description,
      // Onsite đi từ ngày mai (phải tạo trước ít nhất một ngày), loại Onsite khách hàng.
      defaults: byBinding(onsite.binding, { period: { from: shiftDate(todayText(), 1), to: shiftDate(todayText(), 1) }, kind: 'CUSTOMER' }),
      success: t('Đã gửi đơn công tác.'),
      // Người vướng lịch bị loại riêng, đơn vẫn tạo cho người còn lại: báo rõ ai bị loại và vì sao.
      submit: async (answers: Record<string, unknown>) => {
        const result = await api.post<{ skipped: { employeeId: number; name: string; reason: string }[] }>('/lvo/onsite', { requestTypeId: onsite.id, answers });
        for (const s of result.skipped) toast.warning(t('Không thêm {name}: {reason}', { name: s.name, reason: s.reason }), { duration: 10000 });
        return result;
      },
    };
  }
  return {
    options: types.filter((item) => item.base === 'onsite' && can('lvo.onsite', 'create')).map(typeOption),
    fields: [],
    selected,
  };
}

export const locationGroup: RequestGroup = { label: t('Địa điểm làm việc'), kinds: ['onsite'], Detail, useCreate };
