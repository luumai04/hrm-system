import { Plus } from 'lucide-react';
import { lazy, Suspense, useState } from 'react';
import { t } from '@i18n';
import { FilterSelect } from '@/components/data/form';
import { DataBlock, Dash, PageHeader, Panel, StatusBadge } from '@/components/data/page';
import { DataTable } from '@/components/data/table';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fmtDate, shiftDate, todayText } from '@/lib/format';
import { useAction, useCreateDialog, useFetch } from '@/lib/hooks';
import { REQUEST_STATUSES, toOptions } from '@/lib/labels';

interface OtRow {
  request: { id: number; code: string; employeeId: number; date: string; startTime: string; endTime: string; reason: string; status: string; decisionReason: string | null; createdById: number | null };
  employeeName: string;
  actualMinutes: number | null;
}

// Tạo yêu cầu OT dùng form Tạo đơn từ của loại OT; trang này chỉ giữ danh sách.
const CreateRequest = lazy(() => import('@/modules/lvo/requests/CreateRequest').then((m) => ({ default: m.CreateRequest })));
const OT_PRESET = { base: 'ot', params: {} };

const RANGE = { from: shiftDate(todayText(), -90), to: shiftDate(todayText(), 60) };

// ATT F08: yêu cầu làm thêm giờ, một mục riêng trong module Đơn từ.
export function OtPage() {
  const { me, can } = useAuth();
  const canTeam = can('att.ot', 'approve');
  const [creating, setCreating] = useCreateDialog();
  const [owner, setOwner] = useState(canTeam ? '' : 'mine');
  const [status, setStatus] = useState('');
  const query = useFetch<OtRow[]>('/att/ot', RANGE);
  const refresh = ['/att', '/home'];
  const cancel = useAction((id: number) => api.post(`/att/ot/${id}/cancel`), { refresh, success: t('Đã hủy yêu cầu.') });
  const visible = (rows: OtRow[]) =>
    rows.filter((r) => (owner === 'mine' ? r.request.employeeId === me?.employeeId : owner === 'team' ? r.request.employeeId !== me?.employeeId : true) && (!status || r.request.status === status));
  return (
    <>
      <PageHeader title={t('Làm thêm giờ')} note={t('Làm thêm giờ 90 ngày gần đây và 60 ngày tới.')} actions={me?.employeeId || canTeam ? <Button onClick={() => setCreating(true)}><Plus />{t('Tạo đơn làm thêm giờ')}</Button> : null} />
      <div className="mb-3 flex flex-wrap gap-2">
        {canTeam ? <FilterSelect value={owner} onChange={setOwner} options={[{ value: 'mine', label: t('Của tôi@@lọc') }, { value: 'team', label: t('Của nhân viên') }]} placeholder={t('Tất cả')} /> : null}
        <FilterSelect value={status} onChange={setStatus} options={toOptions(REQUEST_STATUSES)} placeholder={t('Mọi trạng thái')} />
      </div>
      <Panel>
        <DataBlock query={query}>
          {(rows) => (
            <DataTable
              rows={visible(rows)}
              rowKey={(r) => r.request.id}
              empty={t('Chưa có đơn làm thêm giờ phù hợp.')}
              columns={[
                { header: t('Ngày'), cell: (r) => <span className="num">{fmtDate(r.request.date)}</span> },
                { header: t('Nhân viên'), cell: (r) => r.employeeName, primary: true },
                { header: t('Giờ đăng ký'), cell: (r) => <span className="num">{r.request.startTime}–{r.request.endTime}</span> },
                { header: t('Thực tế'), cell: (r) => (r.actualMinutes === null ? <Dash /> : t('{actualMinutes} phút', { actualMinutes: r.actualMinutes })), align: 'right' },
                { header: t('Trạng thái'), cell: (r) => <StatusBadge code={r.request.status} /> },
                { header: t('Ghi chú'), wrap: true, cell: (r) => r.request.decisionReason ?? r.request.reason },
              ]}
              // Người tạo yêu cầu mới hủy được (quản lý tạo cho nhân viên thì quản lý hủy).
              actions={(r) => (r.request.createdById === me?.employeeId && ['PENDING', 'APPROVED'].includes(r.request.status) ? <Button size="sm" variant="ghost" onClick={() => cancel.mutate(r.request.id)}>{t('Hủy')}</Button> : null)}
            />
          )}
        </DataBlock>
      </Panel>
      {creating ? (
        <Suspense fallback={null}>
          <CreateRequest open title={t('Tạo đơn làm thêm giờ')} preset={OT_PRESET} onOpenChange={setCreating} />
        </Suspense>
      ) : null}
    </>
  );
}
