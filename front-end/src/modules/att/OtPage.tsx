import { Plus } from 'lucide-react';
import { useState } from 'react';
import { FilterSelect, FormDialog, type FormValues } from '@/components/data/form';
import { DataBlock, Dash, PageHeader, Panel, StatusBadge } from '@/components/data/page';
import { DataTable } from '@/components/data/table';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fmtDate, shiftDate, todayText } from '@/lib/format';
import { useAction, useCreateDialog, useEmployeeOptions, useFetch } from '@/lib/hooks';
import { useRequestTypeField } from '@/lib/request-fields';
import { REQUEST_STATUSES, toOptions } from '@/lib/labels';

interface OtRow {
  request: { id: number; code: string; employeeId: number; date: string; startTime: string; endTime: string; reason: string; status: string; decisionReason: string | null; createdById: number | null };
  employeeName: string;
  actualMinutes: number | null;
}

const RANGE = { from: shiftDate(todayText(), -90), to: shiftDate(todayText(), 60) };

// ATT F08: yêu cầu làm thêm giờ, một mục riêng trong module Đơn từ.
export function OtPage() {
  const { me, can } = useAuth();
  const canTeam = can('att.ot', 'approve');
  const [creating, setCreating, preset] = useCreateDialog();
  const [owner, setOwner] = useState(canTeam ? '' : 'mine');
  const [status, setStatus] = useState('');
  const query = useFetch<OtRow[]>('/att/ot', RANGE);
  const team = useEmployeeOptions();
  const refresh = ['/att', '/home'];
  const cancel = useAction((id: number) => api.post(`/att/ot/${id}/cancel`), { refresh, success: 'Đã hủy yêu cầu.' });
  const kinds = useRequestTypeField('ot', can('att.ot', 'create'));
  const send = async (v: FormValues) => {
    const { values, extra } = await kinds.split(v);
    return api.post('/att/ot', { ...values, extra, requestTypeId: kinds.toId(values.requestTypeId), employeeIds: (values.employeeIds as string[] | undefined)?.map(Number) });
  };
  const create = useAction(send, { refresh, success: 'Đã gửi yêu cầu OT.', onDone: () => setCreating(false) });
  const visible = (rows: OtRow[]) =>
    rows.filter((r) => (owner === 'mine' ? r.request.employeeId === me?.employeeId : owner === 'team' ? r.request.employeeId !== me?.employeeId : true) && (!status || r.request.status === status));
  return (
    <>
      <PageHeader title="OT" note="Làm thêm giờ 90 ngày gần đây và 60 ngày tới." actions={me?.employeeId || canTeam ? <Button onClick={() => setCreating(true)}><Plus />Tạo yêu cầu OT</Button> : null} />
      <div className="mb-3 flex flex-wrap gap-2">
        {canTeam ? <FilterSelect value={owner} onChange={setOwner} options={[{ value: 'mine', label: 'Của tôi' }, { value: 'team', label: 'Của nhân viên' }]} placeholder="Tất cả" /> : null}
        <FilterSelect value={status} onChange={setStatus} options={toOptions(REQUEST_STATUSES)} placeholder="Mọi trạng thái" />
      </div>
      <Panel>
        <DataBlock query={query}>
          {(rows) => (
            <DataTable
              rows={visible(rows)}
              rowKey={(r) => r.request.id}
              empty="Chưa có yêu cầu OT phù hợp."
              columns={[
                { header: 'Ngày', cell: (r) => <span className="num">{fmtDate(r.request.date)}</span> },
                { header: 'Nhân viên', cell: (r) => r.employeeName, primary: true },
                { header: 'Giờ đăng ký', cell: (r) => <span className="num">{r.request.startTime}–{r.request.endTime}</span> },
                { header: 'Thực tế', cell: (r) => (r.actualMinutes === null ? <Dash /> : `${r.actualMinutes} phút`), align: 'right' },
                { header: 'Trạng thái', cell: (r) => <StatusBadge code={r.request.status} /> },
                { header: 'Ghi chú', wrap: true, cell: (r) => r.request.decisionReason ?? r.request.reason },
              ]}
              // Người tạo yêu cầu mới hủy được (quản lý tạo cho nhân viên thì quản lý hủy).
              actions={(r) => (r.request.createdById === me?.employeeId && ['PENDING', 'APPROVED'].includes(r.request.status) ? <Button size="sm" variant="ghost" onClick={() => cancel.mutate(r.request.id)}>Hủy</Button> : null)}
            />
          )}
        </DataBlock>
      </Panel>
      <FormDialog
        open={creating}
        onOpenChange={setCreating}
        title="Tạo yêu cầu OT"
        submitLabel="Gửi"
        busy={create.isPending}
        initial={{ date: todayText(), requestTypeId: preset ?? kinds.initial }}
        onChange={kinds.onChange}
        fields={kinds.arrange([
          { name: 'date', label: 'Ngày', type: 'date', required: true },
          { name: 'startTime', label: 'Giờ bắt đầu', type: 'time', required: true },
          { name: 'endTime', label: 'Giờ kết thúc', type: 'time', required: true },
          { name: 'reason', label: 'Lý do', type: 'textarea', required: true },
          ...(canTeam ? [{ name: 'employeeIds', label: 'Tạo cho nhân viên trong Team', type: 'multi' as const, options: team, help: 'Bỏ trống là tạo cho bạn. Tạo cho Team thì được duyệt ngay.' }] : []),
        ])}
        onSubmit={(v) => create.mutate(v)}
      />
    </>
  );
}
