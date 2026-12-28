import { LocateFixed, MapPin } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { t } from '@i18n';
import { DataBlock, EmptyBlock, Panel, StatusBadge } from '@/components/data/page';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fmtTime } from '@/lib/format';
import { useAction, useFetch } from '@/lib/hooks';
import { readPosition, type GeoPosition } from '@/lib/position';
import { distanceMeters, LocationMap } from './map';

interface Today {
  trips: { onsite: { id: number; code: string; title: string }; location: { name: string; address: string; lat: number; lng: number; radius: number } }[];
  shifts: { id: number; name: string; startTime: string; endTime: string }[];
  evidence: { id: number; at: string; type: string; valid: boolean; reason: string | null; distance: number | null }[];
}

interface CheckResult {
  valid: boolean;
  message: string;
}

// Chế độ Onsite của màn Chấm công: chỉ chấm được khi có đơn Onsite đã duyệt, địa điểm lấy theo đơn.
export default function OnsitePunch() {
  const { can } = useAuth();
  const query = useFetch<Today>('/lvo/gps/today');
  const [position, setPosition] = useState<GeoPosition | null>(null);
  const [locationError, setLocationError] = useState<string | null>(null);

  const locate = () =>
    readPosition()
      .then((p) => {
        setPosition(p);
        setLocationError(null);
        return p;
      })
      .catch((error: Error) => {
        setLocationError(error.message);
        throw error;
      });

  useEffect(() => {
    locate().catch(() => undefined);
  }, []);

  const check = useAction(
    async ({ onsiteId, type }: { onsiteId: number; type: 'IN' | 'OUT' }) => {
      const p = await locate();
      return api.post<CheckResult>('/lvo/gps/check', { onsiteId, type, ...p });
    },
    {
      refresh: ['/lvo', '/home', '/att'],
      onDone: (result: CheckResult) => (result.valid ? toast.success(result.message) : toast.error(result.message)),
    },
  );

  return (
    <>
      {query.data?.shifts.length ? <p className="text-muted-foreground mb-3">{t('Ca hôm nay: {shifts}', { shifts: query.data.shifts.map((s) => `${s.startTime}–${s.endTime}`).join(', ') })}</p> : null}
      <DataBlock query={query} rows={4}>
        {(data) =>
          data.trips.length ? (
            <div className="space-y-4">
              {data.trips.map(({ onsite, location }) => {
                const distance = position ? Math.round(distanceMeters(position, location)) : null;
                const inside = distance !== null && distance <= location.radius;
                return (
                  <Panel key={onsite.id} title={onsite.title}>
                    <p className="text-muted-foreground mb-2">{location.name}, {location.address}</p>
                    <LocationMap lat={location.lat} lng={location.lng} radius={location.radius} me={position} className="h-56 w-full rounded-lg sm:h-72" />
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                      {distance !== null ? (
                        <span className="num">
                          {t('Cách địa điểm {distance} m, cho phép {radius} m', { distance, radius: location.radius })} <StatusBadge tone={inside ? 'good' : 'bad'} label={inside ? t('Trong vùng') : t('Ngoài vùng')} />
                        </span>
                      ) : (
                        <span className="text-muted-foreground">{locationError ?? t('Đang lấy vị trí của bạn.')}</span>
                      )}
                      <Button variant="ghost" size="sm" onClick={() => locate().catch(() => undefined)}><LocateFixed />{t('Lấy lại vị trí')}</Button>
                    </div>
                    <div className="mt-3 grid grid-cols-2 gap-2">
                      <Button size="lg" className="h-12" disabled={check.isPending} onClick={() => check.mutate({ onsiteId: onsite.id, type: 'IN' })}>{t('Chấm vào')}</Button>
                      <Button size="lg" variant="outline" className="h-12" disabled={check.isPending} onClick={() => check.mutate({ onsiteId: onsite.id, type: 'OUT' })}>{t('Chấm ra')}</Button>
                    </div>
                  </Panel>
                );
              })}
              {data.evidence.length ? (
                <Panel title={t('Lượt chấm hôm nay')}>
                  <ul className="divide-rule divide-y">
                    {data.evidence.map((e) => (
                      <li key={e.id} className="flex items-center justify-between gap-3 py-2">
                        <span className="num">{fmtTime(e.at)} {e.type === 'IN' ? t('Giờ vào') : t('Giờ ra')}</span>
                        <StatusBadge tone={e.valid ? 'good' : 'bad'} label={e.valid ? t('Hợp lệ') : t('Không hợp lệ')} />
                      </li>
                    ))}
                  </ul>
                </Panel>
              ) : null}
            </div>
          ) : (
            <EmptyBlock icon={MapPin}>
              <p>{t('Bạn chưa có đơn công tác được duyệt hôm nay.')}</p>
              {can('lvo.onsite', 'create') ? <Button asChild className="mt-3"><Link to="/onsite?tao=moi">{t('Tạo đơn công tác')}</Link></Button> : null}
            </EmptyBlock>
          )
        }
      </DataBlock>
    </>
  );
}
