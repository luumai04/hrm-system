import { Plus, Search } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { t } from '@i18n';
import { DataBlock, Dash, PageHeader, Panel, StatusBadge } from '@/components/data/page';
import { useRemoveDialog } from '@/components/data/form';
import { DataTable, RowActions } from '@/components/data/table';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useAction, useFetch } from '@/lib/hooks';
import { LocationMap } from './map';

interface LocationRow {
  id: number;
  name: string;
  address: string;
  lat: number;
  lng: number;
  radius: number;
  forAttendance: boolean;
  status: string;
}

interface Draft {
  id?: number;
  name: string;
  address: string;
  lat: number;
  lng: number;
  radius: number;
  forAttendance: boolean;
}

const HANOI = { lat: 21.0285, lng: 105.8542 };

// F09, F10: tọa độ chỉ được lưu sau khi người dùng xác nhận trên bản đồ (BR-LVO-13).
function LocationDialog({ draft, onClose }: { draft: Draft; onClose: () => void }) {
  const { actsAsHr } = useAuth();
  const [value, setValue] = useState(draft);
  const [confirmed, setConfirmed] = useState(Boolean(draft.id));
  const [results, setResults] = useState<{ label: string; lat: number; lng: number }[]>([]);
  const set = (patch: Partial<Draft>) => setValue((v) => ({ ...v, ...patch }));
  const place = (lat: number, lng: number) => {
    set({ lat, lng });
    setConfirmed(false);
  };
  const search = useAction(() => api.get<typeof results>('/lvo/geocode', { q: value.address }), {
    onDone: (rows: typeof results) => {
      setResults(rows);
      if (rows[0]) place(rows[0].lat, rows[0].lng);
      else toast.info(t('Không tìm thấy địa chỉ. Hãy bấm trên bản đồ để đặt ghim.'));
    },
  });
  const save = useAction(() => (value.id ? api.put(`/lvo/locations/${value.id}`, value) : api.post('/lvo/locations', value)), { refresh: '/lvo/locations', success: t('Đã lưu địa điểm.'), onDone: onClose });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{value.id ? t('Sửa địa điểm') : t('Thêm địa điểm')}</DialogTitle>
          <DialogDescription className="sr-only">{t('Nhập địa chỉ rồi tìm, kéo ghim hoặc bấm bản đồ để chỉnh, sau đó xác nhận vị trí.')}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-[1fr_140px]">
          <div className="space-y-1.5">
            <Label htmlFor="loc-name">{t('Tên địa điểm')}</Label>
            <Input id="loc-name" value={value.name} onChange={(e) => set({ name: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="loc-radius">{t('Bán kính (m)')}</Label>
            <Input id="loc-radius" type="number" value={value.radius} onChange={(e) => { set({ radius: Number(e.target.value) }); setConfirmed(false); }} />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="loc-address">{t('Địa chỉ')}</Label>
          <div className="flex gap-2">
            <Input id="loc-address" value={value.address} onChange={(e) => set({ address: e.target.value })} />
            <Button type="button" variant="outline" disabled={!value.address || search.isPending} onClick={() => search.mutate()}><Search />{t('Tìm')}</Button>
          </div>
        </div>
        {results.length > 1 ? (
          <ul className="max-h-28 overflow-y-auto rounded-md border text-xs">
            {results.map((r) => (
              <li key={`${r.lat}${r.lng}`}>
                <button type="button" className="hover:bg-accent w-full px-2 py-1 text-left" onClick={() => place(r.lat, r.lng)}>{r.label}</button>
              </li>
            ))}
          </ul>
        ) : null}
        <LocationMap lat={value.lat} lng={value.lng} radius={value.radius} onPlace={place} />
        <p className="num text-muted-foreground text-xs">{t('Tọa độ: {lat}, {lng}', { lat: value.lat.toFixed(6), lng: value.lng.toFixed(6) })}</p>
        {actsAsHr ? (
          <label className="flex items-center gap-2">
            <Checkbox checked={value.forAttendance} onCheckedChange={(on) => set({ forAttendance: Boolean(on) })} />
            {t('Dùng để chấm công hằng ngày (văn phòng, công trường)')}
          </label>
        ) : null}
        <label className="flex items-center gap-2">
          <Checkbox checked={confirmed} onCheckedChange={(on) => setConfirmed(Boolean(on))} />
          {t('Xác nhận vị trí trên bản đồ là đúng')}
        </label>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>{t('Hủy')}</Button>
          <Button disabled={!confirmed || save.isPending} onClick={() => save.mutate()}>{t('Lưu địa điểm')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function LocationsPage() {
  const [editing, setEditing] = useState<Draft | null>(null);
  const query = useFetch<LocationRow[]>('/lvo/locations');
  const toggle = useAction((r: LocationRow) => api.post(`/lvo/locations/${r.id}/status`, { status: r.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE' }), { refresh: '/lvo/locations' });
  const removing = useRemoveDialog<LocationRow>({ noun: t('địa điểm'), name: (r) => r.name, path: (r) => `/lvo/locations/${r.id}`, refresh: '/lvo/locations' });
  return (
    <>
      <PageHeader title={t('Địa điểm làm việc')} actions={<Button onClick={() => setEditing({ name: '', address: '', radius: 200, forAttendance: false, ...HANOI })}><Plus />{t('Thêm địa điểm')}</Button>} />
      <Panel>
        <DataBlock query={query}>
          {(rows) => (
            <DataTable
              rows={rows}
              rowKey={(r) => r.id}
              empty={t('Chưa có địa điểm nào.')}
              columns={[
                { header: t('Tên'), cell: (r) => r.name, primary: true },
                { header: t('Địa chỉ'), wrap: true, cell: (r) => r.address },
                { header: t('Bán kính'), cell: (r) => `${r.radius} m`, align: 'right' },
                { header: t('Chấm công hằng ngày'), cell: (r) => (r.forAttendance ? t('Có') : <Dash />) },
                { header: t('Trạng thái'), cell: (r) => <StatusBadge code={r.status} label={r.status === 'ACTIVE' ? t('Hoạt động') : undefined} /> },
              ]}
              actions={(r) => (
                <RowActions
                  label={r.name}
                  items={[
                    { label: t('Sửa'), onSelect: () => setEditing(r) },
                    { label: r.status === 'ACTIVE' ? t('Ngừng sử dụng') : t('Dùng lại'), onSelect: () => toggle.mutate(r) },
                    { label: t('Xóa'), danger: true, onSelect: () => removing.ask(r) },
                  ]}
                />
              )}
            />
          )}
        </DataBlock>
      </Panel>
      {editing ? <LocationDialog draft={editing} onClose={() => setEditing(null)} /> : null}
      {removing.dialog}
    </>
  );
}
