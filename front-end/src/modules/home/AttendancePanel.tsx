import { t } from '@i18n';
import { DataBlock, Panel } from '@/components/data/page';
import { useAuth } from '@/lib/auth';
import { useFetch } from '@/lib/hooks';
import { cn } from '@/lib/utils';
import { DayColumns, type DayColumn } from './DayColumns';
import { MoreLink } from './blocks';

type Presence = 'onTime' | 'outside' | 'leave' | 'late' | 'notIn';
type PresenceDay = { date: string } & Record<Presence, number>;

// Màu dùng chung cho biểu đồ của quản lý và của nhân viên. Thứ tự xếp từ gốc cột lên, theo đúng thứ tự ô màu trong index.css.
const GROUPS: { key: Presence; label: string; color: string }[] = [
  { key: 'onTime', label: t('Đúng giờ'), color: 'var(--series-1)' },
  { key: 'outside', label: t('Ngoài văn phòng'), color: 'var(--series-2)' },
  { key: 'late', label: t('Đi muộn'), color: 'var(--series-3)' },
  { key: 'leave', label: t('Nghỉ'), color: 'var(--series-4)' },
  { key: 'notIn', label: t('Chưa chấm'), color: 'var(--series-8)' },
];
const totalOf = (day: PresenceDay) => GROUPS.reduce((sum, g) => sum + day[g.key], 0);

// Đỉnh trục là số chẵn chia hết cho 4 vạch, để nhãn trục luôn là số người nguyên.
function axisTop(peak: number) {
  const unit = 10 ** Math.max(0, Math.floor(Math.log10(Math.max(peak, 1) / 4)));
  return ([1, 2, 5, 10].map((m) => m * unit).find((step) => step * 4 >= peak) ?? unit * 10) * 4;
}

function dayColumn(day: PresenceDay): DayColumn {
  const shown = GROUPS.filter((g) => day[g.key]);
  return {
    date: day.date,
    parts: shown.map((g) => ({ key: g.key, color: g.color, value: day[g.key] })),
    summary: shown.length ? shown.map((g) => `${g.label} ${day[g.key]}`).join(', ') : t('không có ca'),
    tip: (
      <ul className="space-y-0.5">
        {[...GROUPS].reverse().map((g) => (
          <li key={g.key} className="flex items-center gap-1.5">
            <span aria-hidden className="size-2.5 flex-none rounded-[2px]" style={{ background: g.color }} />
            <span className="flex-1">{g.label}</span>
            <span className="num">{day[g.key]}</span>
          </li>
        ))}
      </ul>
    ),
  };
}

// Số của hôm nay đứng ngay trên biểu đồ và làm luôn chú thích màu, nên không cần ô số hay chú thích riêng.
function TodayFigures({ day }: { day: PresenceDay }) {
  return (
    <dl className="mb-6 grid grid-cols-3 gap-x-3 gap-y-4 sm:gap-x-2 sm:grid-cols-[repeat(5,auto)] sm:justify-between">
      {GROUPS.map((g) => (
        <div key={g.key} className="flex flex-col justify-between">
          <dt className="text-muted-foreground flex items-start gap-1.5 text-xs sm:whitespace-nowrap">
            <span aria-hidden className="mt-[3px] size-2.5 flex-none rounded-[3px]" style={{ background: g.color }} />
            {g.label}
          </dt>
          <dd className={cn('num mt-1 text-[22px] leading-none font-semibold', !day[g.key] && 'text-muted-foreground/80')}>{day[g.key]}</dd>
        </div>
      ))}
    </dl>
  );
}

export function AttendancePanel() {
  const { can } = useAuth();
  const query = useFetch<PresenceDay[]>('/home/attendance-trend');
  const today = query.data?.at(-1);
  return (
    <Panel className="flex flex-col lg:max-h-[46rem] lg:flex-1" title={t('Tình hình chấm công')} actions={can('att.report') ? <MoreLink to="/bao-cao/cham-cong" label={t('Báo cáo')} /> : undefined}>
      <DataBlock query={query} rows={6}>
        {(days) => (
          <>
            <p className="mb-3 text-sm">{today && totalOf(today) ? t('Hôm nay {today} người có lịch', { today: totalOf(today) }) : t('Hôm nay không có ca làm việc')}</p>
            <TodayFigures day={days.at(-1)!} />
            <p className="text-muted-foreground mb-3 text-xs">{t('Số người theo ngày, 14 ngày gần nhất')}</p>
            <DayColumns days={days.map(dayColumn)} top={axisTop(Math.max(...days.map(totalOf)))} />
          </>
        )}
      </DataBlock>
    </Panel>
  );
}
