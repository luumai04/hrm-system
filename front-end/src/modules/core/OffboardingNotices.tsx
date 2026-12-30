import { useState, type ReactNode } from 'react';
import { t } from '@i18n';
import { ConfirmDialog, ReasonDialog } from '@/components/data/form';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';
import { fmtDate, fmtNumber } from '@/lib/format';
import { useAction, useFetch } from '@/lib/hooks';

interface Summary {
  required: number | null;
  given: number;
  short: boolean;
  leaveLeft: number;
}

const leaveText = (days: number) => (days < 0 ? t('Đã nghỉ quá {n} ngày phép', { n: fmtNumber(-days, 1) }) : t('{n} ngày phép chưa nghỉ cần thanh toán', { n: fmtNumber(days, 1) }));

// HR xem trước khi xác nhận nghỉ việc: báo trước đủ ngày chưa, còn bao nhiêu ngày phép phải thanh toán.
export function ResignationSummary({ employeeId, date }: { employeeId: number; date?: string }) {
  const { data } = useFetch<Summary>(date ? `/employees/${employeeId}/resignation-summary` : null, { date });
  if (!data) return null;
  return (
    <div className={`${data.short ? 'tone-warn' : 'tone-info'} space-y-1 rounded-lg px-3 py-2 text-sm`}>
      {data.short ? <p>{t('Mới báo trước {given} ngày, luật yêu cầu ít nhất {required} ngày với hợp đồng này.', { given: data.given, required: data.required ?? 0 })}</p> : null}
      <p>{leaveText(data.leaveLeft)}</p>
    </div>
  );
}

export function LeaveLeft({ employeeId, date }: { employeeId: number; date: string }) {
  const { data } = useFetch<Summary>(`/employees/${employeeId}/resignation-summary`, { date });
  return data ? leaveText(data.leaveLeft) : null;
}

interface Props {
  employee: { id: number; status: string; resignDate?: string | null; leaveFrom?: string | null; leaveTo?: string | null; retentionExpired?: boolean | null };
}

function Notice({ children, action, onClick }: { children: ReactNode; action: string; onClick: () => void }) {
  return (
    <div className="tone-info mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg px-4 py-3">
      <p>{children}</p>
      <Button size="sm" variant="outline" onClick={onClick}>{action}</Button>
    </div>
  );
}

// Lịch nghỉ việc, tạm nghỉ đã hẹn và hồ sơ quá thời hạn lưu, kèm thao tác tương ứng của HR.
export function OffboardingNotices({ employee }: Props) {
  const [dialog, setDialog] = useState<'resign' | 'suspend' | 'resume' | 'anonymize' | null>(null);
  const close = () => setDialog(null);
  const refresh = ['/employees', '/accounts'];
  const change = useAction((body: { action: string; reason: string }) => api.post(`/employees/${employee.id}/status`, body), { refresh, success: t('Đã đổi trạng thái.'), onDone: close });
  const anonymize = useAction(() => api.post(`/employees/${employee.id}/anonymize`), { refresh, success: t('Đã ẩn danh hồ sơ.'), onDone: close });
  const reason = (name: 'resign' | 'suspend' | 'resume', title: string, action: string) => (
    <ReasonDialog open={dialog === name} onOpenChange={close} title={title} busy={change.isPending} onSubmit={(text) => change.mutate({ action, reason: text })} />
  );
  return (
    <>
      {employee.status !== 'RESIGNED' && employee.resignDate ? <Notice action={t('Hủy nghỉ việc')} onClick={() => setDialog('resign')}>{t('Ngày làm việc cuối cùng: {date}.', { date: fmtDate(employee.resignDate) })}</Notice> : null}
      {employee.leaveFrom && employee.status === 'ACTIVE' ? (
        <Notice action={t('Hủy lịch tạm nghỉ')} onClick={() => setDialog('suspend')}>{t('Tạm nghỉ từ {from} đến {to}.', { from: fmtDate(employee.leaveFrom), to: fmtDate(employee.leaveTo) })}</Notice>
      ) : null}
      {employee.leaveFrom && employee.status === 'ON_LEAVE' ? (
        <Notice action={t('Đi làm lại')} onClick={() => setDialog('resume')}>{t('Tạm nghỉ từ {from} đến {to}.', { from: fmtDate(employee.leaveFrom), to: fmtDate(employee.leaveTo) })}</Notice>
      ) : null}
      {employee.retentionExpired ? <Notice action={t('Ẩn danh hồ sơ')} onClick={() => setDialog('anonymize')}>{t('Hồ sơ đã hết thời hạn lưu sau khi nghỉ việc.')}</Notice> : null}
      {reason('resign', t('Hủy nghỉ việc'), 'CANCEL_RESIGN')}
      {reason('suspend', t('Hủy lịch tạm nghỉ'), 'CANCEL_SUSPEND')}
      {reason('resume', t('Đi làm lại'), 'RESUME')}
      <ConfirmDialog
        open={dialog === 'anonymize'}
        onOpenChange={close}
        title={t('Ẩn danh hồ sơ')}
        description={t('Xóa họ tên, giấy tờ, liên hệ, ảnh, bản scan hợp đồng và lý do các đơn của người này. Giờ công, ngày nghỉ vẫn giữ theo mã nhân viên. Không khôi phục được.')}
        confirmLabel={t('Ẩn danh hồ sơ')}
        danger
        busy={anonymize.isPending}
        onConfirm={() => anonymize.mutate()}
      />
    </>
  );
}
