import { t } from '../../../shared/i18n/index.ts';
import type { Notice } from '../../../shared/notifier.ts';
import type { CoreApi } from '../../core/index.ts';

export const NOTICE_RESULT = 'NTF-ATT-02';

// Báo người duyệt cấp đầu theo quy trình duyệt đã thiết lập (core/approval.ts).
export async function newRequestNotice(core: CoreApi, employeeId: number, title: string) {
  const employee = await core.employee(employeeId);
  return (): Notice => ({ code: 'NTF-ATT-01', title, body: t('{fullName} vừa gửi yêu cầu.', { fullName: employee?.fullName }), link: '/don-tu', email: true });
}

export const resultNotice = (title: string, approved: boolean, reason?: string | null) => (): Notice => ({
  code: NOTICE_RESULT,
  title: `${t(title)} ${approved ? t('được duyệt') : t('bị từ chối')}`,
  body: reason,
  link: '/don-tu',
});
