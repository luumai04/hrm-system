import { UserMinus } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { todayText } from '@/lib/format';
import { ProfileChanges } from '@/modules/core/ProfileRequests';
import { Section } from './section';
import { typeIn, typeOption, type CreateContext, type CreateForm, type DetailProps, type RequestGroup } from './types';

// Đơn nhân sự: xin nghỉ việc, cập nhật hồ sơ. Đơn cập nhật hồ sơ tạo ở trang hồ sơ.
const RESIGN = 'resignation';
const RESIGN_NOTE = 'Đơn đi qua các cấp của quy trình duyệt. Duyệt xong HR hoàn tất thủ tục nghỉ việc; trong thời gian đó bạn vẫn làm việc bình thường.';

function Detail({ item, actsAsHr, children }: DetailProps) {
  const navigate = useNavigate();
  const profile = item.kind === 'profile';
  return children({
    cancelNeedsReason: !profile,
    whenLabel: profile ? 'Nội dung' : undefined,
    reasonLabel: profile ? 'Ghi chú' : undefined,
    actions: item.kind === RESIGN && item.status === 'APPROVED' && actsAsHr ? <Button onClick={() => navigate(`/nhan-vien/${item.employeeId}?nghi-viec=1`)}><UserMinus />Cho nghỉ việc</Button> : null,
    before: item.profile ? (
      <Section title="Thông tin đề nghị thay đổi">
        <ProfileChanges request={{ ...item.profile, note: null }} />
      </Section>
    ) : null,
  });
}

function useCreate({ draft, types }: CreateContext): CreateForm {
  const { me, can } = useAuth();
  const creatable = Boolean(me?.employeeId) && can('core.resignation', 'create');
  const mine = types.filter((t) => t.base === RESIGN && creatable);
  const requestType = typeIn(mine, draft);
  return {
    options: mine.map(typeOption),
    // Ngày nghỉ việc dự kiến mặc định là hôm nay (ô của form có tiền tố f_).
    initial: { f_lastDate: todayText() },
    fields: [],
    selected: requestType?.form ? { form: requestType.form, note: requestType.description ?? RESIGN_NOTE, submit: (answers: Record<string, unknown>) => api.post('/resignations', { requestTypeId: requestType.id, answers }) } : null,
  };
}

export const hrGroup: RequestGroup = { label: 'Đơn nhân sự', kinds: [RESIGN, 'profile'], Detail, useCreate };
