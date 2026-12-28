import { Copy, Plus } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { t } from '@i18n';
import { ConfirmDialog, FormDialog, type FormValues } from '@/components/data/form';
import { DataBlock, Dash, PageHeader, Panel, StatusBadge } from '@/components/data/page';
import { DataTable, RowActions } from '@/components/data/table';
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

const EXAMPLE = t('POST /api/device/punches\nAuthorization: Bearer <khóa API>\nContent-Type: application/json\n\n{\n  "punches": [\n    { "employeeCode": "NV00001", "time": "2026-11-18 08:01", "deviceCode": "MAY-01" }\n  ]\n}');

const copy = (text: string) => navigator.clipboard.writeText(text).then(() => toast.success(t('Đã sao chép.')));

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
  const revoke = useAction(() => api.post(`/att/devices/${revoking?.id}/revoke`), { refresh: '/att/devices', success: t('Đã thu hồi khóa. Thiết bị dùng khóa này không gửi được nữa.'), onDone: () => setRevoking(null) });
  const deviceMode = me?.attendanceMode === 'DEVICE';

  return (
    <>
      <PageHeader title={t('Thiết bị chấm công')} actions={can('att.device', 'create') ? <Button onClick={() => setCreating(true)}><Plus />{t('Tạo khóa API')}</Button> : null} />
      <div className="space-y-4">
        {!deviceMode ? (
          <p className="tone-warn rounded-lg px-4 py-3">
            {t('Công ty đang chấm công trên hệ thống nên API thiết bị chưa nhận dữ liệu. Chọn "Máy chấm công / thiết bị bên thứ 3" ở')} <Link to="/cau-hinh/cham-cong" className="font-medium underline">{t('Tham số chấm công')}</Link> {t('để dùng.')}
          </p>
        ) : null}
        <Panel>
          <DataBlock query={query} rows={3}>
            {(rows) => (
              <DataTable
                rows={rows}
                rowKey={(r) => r.id}
                empty={t('Chưa có khóa API nào.')}
                columns={[
                  { header: t('Thiết bị'), primary: true, cell: (r) => r.name },
                  { header: t('Khóa'), cell: (r) => <span className="code text-xs">{r.prefix}…</span> },
                  { header: t('Trạng thái'), cell: (r) => <StatusBadge label={r.status === 'ACTIVE' ? t('Đang dùng') : t('Đã thu hồi')} tone={r.status === 'ACTIVE' ? 'good' : 'none'} /> },
                  { header: t('Gửi gần nhất'), cell: (r) => (r.lastUsedAt ? <span className="num text-xs">{fmtDateTime(r.lastUsedAt)}</span> : <Dash />) },
                  { header: t('Tạo'), hideOnMobile: true, cell: (r) => <span className="text-muted-foreground text-xs">{r.createdBy}, <span className="num">{fmtDateTime(r.createdAt)}</span></span> },
                ]}
                actions={(r) => (r.status === 'ACTIVE' && can('att.device', 'update') ? <RowActions label={r.name} items={[{ label: t('Thu hồi khóa'), danger: true, onSelect: () => setRevoking(r) }]} /> : null)}
              />
            )}
          </DataBlock>
        </Panel>
        <Panel title={t('Cách gửi lượt chấm')}>
          <ul className="text-muted-foreground mb-3 list-inside list-disc space-y-1 text-sm">
            <li>{t('Thời điểm là giờ Việt Nam, dạng năm-tháng-ngày giờ:phút (giây không bắt buộc).')}</li>
            <li>{t('Mỗi lần gửi tối đa 1.000 lượt. Lượt sai mã NV, sai thời điểm, thuộc kỳ đã chốt hoặc trùng sẽ bị bỏ qua, lượt đúng vẫn nhận.')}</li>
            <li>{t('Kết quả trả về số lượt đã nhận và danh sách lượt bị bỏ qua kèm lý do.')}</li>
          </ul>
          <pre className="code bg-muted overflow-x-auto rounded-lg p-3 text-xs">{EXAMPLE}</pre>
        </Panel>
      </div>
      <FormDialog open={creating} onOpenChange={setCreating} title={t('Tạo khóa API')} submitLabel={t('Tạo khóa')} busy={create.isPending} fields={[{ name: 'name', label: t('Tên thiết bị'), required: true, placeholder: t('Ví dụ: Máy cổng chính tầng 1') }]} onSubmit={(v) => create.mutate(v)} />
      <Dialog open={Boolean(created)} onOpenChange={(open) => !open && setCreated(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t('Khóa API mới')}</DialogTitle>
            <DialogDescription>{t('Khóa chỉ hiện một lần. Sao chép và cài vào thiết bị ngay; mất khóa thì thu hồi và tạo khóa mới.')}</DialogDescription>
          </DialogHeader>
          <div className="flex gap-2">
            <Input readOnly value={created ?? ''} aria-label={t('Khóa API')} className="code text-xs" />
            <Button variant="outline" size="icon" aria-label={t('Sao chép khóa')} onClick={() => created && copy(created)}><Copy /></Button>
          </div>
          <DialogFooter>
            <Button onClick={() => setCreated(null)}>{t('Đã lưu khóa')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ConfirmDialog open={Boolean(revoking)} onOpenChange={(open) => !open && setRevoking(null)} title={t('Thu hồi khóa API')} description={t('Thiết bị "{name}" sẽ không gửi được lượt chấm nữa.', { name: revoking?.name ?? '' })} confirmLabel={t('Thu hồi')} danger busy={revoke.isPending} onConfirm={() => revoke.mutate()} />
    </>
  );
}
