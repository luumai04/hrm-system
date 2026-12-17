import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { typeIn, typeOption, type CreateContext, type CreateForm, type DetailProps, type RequestGroup } from './types';

// Đơn đề xuất: chỉ duyệt, không tác động gì sau đó. Số tiền, file là trường của loại đơn.
const PROPOSAL = 'proposal';
const NOTE = 'Đơn đi qua các cấp của quy trình duyệt. Từ 20 triệu đồng có thể cần thêm cấp duyệt.';

function Detail({ children }: DetailProps) {
  return children({ cancelNeedsReason: false, whenLabel: 'Tiêu đề', reasonLabel: 'Nội dung' });
}

function useCreate({ draft, types }: CreateContext): CreateForm {
  const { me, can } = useAuth();
  const creatable = Boolean(me?.employeeId) && can('core.proposal', 'create');
  const mine = types.filter((t) => t.base === PROPOSAL && creatable);
  const requestType = typeIn(mine, draft);
  return {
    options: mine.map(typeOption),
    fields: [{ name: 'title', label: 'Tiêu đề', required: true, full: true, when: (v) => typeIn(mine, v)?.base === PROPOSAL }],
    selected: requestType
      ? {
          base: PROPOSAL,
          layout: requestType.fields,
          reasonLabel: 'Nội dung',
          note: requestType.description ?? NOTE,
          submit: (v, extra) => api.post('/proposals', { requestTypeId: requestType.id, title: v.title, reason: v.reason, extra }),
        }
      : null,
  };
}

export const proposalGroup: RequestGroup = { label: 'Đơn đề xuất', kinds: [PROPOSAL], Detail, useCreate };
