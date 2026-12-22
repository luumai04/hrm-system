import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { shiftDate, todayText } from '@/lib/format';
import { StaffingImpact } from '../StaffingImpact';
import { Section } from './section';
import { typeIn, typeOption, type CreateContext, type CreateForm, type DetailProps, type RequestGroup, type Selection } from './types';

// Địa điểm làm việc: Onsite là đi làm ở nơi khác, không phải vắng mặt (chủ dự án chốt 13/12/2026).
function Detail({ item, showImpact, children }: DetailProps) {
  return children({
    cancelNeedsReason: true,
    after: showImpact ? (
      <Section title="Người còn làm nếu duyệt">
        <StaffingImpact kind="onsite" id={item.id} />
      </Section>
    ) : null,
  });
}

function useCreate({ draft, types }: CreateContext): CreateForm {
  const { can } = useAuth();
  const requestType = typeIn(types, draft);
  const onsite = requestType?.base === 'onsite' && requestType.form && can('lvo.onsite', 'create') ? requestType : null;
  let selected: Selection | null = null;
  if (onsite?.form) {
    const members = onsite.binding?.memberIds;
    selected = {
      // Chỉ người duyệt được chọn nhân viên trong Team đi cùng; người khác không thấy trường này.
      form: can('lvo.onsite', 'approve') ? onsite.form : { ...onsite.form, fields: onsite.form.fields.filter((f) => f.key !== members) },
      note: onsite.description,
      success: 'Đã gửi yêu cầu Onsite.',
      submit: (answers: Record<string, unknown>) => api.post('/lvo/onsite', { requestTypeId: onsite.id, answers }),
    };
  }
  return {
    options: types.filter((t) => t.base === 'onsite' && can('lvo.onsite', 'create')).map(typeOption),
    // f_period, f_kind là ô của form mặc định: Onsite đi từ ngày mai (phải tạo trước ít nhất một ngày), loại Onsite khách hàng.
    initial: { f_period: { from: shiftDate(todayText(), 1), to: shiftDate(todayText(), 1) }, f_kind: 'CUSTOMER' },
    fields: [],
    selected,
  };
}

export const locationGroup: RequestGroup = { label: 'Địa điểm làm việc', kinds: ['onsite'], Detail, useCreate };
