import { t } from '@i18n';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { typeIn, typeOption, type CreateContext, type CreateForm, type DetailProps, type RequestGroup } from './types';

// Đơn đề xuất: chỉ duyệt, không tác động gì sau đó. Số tiền, file là trường của loại đơn.
const PROPOSAL = 'proposal';
const NOTE = t('Đơn đi qua các cấp của quy trình duyệt. Từ 20 triệu đồng có thể cần thêm cấp duyệt.');

function Detail({ children }: DetailProps) {
  return children({ cancelNeedsReason: false, whenLabel: t('Tiêu đề'), reasonLabel: t('Nội dung') });
}

function useCreate({ draft, types }: CreateContext): CreateForm {
  const { me, can } = useAuth();
  const creatable = Boolean(me?.employeeId) && can('core.proposal', 'create');
  const mine = types.filter((item) => item.base === PROPOSAL && creatable);
  const requestType = typeIn(mine, draft);
  return {
    options: mine.map(typeOption),
    fields: [],
    selected: requestType?.form ? { form: requestType.form, note: requestType.description ?? NOTE, submit: (answers: Record<string, unknown>) => api.post('/proposals', { requestTypeId: requestType.id, answers }) } : null,
  };
}

export const proposalGroup: RequestGroup = { label: t('Đơn đề xuất'), kinds: [PROPOSAL], Detail, useCreate };
