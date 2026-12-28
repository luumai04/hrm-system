import { t } from '../../../../shared/i18n/index.ts';
import { has, type CoreApi } from '../../../core/index.ts';
import { requestRow, type RequestGroupStrategy } from '../../models/request-center.ts';

// Đơn đề xuất (CORE). Tên hiển thị là tên loại đơn, service danh sách điền.
export function createProposalRequests(lists: CoreApi['requestLists']): RequestGroupStrategy {
  return {
    group: 'PROPOSAL',
    async list(actor) {
      if (!has(actor, 'core.proposal')) return [];
      return (await lists.proposals(actor, {})).map(({ request: r, employeeName }) =>
        requestRow('proposal', r, { code: r.code, title: t('Đơn đề xuất'), employeeName, dates: [], when: r.title, reason: r.reason }),
      );
    },
  };
}
