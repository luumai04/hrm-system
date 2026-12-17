import { MapPin, Plus } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { FormDialog, type FormValues } from '@/components/data/form';
import { DataBlock, Dash, PageHeader, Panel, StatusBadge } from '@/components/data/page';
import { DataTable } from '@/components/data/table';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fmtDate, fmtDateTime, shiftDate, todayText } from '@/lib/format';
import { useAction, useCreateDialog, useEmployeeOptions, useFetch } from '@/lib/hooks';
import { useRequestTypeField } from '@/lib/request-fields';
import { ONSITE_KINDS, toOptions } from '@/lib/labels';

interface OnsiteRow {
  onsite: { id: number; code: string; employeeId: number; locationId: number; kind: string; title: string; fromDate: string; toDate: string; status: string; purpose: string };
  locationName: string;
  employeeName: string;
  members: string[];
}

interface Tracking {
  rows: { employeeId: number; employeeName: string; date: string; checkIn: string | null; checkOut: string | null; status: string }[];
}

interface Evidence {
  evidence: { id: number; at: string; type: string; lat: number; lng: number; accuracy: number; distance: number | null; valid: boolean; reason: string | null };
  employeeName: string;
}

const TONE: Record<string, 'good' | 'warn' | 'bad'> = { 'Đã tham gia': 'good', 'Thiếu chấm công': 'warn', 'Không tham gia': 'bad' };

