import { Copy, Plus } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { ConfirmDialog, FormDialog, type FormValues } from '@/components/data/form';
import { DataBlock, Dash, PageHeader, Panel, StatusBadge } from '@/components/data/page';
import { DataTable } from '@/components/data/table';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fmtDateTime } from '@/lib/format';
import { useAction, useFetch } from '@/lib/hooks';

interface DeviceKey {
  id: number;
  name: string;
  prefix: string;
  status: 'ACTIVE' | 'REVOKED';
  createdBy: string;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

const EXAMPLE = `POST /api/device/punches
Authorization: Bearer <khóa API>
Content-Type: application/json

{
  "punches": [
    { "employeeCode": "NV00001", "time": "2026-11-18 08:01", "deviceCode": "MAY-01" }
  ]
}`;

const copy = (text: string) => navigator.clipboard.writeText(text).then(() => toast.success('Đã sao chép.'));

// Chế độ máy chấm công: máy hoặc phần mềm bên thứ 3 đẩy lượt chấm qua API bằng khóa Admin tạo (quyết định của chủ dự án).
export function DevicesPage() {
  const { me, can } = useAuth();
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<string | null>(null);
  const [revoking, setRevoking] = useState<DeviceKey | null>(null);
  const query = useFetch<DeviceKey[]>('/att/devices');
  const create = useAction((v: FormValues) => api.post<{ key: string }>('/att/devices', v), {
    refresh: '/att/devices',
    onDone: (r: { key: string }) => {
      setCreating(false);
      setCreated(r.key);
    },
  });
  const revoke = useAction(() => api.post(`/att/devices/${revoking?.id}/revoke`), { refresh: '/att/devices', success: 'Đã thu hồi khóa. Thiết bị dùng khóa này không gửi được nữa.', onDone: () => setRevoking(null) });
  const deviceMode = me?.attendanceMode === 'DEVICE';

  return (
    <>
      <PageHeader title="Thiết bị chấm công" note="Khóa API cho máy chấm công hoặc phần mềm bên thứ 3 tự gửi lượt chấm vào hệ thống." actions={can('att.device', 'create') ? <Button onClick={() => setCreating(true)}><Plus />Tạo khóa API</Button> : null} />
      <div className="space-y-4">
        {!deviceMode ? (
          <p className="tone-warn rounded-lg px-4 py-3">
            Công ty đang chấm công trên hệ thống nên API thiết bị chưa nhận dữ liệu. Chọn "Máy chấm công / thiết bị bên thứ 3" ở <Link to="/he-thong/cau-hinh" className="font-medium underline">Cấu hình chung</Link> để dùng.
          </p>
        ) : null}
        <Panel>
          <DataBlock query={query} rows={3}>
            {(rows) => (
              <DataTable
                rows={rows}
                rowKey={(r) => r.id}
                empty="Chưa có khóa API nào."
                columns={[
                  { header: 'Thiết bị', primary: true, cell: (r) => r.name },
                  { header: 'Khóa', cell: (r) => <span className="code text-xs">{r.prefix}…</span> },
                  { header: 'Trạng thái', cell: (r) => <StatusBadge label={r.status === 'ACTIVE' ? 'Đang dùng' : 'Đã thu hồi'} tone={r.status === 'ACTIVE' ? 'good' : 'none'} /> },
                  { header: 'Gửi gần nhất', cell: (r) => (r.lastUsedAt ? <span className="num text-xs">{fmtDateTime(r.lastUsedAt)}</span> : <Dash />) },
                  { header: 'Tạo', hideOnMobile: true, cell: (r) => <span className="text-muted-foreground text-xs">{r.createdBy}, <span className="num">{fmtDateTime(r.createdAt)}</span></span> },
                ]}
                actions={(r) => (r.status === 'ACTIVE' && can('att.device', 'update') ? <Button size="sm" variant="ghost" className="text-destructive" onClick={() => setRevoking(r)}>Thu hồi</Button> : null)}
              />
            )}
          </DataBlock>
        </Panel>
        <Panel title="Cách gửi lượt chấm">
          <ul className="text-muted-foreground mb-3 list-inside list-disc space-y-1 text-sm">
            <li>Thời điểm là giờ Việt Nam, dạng năm-tháng-ngày giờ:phút (giây không bắt buộc).</li>
            <li>Mỗi lần gửi tối đa 1.000 lượt. Lượt sai mã NV, sai thời điểm, thuộc kỳ đã chốt hoặc trùng sẽ bị bỏ qua, lượt đúng vẫn nhận.</li>
            <li>Kết quả trả về số lượt đã nhận và danh sách lượt bị bỏ qua kèm lý do.</li>
          </ul>
          <pre className="code bg-muted overflow-x-auto rounded-lg p-3 text-xs">{EXAMPLE}</pre>
        </Panel>
      </div>
      <FormDialog open={creating} onOpenChange={setCreating} title="Tạo khóa API" description="Mỗi máy hoặc phần mềm nên có một khóa riêng để thu hồi được khi cần." submitLabel="Tạo khóa" busy={create.isPending} fields={[{ name: 'name', label: 'Tên thiết bị', required: true, placeholder: 'Ví dụ: Máy cổng chính tầng 1' }]} onSubmit={(v) => create.mutate(v)} />
      <Dialog open={Boolean(created)} onOpenChange={(open) => !open && setCreated(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Khóa API mới</DialogTitle>
            <DialogDescription>Khóa chỉ hiện một lần. Sao chép và cài vào thiết bị ngay; mất khóa thì thu hồi và tạo khóa mới.</DialogDescription>
          </DialogHeader>
          <div className="flex gap-2">
            <Input readOnly value={created ?? ''} aria-label="Khóa API" className="code text-xs" />
            <Button variant="outline" size="icon" aria-label="Sao chép khóa" onClick={() => created && copy(created)}><Copy /></Button>
          </div>
          <DialogFooter>
            <Button onClick={() => setCreated(null)}>Đã lưu khóa</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ConfirmDialog open={Boolean(revoking)} onOpenChange={(open) => !open && setRevoking(null)} title="Thu hồi khóa API" description={`Thiết bị "${revoking?.name ?? ''}" sẽ không gửi được lượt chấm nữa.`} confirmLabel="Thu hồi" busy={revoke.isPending} onConfirm={() => revoke.mutate()} />
    </>
  );
}
