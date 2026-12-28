import { toast } from 'sonner';
import { t } from '@i18n';
import { api } from '@/lib/api';
import { fmtTime } from '@/lib/format';
import { useAction } from '@/lib/hooks';
import { readPosition } from '@/lib/position';

export interface TodayPunch {
  shifts: { id: number; code: string; name: string; startTime: string; endTime: string }[];
  punches: { id: number; at: string; source: string; place: string | null; photoFileId: number | null }[];
  required: number;
  onsite: boolean;
  // Được chấm Online (không xét bán kính công ty).
  online: boolean;
  webPunch: boolean;
  camera: boolean;
}

interface PunchResult {
  time: string;
  place: string;
}

// F10.1: một nút "Chấm công". Chụp ảnh trước khi lấy vị trí để ảnh đúng lúc bấm.
export function usePunch(capture?: () => Promise<Blob>) {
  return useAction(
    async () => {
      const photo = await capture?.();
      const form = new FormData();
      for (const [key, value] of Object.entries(await readPosition())) form.set(key, String(value));
      if (photo) form.set('photo', photo, 'cham-cong.jpg');
      return api.post<PunchResult>('/att/punch', form);
    },
    {
      refresh: ['/home', '/att'],
      // HR có thể vừa bật camera hoặc tắt trang Chấm công khi nhân viên đang mở sẵn trang.
      refreshOnError: true,
      onDone: (result: PunchResult) => toast.success(t('Chấm công thành công lúc {time} tại {place}.', { time: result.time, place: result.place })),
    },
  );
}

const punchNote = ({ punches, required }: TodayPunch) => {
  if (!punches.length) return required ? t('Hôm nay cần chấm {required} lần.', { required }) : t('Chưa có lượt chấm nào.');
  const times = punches.map((p) => fmtTime(p.at)).join(', ');
  return required ? t('Đã chấm {n}/{required} lần: {times}', { n: punches.length, required, times }) : t('Đã chấm: {times}', { times });
};

export function TodaySummary({ data }: { data: TodayPunch }) {
  return (
    <>
      <h2>{t('Chấm công hôm nay')}</h2>
      {data.shifts.length ? (
        <ul className="mt-1 flex flex-wrap gap-x-4">
          {data.shifts.map((s) => (
            <li key={s.id}>
              {s.name} <span className="num text-muted-foreground">{s.startTime}–{s.endTime}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground mt-1">{t('Hôm nay bạn không có ca.')}</p>
      )}
      <p className="text-muted-foreground num mt-0.5 text-sm">{punchNote(data)}</p>
    </>
  );
}