function TrackingDialog({ id, onClose }: { id: number | null; onClose: () => void }) {
  const query = useFetch<Tracking>(id ? `/lvo/onsite/${id}/tracking` : null);
  return (
    <Dialog open={Boolean(id)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Theo dõi tham gia</DialogTitle>
          <DialogDescription>Dựa trên các lượt GPS hợp lệ.</DialogDescription>
        </DialogHeader>
        <DataBlock query={query}>
          {(data) => (
            <DataTable
              rows={data.rows}
              rowKey={(r) => `${r.employeeId}-${r.date}`}
              empty="Chưa đến ngày Onsite."
              columns={[
                { header: 'Nhân viên', cell: (r) => r.employeeName, primary: true },
                { header: 'Ngày', cell: (r) => <span className="num">{fmtDate(r.date)}</span> },
                { header: 'Vào', cell: (r) => r.checkIn ?? <Dash /> },
                { header: 'Ra', cell: (r) => r.checkOut ?? <Dash /> },
                { header: 'Trạng thái', cell: (r) => <StatusBadge tone={TONE[r.status]} label={r.status} /> },
              ]}
            />
          )}
        </DataBlock>
        {id ? <Button variant="outline" asChild><a href={`/api/lvo/onsite/${id}/tracking/export`}>Xuất Excel</a></Button> : null}
      </DialogContent>
    </Dialog>
  );
}

function Requests() {
  const { me, can } = useAuth();
  const [creating, setCreating, preset] = useCreateDialog();
  const [trackingId, setTrackingId] = useState<number | null>(null);
  const [editing, setEditing] = useState<OnsiteRow | null>(null);
  const [memberOf, setMemberOf] = useState<OnsiteRow | null>(null);
  const query = useFetch<OnsiteRow[]>('/lvo/onsite');
  const locations = useFetch<{ id: number; name: string; status: string }[]>('/lvo/locations');
  const team = useEmployeeOptions();
  const isManager = can('lvo.onsite', 'approve');
  const refresh = ['/lvo', '/home'];
  const kinds = useRequestTypeField('onsite', can('lvo.onsite', 'create'));
  const send = async (v: FormValues) => {
    const { values, extra } = await kinds.split(v);
    return api.post('/lvo/onsite', { ...values, extra, requestTypeId: kinds.toId(values.requestTypeId), memberIds: ((values.memberIds as string[]) ?? []).map(Number) });
  };
  const create = useAction(send, { refresh, success: 'Đã gửi yêu cầu Onsite.', onDone: () => setCreating(false) });
  const cancel = useAction((id: number) => api.post(`/lvo/onsite/${id}/cancel`), { refresh, success: 'Đã hủy yêu cầu.' });
  const update = useAction((v: FormValues) => api.put(`/lvo/onsite/${editing?.onsite.id}`, v), { refresh, success: 'Đã lưu yêu cầu.', onDone: () => setEditing(null) });
  const changeMember = useAction((v: FormValues) => api.post(`/lvo/onsite/${memberOf?.onsite.id}/members`, { employeeId: Number(v.employeeId), add: v.action === 'ADD' }), { refresh, success: 'Đã cập nhật người tham gia.', onDone: () => setMemberOf(null) });
  return (
    <Panel
      title="Yêu cầu Onsite"
      actions={<Button size="sm" onClick={() => setCreating(true)}><Plus />Tạo yêu cầu</Button>}
    >
      <DataBlock query={query}>
        {(rows) => (
          <DataTable
            rows={rows}
            rowKey={(r) => r.onsite.id}
            empty="Chưa có yêu cầu Onsite."
            columns={[
              { header: 'Tiêu đề', cell: (r) => r.onsite.title, primary: true },
              { header: 'Loại', cell: (r) => ONSITE_KINDS[r.onsite.kind] },
              { header: 'Địa điểm', cell: (r) => r.locationName },
              { header: 'Thời gian', cell: (r) => <span className="num">{fmtDate(r.onsite.fromDate)} – {fmtDate(r.onsite.toDate)}</span> },
              { header: 'Người tham gia', cell: (r) => r.members.join(', ') },
              { header: 'Trạng thái', cell: (r) => <StatusBadge code={r.onsite.status} /> },
            ]}
            actions={(r) => (
              <>
                {r.onsite.employeeId === me?.employeeId && r.onsite.status === 'PENDING' ? <Button size="sm" variant="ghost" onClick={() => setEditing(r)}>Sửa</Button> : null}
                {isManager && ['PENDING', 'APPROVED'].includes(r.onsite.status) && r.onsite.fromDate > todayText() ? <Button size="sm" variant="ghost" onClick={() => setMemberOf(r)}>Người tham gia</Button> : null}
                {can('lvo.gps') && ['APPROVED', 'COMPLETED'].includes(r.onsite.status) ? <Button size="sm" variant="ghost" onClick={() => setTrackingId(r.onsite.id)}>Theo dõi</Button> : null}
                {r.onsite.employeeId === me?.employeeId && ['PENDING', 'APPROVED'].includes(r.onsite.status) && r.onsite.fromDate > todayText() ? <Button size="sm" variant="ghost" onClick={() => cancel.mutate(r.onsite.id)}>Hủy</Button> : null}
              </>
            )}
          />
        )}
      </DataBlock>
      <FormDialog
        open={creating}
        onOpenChange={setCreating}
        title="Tạo yêu cầu Onsite"
        wide
        submitLabel="Gửi"
        busy={create.isPending}
        initial={{ kind: 'CUSTOMER', fromDate: shiftDate(todayText(), 1), toDate: shiftDate(todayText(), 1), memberIds: [], requestTypeId: preset ?? kinds.initial }}
        onChange={kinds.onChange}
        fields={kinds.arrange([
          { name: 'title', label: 'Tiêu đề', required: true, full: true },
          { name: 'kind', label: 'Loại', type: 'select', required: true, options: toOptions(ONSITE_KINDS) },
          { name: 'locationId', label: 'Địa điểm', type: 'select', required: true, options: (locations.data ?? []).filter((l) => l.status === 'ACTIVE').map((l) => ({ value: String(l.id), label: l.name })), help: 'Tạo địa điểm mới ở mục Địa điểm làm việc' },
          { name: 'fromDate', label: 'Từ ngày', type: 'date', required: true },
          { name: 'toDate', label: 'Đến ngày', type: 'date', required: true },
          { name: 'purpose', label: 'Mục đích', type: 'textarea', required: true, full: true },
          ...(isManager ? [{ name: 'memberIds', label: 'Nhân viên tham gia', type: 'multi' as const, options: team, full: true, help: 'Bỏ trống là chỉ bạn tham gia. Nhân viên Team được duyệt ngay.' }] : []),
        ])}
        onSubmit={(v) => create.mutate(v)}
      />
      <FormDialog
        open={Boolean(editing)}
        onOpenChange={() => setEditing(null)}
        title="Sửa yêu cầu Onsite"
        wide
        busy={update.isPending}
        initial={editing ? { ...editing.onsite, locationId: String(editing.onsite.locationId) } : undefined}
        fields={[
          { name: 'title', label: 'Tiêu đề', required: true, full: true },
          { name: 'kind', label: 'Loại', type: 'select', required: true, options: toOptions(ONSITE_KINDS) },
          { name: 'locationId', label: 'Địa điểm', type: 'select', required: true, options: (locations.data ?? []).filter((l) => l.status === 'ACTIVE').map((l) => ({ value: String(l.id), label: l.name })) },
          { name: 'fromDate', label: 'Từ ngày', type: 'date', required: true },
          { name: 'toDate', label: 'Đến ngày', type: 'date', required: true },
          { name: 'purpose', label: 'Mục đích', type: 'textarea', required: true, full: true },
        ]}
        onSubmit={({ kind, title, locationId, fromDate, toDate, purpose }) => update.mutate({ kind, title, locationId, fromDate, toDate, purpose })}
      />
      <FormDialog
        open={Boolean(memberOf)}
        onOpenChange={() => setMemberOf(null)}
        title="Thêm, bớt người tham gia"
        description={memberOf ? `Đang tham gia: ${memberOf.members.join(', ')}` : undefined}
        busy={changeMember.isPending}
        initial={{ action: 'ADD' }}
        fields={[
          { name: 'action', label: 'Thao tác', type: 'select', required: true, options: [{ value: 'ADD', label: 'Thêm' }, { value: 'REMOVE', label: 'Bớt' }] },
          { name: 'employeeId', label: 'Nhân viên', type: 'select', required: true, options: team },
        ]}
        onSubmit={(v) => changeMember.mutate(v)}
      />
      <TrackingDialog id={trackingId} onClose={() => setTrackingId(null)} />
    </Panel>
  );
}

function EvidenceList() {
  const query = useFetch<Evidence[]>('/lvo/gps/evidence');
  return (
    <Panel title="Bằng chứng GPS">
      <DataBlock query={query}>
        {(rows) => (
          <DataTable
            rows={rows}
            rowKey={(r) => r.evidence.id}
            empty="Chưa có lượt GPS nào."
            columns={[
              { header: 'Thời điểm', cell: (r) => <span className="num">{fmtDateTime(r.evidence.at)}</span> },
              { header: 'Nhân viên', cell: (r) => r.employeeName, primary: true },
              { header: 'Loại', cell: (r) => (r.evidence.type === 'IN' ? 'Check-in' : 'Check-out') },
              { header: 'Khoảng cách', cell: (r) => (r.evidence.distance === null ? <Dash /> : `${Math.round(r.evidence.distance)} m`), align: 'right' },
              { header: 'Độ chính xác', cell: (r) => `±${Math.round(r.evidence.accuracy)} m`, align: 'right' },
              { header: 'Tọa độ', cell: (r) => <a className="text-primary font-medium hover:underline" target="_blank" rel="noreferrer" href={`https://www.openstreetmap.org/?mlat=${r.evidence.lat}&mlon=${r.evidence.lng}#map=17/${r.evidence.lat}/${r.evidence.lng}`}>Xem bản đồ</a> },
              { header: 'Kết quả', cell: (r) => <StatusBadge tone={r.evidence.valid ? 'good' : 'bad'} label={r.evidence.valid ? 'Hợp lệ' : 'Không hợp lệ'} /> },
              { header: 'Lý do', wrap: true, cell: (r) => r.evidence.reason ?? <Dash /> },
            ]}
          />
        )}
      </DataBlock>
    </Panel>
  );
}

export function OnsitePage() {
  const { can } = useAuth();
  return (
    <>
      <PageHeader
        title="Onsite"
        actions={can('lvo.gps', 'create') ? <Button variant="outline" asChild><Link to="/cham-cong?che-do=onsite"><MapPin />Chấm công Onsite</Link></Button> : null}
      />
      <Tabs defaultValue="requests">
        <TabsList>
          <TabsTrigger value="requests">Yêu cầu</TabsTrigger>
          {can('lvo.gps') ? <TabsTrigger value="evidence">Bằng chứng GPS</TabsTrigger> : null}
        </TabsList>
        <TabsContent value="requests"><Requests /></TabsContent>
        <TabsContent value="evidence"><EvidenceList /></TabsContent>
      </Tabs>
    </>
  );
}
