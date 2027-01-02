import { t } from '@i18n';
import { StatusBadge } from '@/components/data/page';
import { todayText } from '@/lib/format';

// Hồ sơ tạo từ ứng viên đã nhận việc có trước ngày vào làm vài tuần (chốt 28/12/2026).
// unusualOnly: trên thẻ, Đang làm việc là bình thường nên không gắn tag.
export function EmployeeStatus({ status, joinDate, unusualOnly }: { status: string; joinDate?: string; unusualOnly?: boolean }) {
  const waiting = status === 'ACTIVE' && joinDate && joinDate > todayText();
  if (unusualOnly && status === 'ACTIVE' && !waiting) return null;
  return waiting ? <StatusBadge tone="info" label={t('Chờ nhận việc')} /> : <StatusBadge code={status} />;
}
