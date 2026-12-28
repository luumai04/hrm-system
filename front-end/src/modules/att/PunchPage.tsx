import { Camera, CameraOff, Fingerprint, MapPin } from 'lucide-react';
import { lazy, Suspense } from 'react';
import { useSearchParams } from 'react-router-dom';
import { t } from '@i18n';
import { DataBlock, EmptyBlock, LoadingRows, PageHeader, Panel } from '@/components/data/page';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAuth } from '@/lib/auth';
import { useCamera } from '@/lib/camera';
import { fmtDateTime, fmtLongDate, fmtTime, todayText } from '@/lib/format';
import { useFetch } from '@/lib/hooks';
import { PUNCH_SOURCES } from '@/lib/labels';
import { TodaySummary, usePunch, type TodayPunch } from './punch';
import { PunchPhoto } from './shared';

// Bản đồ nặng nên chỉ tải khi mở chế độ Onsite.
const OnsitePunch = lazy(() => import('@/modules/lvo/OnsitePunch'));

function Viewfinder({ camera }: { camera: ReturnType<typeof useCamera> }) {
  const Icon = camera.error ? CameraOff : Camera;
  return (
    <div className="bg-muted relative aspect-[4/3] overflow-hidden rounded-lg">
      {/* Khung ngắm soi gương cho dễ căn mặt; ảnh lưu lại không bị lật. */}
      <video ref={camera.videoRef} autoPlay muted playsInline aria-label={t('Hình từ camera')} className="size-full -scale-x-100 object-cover" />
      {camera.ready ? null : (
        <div className="text-muted-foreground absolute inset-0 flex flex-col items-center justify-center gap-2 p-4 text-center">
          <Icon aria-hidden className="size-6" />
          <p>{camera.error ?? t('Đang mở camera.')}</p>
          {camera.error ? <Button variant="outline" size="sm" onClick={camera.retry}>{t('Thử lại')}</Button> : null}
        </div>
      )}
    </div>
  );
}

function PunchCard({ data }: { data: TodayPunch }) {
  const camera = useCamera(data.camera);
  const punch = usePunch(data.camera ? camera.capture : undefined);
  return (
    <Panel>
      <div className="space-y-4">
        {data.camera ? <Viewfinder camera={camera} /> : null}
        <div><TodaySummary data={data} /></div>
        <Button size="lg" className="h-12 w-full" disabled={punch.isPending || (data.camera && !camera.ready)} onClick={() => punch.mutate()}>
          <Fingerprint />
          {punch.isPending ? t('Đang lấy vị trí') : t('Chấm công@@nút')}
        </Button>
        <p className="text-muted-foreground text-xs">
          {data.online ? t('Chấm Online: không cần đứng tại công ty. ') : ''}
          {data.camera ? t('Ảnh và vị trí lúc bấm nút chỉ dùng để đối chiếu chấm công.') : t('Vị trí lúc bấm nút chỉ dùng để đối chiếu chấm công.')}
        </p>
      </div>
    </Panel>
  );
}

function TodayPunches({ punches }: { punches: TodayPunch['punches'] }) {
  return (
    <Panel title={t('Lượt chấm hôm nay ({n})', { n: punches.length })}>
      {punches.length ? (
        <ul className="divide-rule divide-y">
          {punches.map((p) => (
            <li key={p.id} className="flex items-center gap-3 py-2">
              {p.photoFileId ? <PunchPhoto fileId={p.photoFileId} label={fmtDateTime(p.at)} /> : null}
              <span className="min-w-0">
                <span className="num block font-medium">{fmtTime(p.at)}</span>
                <span className="text-muted-foreground block truncate text-xs">{p.place ?? PUNCH_SOURCES[p.source]}</span>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground">{t('Chưa có lượt chấm nào.')}</p>
      )}
    </Panel>
  );
}

function Regular({ data, onOnsite }: { data: TodayPunch; onOnsite: () => void }) {
  if (data.onsite) {
    return (
      <EmptyBlock icon={MapPin}>
        <p>{t('Hôm nay bạn có lịch công tác, hãy chấm công ở chế độ Công tác.')}</p>
        <Button className="mt-3" onClick={onOnsite}>{t('Chuyển sang Công tác')}</Button>
      </EmptyBlock>
    );
  }
  if (!data.webPunch) return <EmptyBlock icon={Fingerprint}>{t('Công ty chấm công bằng máy hoặc thiết bị nên không chấm trên hệ thống.')}</EmptyBlock>;
  return (
    <div className="grid max-w-4xl grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,320px)]">
      <PunchCard data={data} />
      <TodayPunches punches={data.punches} />
    </div>
  );
}

// Một màn, 2 chế độ (chốt 17/12/2026): chế độ thường (Văn phòng, hoặc Online với người làm từ xa) và Onsite theo đơn.
export function PunchPage() {
  const { can } = useAuth();
  const [params, setParams] = useSearchParams();
  const query = useFetch<TodayPunch>('/att/today');
  return (
    <>
      <PageHeader title={t('Chấm công@@nút')} note={fmtLongDate(todayText())} />
      <DataBlock query={query} rows={4}>
        {(data) => {
          // Mặc định chế độ thường; ngày có Onsite được duyệt thì mở sẵn Onsite.
          const mode = params.get('che-do') ?? (data.onsite ? 'onsite' : 'thuong');
          const choose = (value: string) => setParams({ 'che-do': value }, { replace: true });
          return (
            <Tabs value={mode} onValueChange={choose}>
              <TabsList>
                <TabsTrigger value="thuong">{data.online ? 'Online' : t('Văn phòng')}</TabsTrigger>
                {can('lvo.gps', 'create') ? <TabsTrigger value="onsite">{t('Công tác')}</TabsTrigger> : null}
              </TabsList>
              <TabsContent value="thuong" className="mt-4">
                <Regular data={data} onOnsite={() => choose('onsite')} />
              </TabsContent>
              <TabsContent value="onsite" className="mt-4">
                <Suspense fallback={<LoadingRows />}><OnsitePunch /></Suspense>
              </TabsContent>
            </Tabs>
          );
        }}
      </DataBlock>
    </>
  );
}
