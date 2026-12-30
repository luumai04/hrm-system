import { MapPin, Plus } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { t } from '@i18n';
import { FormDialog, type FormValues } from '@/components/data/form';
import { DataBlock, Dash, PageHeader, Panel, StatusBadge } from '@/components/data/page';
import { DataTable, RowActions } from '@/components/data/table';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fmtDate, fmtDateTime, todayText } from '@/lib/format';
import { useAction, useCreateDialog, useEmployeeOptions, useFetch } from '@/lib/hooks';
import { ONSITE_KINDS } from '@/lib/labels';
import { EditOnsite } from './EditOnsite';
import { CreateRequest } from './requests/CreateRequest';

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
  evidence: { id: number; at: string; type: string; lat: number | null; lng: number | null; accuracy: number; distance: number | null; valid: boolean; reason: string | null };
  employeeName: string;
}

const TONE: Record<string, 'good' | 'warn' | 'bad'> = { 'Đã tham gia': 'good', 'Thiếu chấm công': 'warn', 'Không tham gia': 'bad' };

function TrackingDialog({ id, onClose }: { id: number | null; onClose: () => void }) {
  const query = useFetch<Tracking>(id ? `/lvo/onsite/${id}/tracking` : null);
  return (
    <Dialog open={Boolean(id)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t('Theo dõi tham gia')}</DialogTitle>
          <DialogDescription className="sr-only">{t('Dựa trên các lượt GPS hợp lệ.')}</DialogDescription>
        </DialogHeader>
        <DataBlock query={query}>
          {(data) => (
            <DataTable
              rows={data.rows}
              rowKey={(r) => `${r.employeeId}-${r.date}`}
              empty={t('Chưa đến ngày đi công tác.')}
              columns={[
                { header: t('Nhân viên'), cell: (r) => r.employeeName, primary: true },
                { header: t('Ngày'), cell: (r) => <span className="num">{fmtDate(r.date)}</span> },
                { header: t('Vào'), cell: (r) => r.checkIn ?? <Dash /> },
                { header: t('Ra'), cell: (r) => r.checkOut ?? <Dash /> },
                { header: t('Trạng thái'), cell: (r) => <StatusBadge tone={TONE[r.status]} label={t(r.status)} /> },
              ]}
            />
          )}
        </DataBlock>
        {id ? <Button variant="outline" asChild><a href={`/api/lvo/onsite/${id}/tracking/export`}>{t('Xuất Excel')}</a></Button> : null}
      </DialogContent>
    </Dialog>
  );
}

// Đoàn đông thì chỉ ghi hai người đầu, di chuột để xem đủ.
const shortNames = (names: string[]) => (names.length > 3 ? t('{names} và {n} người khác', { names: names.slice(0, 2).join(', '), n: names.length - 2 }) : names.join(', '));

// Tạo yêu cầu Onsite dùng form Tạo đơn từ của loại Onsite.
const ONSITE_PRESET = { base: 'onsite', params: {} };

