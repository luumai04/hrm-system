import { useState, type ReactNode } from 'react';
import { t } from '@i18n';
import { FilterSelect } from '@/components/data/form';
import { fmtDate, monthRange, todayText } from '@/lib/format';
import { useFetch } from '@/lib/hooks';

interface Period {
  id: number;
  startDate: string;
  endDate: string;
}

// Hàng lọc của trang báo cáo: trên điện thoại xếp hai cột để không đẩy số liệu xuống dưới màn hình.
export function FilterBar({ children }: { children: ReactNode }) {
  return <div className="mb-4 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">{children}</div>;
}

// Chọn từ kỳ đến kỳ (tối đa 12 kỳ) để pivot, biểu đồ có chiều thời gian; mặc định là kỳ đang chạy.
export function usePeriodRange(): { range: { from: string; to: string }; running: boolean; select: ReactNode } {
  const [fromId, setFromId] = useState('');
  const [toId, setToId] = useState('');
  const periods = [...(useFetch<Period[]>('/att/periods').data ?? [])].sort((a, b) => a.startDate.localeCompare(b.startDate));
  const today = todayText();
  const current = periods.find((p) => p.startDate <= today && p.endDate >= today);
  const pick = (id: string) => periods.find((p) => String(p.id) === id) ?? current;
  const first = pick(fromId);
  const last = pick(toId);
  const [a, b] = first && last && first.startDate > last.startDate ? [last, first] : [first, last];
  const range = a && b ? { from: a.startDate, to: b.endDate } : monthRange(today);
  const options = periods.map((p) => ({ value: String(p.id), label: `${fmtDate(p.startDate)} – ${fmtDate(p.endDate)}` }));
  return {
    range,
    running: range.to >= today,
    select: (
      <>
        <FilterSelect value={fromId} onChange={setFromId} options={options} placeholder={t('Từ kỳ hiện tại')} className="w-full sm:w-56" />
        <span className="text-muted-foreground hidden text-sm sm:inline">{t('đến')}</span>
        <FilterSelect value={toId} onChange={setToId} options={options} placeholder={t('Đến kỳ hiện tại')} className="w-full sm:w-56" />
      </>
    ),
  };
}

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
