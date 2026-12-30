import { useState, type ReactNode } from 'react';
import { t } from '@i18n';
import { FilterSelect } from '@/components/data/form';
import { DateRangeFilter } from '@/components/data/pickers';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { fmtDate, monthRange, shiftDate, shiftMonth, todayText } from '@/lib/format';
import { useFetch } from '@/lib/hooks';

interface Period {
  id: number;
  startDate: string;
  endDate: string;
}

type Preset = 'this' | 'previous' | '3' | '6' | '12' | 'custom';
const PRESETS: { value: Preset; label: string }[] = [
  { value: 'this', label: t('Kỳ này') },
  { value: 'previous', label: t('Kỳ trước') },
  { value: '3', label: t('3 kỳ gần nhất') },
  { value: '6', label: t('6 kỳ gần nhất') },
  { value: '12', label: t('12 kỳ gần nhất') },
  { value: 'custom', label: t('Chọn ngày') },
];

// Khoảng thời gian dùng chung cho mọi báo cáo theo kỳ công. Người không xem được kỳ công thì tính theo tháng.
export function usePeriodRange(initial: Preset = 'this'): { range: { from: string; to: string }; running: boolean; select: ReactNode } {
  const [preset, setPreset] = useState<Preset>(initial);
  const [custom, setCustom] = useState({ from: '', to: '' });
  const today = todayText();
  const current = useFetch<Period[]>('/att/periods').data?.find((p) => p.startDate <= today && p.endDate >= today);
  const now = current ? { from: current.startDate, to: current.endDate } : monthRange(today);
  const ranges = {
    this: now,
    previous: { from: shiftMonth(now.from, -1), to: shiftDate(now.from, -1) },
    custom,
  };
  const range = preset in ranges ? ranges[preset as keyof typeof ranges] : { from: shiftMonth(now.from, 1 - Number(preset)), to: now.to };
  // Bắt đầu chọn ngày từ khoảng đang xem.
  const change = (value: string) => {
    if (value === 'custom') setCustom(range);
    setPreset(value as Preset);
  };
  return {
    range,
    running: range.to >= today,
    select: (
      <>
        <Select value={preset} onValueChange={change}>
          <SelectTrigger className="h-8 w-full max-sm:col-span-2 sm:w-44" aria-label={t('Khoảng thời gian')}><SelectValue /></SelectTrigger>
          <SelectContent>{PRESETS.map((p) => <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>)}</SelectContent>
        </Select>
        {/* Khoảng ngày đã ghi ở tiêu đề trang; chỉ hiện ô ngày khi tự chọn. */}
        {preset === 'custom' ? <DateRangeFilter from={custom.from} to={custom.to} onFrom={(from) => from && setCustom({ ...custom, from })} onTo={(to) => to && setCustom({ ...custom, to })} /> : null}
      </>
    ),
  };
}

export const rangeText = ({ from, to }: { from: string; to: string }) => t('{from} đến {to}{x}', { from: fmtDate(from), to: fmtDate(to), x: '' });

// Chọn kỳ công cho các báo cáo theo kỳ; không chọn thì lấy kỳ đang chạy.
export function usePeriod(): { range: { from: string; to: string }; running: boolean; select: ReactNode } {
  const [periodId, setPeriodId] = useState('');
  const periods = useFetch<Period[]>('/att/periods');
  const today = todayText();
  const period = periods.data?.find((p) => String(p.id) === periodId) ?? periods.data?.find((p) => p.startDate <= today && p.endDate >= today);
  const range = period ? { from: period.startDate, to: period.endDate } : monthRange(today);
  const options = (periods.data ?? []).map((p) => ({ value: String(p.id), label: `${fmtDate(p.startDate)} – ${fmtDate(p.endDate)}` }));
  return {
    range,
    running: range.to >= today,
    select: <FilterSelect value={periodId} onChange={setPeriodId} options={options} placeholder={t('Kỳ hiện tại')} className="w-60" />,
  };
}