function Requests() {
  const { me, can } = useAuth();
  const [trackingId, setTrackingId] = useState<number | null>(null);
  const [editing, setEditing] = useState<OnsiteRow | null>(null);
  const [memberOf, setMemberOf] = useState<OnsiteRow | null>(null);
  const query = useFetch<OnsiteRow[]>('/lvo/onsite');
  const team = useEmployeeOptions();
  const isManager = can('lvo.onsite', 'approve');
  const refresh = ['/lvo', '/home'];
  const cancel = useAction((id: number) => api.post(`/lvo/onsite/${id}/cancel`), { refresh, success: t('Đã hủy yêu cầu.') });
  const changeMember = useAction((v: FormValues) => api.post(`/lvo/onsite/${memberOf?.onsite.id}/members`, { employeeId: Number(v.employeeId), add: v.action === 'ADD' }), { refresh, success: t('Đã cập nhật người tham gia.'), onDone: () => setMemberOf(null) });
  return (
    <Panel>
      <DataBlock query={query}>
        {(rows) => (
          <DataTable
            rows={rows}
            rowKey={(r) => r.onsite.id}
            empty={t('Chưa có đơn công tác.')}
            columns={[
              {
                header: t('Tiêu đề'),
                primary: true,
                wrap: true,
                cell: (r) => (
                  <>
                    <span className="block">{r.onsite.title}</span>
                    <span className="text-muted-foreground block text-xs font-normal">{ONSITE_KINDS[r.onsite.kind]}</span>
                  </>
                ),
              },
              { header: t('Địa điểm'), cell: (r) => r.locationName, wrap: true },
              { header: t('Thời gian'), cell: (r) => <span className="num">{fmtDate(r.onsite.fromDate)}{r.onsite.toDate === r.onsite.fromDate ? '' : ` – ${fmtDate(r.onsite.toDate)}`}</span> },
              { header: t('Người tham gia'), cell: (r) => <span title={r.members.join(', ')}>{shortNames(r.members)}</span>, wrap: true },
              { header: t('Trạng thái'), cell: (r) => <StatusBadge code={r.onsite.status} /> },
            ]}
            pageSize={20}
            actions={(r) => {
              const mine = r.onsite.employeeId === me?.employeeId;
              const open = ['PENDING', 'APPROVED'].includes(r.onsite.status) && r.onsite.fromDate > todayText();
              return (
                <RowActions
                  label={r.onsite.title}
                  items={[
                    mine && r.onsite.status === 'PENDING' && { label: t('Sửa'), onSelect: () => setEditing(r) },
                    isManager && open && { label: t('Người tham gia'), onSelect: () => setMemberOf(r) },
                    can('lvo.gps') && ['APPROVED', 'COMPLETED'].includes(r.onsite.status) && { label: t('Theo dõi'), onSelect: () => setTrackingId(r.onsite.id) },
                    mine && open && { label: t('Hủy'), danger: true, onSelect: () => cancel.mutate(r.onsite.id) },
                  ]}
                />
              );
            }}
          />
        )}
      </DataBlock>
      {editing ? <EditOnsite id={editing.onsite.id} onClose={() => setEditing(null)} /> : null}
      <FormDialog
        open={Boolean(memberOf)}
        onOpenChange={() => setMemberOf(null)}
        title={t('Thêm, bớt người tham gia')}
        description={memberOf ? t('Đang tham gia: {members}', { members: memberOf.members.join(', ') }) : undefined}
        busy={changeMember.isPending}
        initial={{ action: 'ADD' }}
        fields={[
          { name: 'action', label: t('Thao tác'), type: 'select', required: true, options: [{ value: 'ADD', label: t('Thêm') }, { value: 'REMOVE', label: t('Bớt') }] },
          { name: 'employeeId', label: t('Nhân viên'), type: 'select', required: true, options: team },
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
    <Panel>
      <DataBlock query={query}>
        {(rows) => (
          <DataTable
            rows={rows}
            rowKey={(r) => r.evidence.id}
            empty={t('Chưa có lượt GPS nào.')}
            columns={[
              { header: t('Thời điểm'), cell: (r) => <span className="num">{fmtDateTime(r.evidence.at)}</span> },
              { header: t('Nhân viên'), cell: (r) => r.employeeName, primary: true },
              { header: t('Loại'), cell: (r) => (r.evidence.type === 'IN' ? t('Giờ vào') : t('Giờ ra')) },
              { header: t('Khoảng cách'), cell: (r) => (r.evidence.distance === null ? <Dash /> : `${Math.round(r.evidence.distance)} m`), align: 'right' },
              { header: t('Độ chính xác'), cell: (r) => `±${Math.round(r.evidence.accuracy)} m`, align: 'right' },
              { header: t('Tọa độ'), cell: (r) => r.evidence.lat === null ? <Dash /> : <a className="text-primary font-medium hover:underline" target="_blank" rel="noreferrer" href={`https://www.openstreetmap.org/?mlat=${r.evidence.lat}&mlon=${r.evidence.lng}#map=17/${r.evidence.lat}/${r.evidence.lng}`}>{t('Xem bản đồ')}</a> },
              { header: t('Kết quả'), cell: (r) => <StatusBadge tone={r.evidence.valid ? 'good' : 'bad'} label={r.evidence.valid ? t('Hợp lệ') : t('Không hợp lệ')} /> },
              { header: t('Lý do'), wrap: true, cell: (r) => r.evidence.reason ?? <Dash /> },
            ]}
          />
        )}
      </DataBlock>
    </Panel>
  );
}

export function OnsitePage() {
  const { can } = useAuth();
  const [creating, setCreating] = useCreateDialog();
  return (
    <>
      <PageHeader
        title={t('Công tác')}
        actions={
          <>
            {can('lvo.gps', 'create') ? <Button variant="outline" asChild><Link to="/cham-cong?che-do=onsite"><MapPin />{t('Chấm công khi đi công tác')}</Link></Button> : null}
            <Button onClick={() => setCreating(true)}><Plus />{t('Tạo yêu cầu')}</Button>
          </>
        }
      />
      <Tabs defaultValue="requests">
        <TabsList>
          <TabsTrigger value="requests">{t('Yêu cầu')}</TabsTrigger>
          {can('lvo.gps') ? <TabsTrigger value="evidence">{t('Dữ liệu GPS')}</TabsTrigger> : null}
        </TabsList>
        <TabsContent value="requests"><Requests /></TabsContent>
        <TabsContent value="evidence"><EvidenceList /></TabsContent>
      </Tabs>
      {creating ? <CreateRequest open title={t('Tạo đơn công tác')} preset={ONSITE_PRESET} onOpenChange={setCreating} /> : null}
    </>
  );
}
