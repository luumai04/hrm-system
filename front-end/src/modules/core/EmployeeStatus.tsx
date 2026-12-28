import { t } from '@i18n';
import { StatusBadge } from '@/components/data/page';
import { todayText } from '@/lib/format';

// Hồ sơ tạo từ ứng viên đã nhận việc có trước ngày vào làm vài tuần (chốt 28/12/2026).
export function EmployeeStatus({ status, joinDate }: { status: string; joinDate?: string }) {
  return status === 'ACTIVE' && joinDate && joinDate > todayText() ? <StatusBadge tone="info" label={t('Chờ nhận việc')} /> : <StatusBadge code={status} />;
}
