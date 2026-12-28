import { language, t } from '@i18n';

// Dấu thập phân theo ngôn ngữ: 1,5 trong tiếng Việt, 1.5 trong tiếng Anh. Ngày luôn là 31/12/2026.
const NUMBER_LOCALE = language() === 'en' ? 'en-US' : 'vi-VN';

const pad = (n: number) => String(n).padStart(2, '0');

export const toDateText = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayText = () => toDateText(new Date());

export const shiftDate = (date: string, days: number) => {
  const d = new Date(`${date}T00:00:00`);
  d.setDate(d.getDate() + days);
  return toDateText(d);
};

export const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00`) - Date.parse(`${from}T00:00:00`)) / 86_400_000);

// Thứ 2 của tuần chứa ngày.
export const weekStart = (date: string) => shiftDate(date, -((new Date(`${date}T00:00:00`).getDay() + 6) % 7));

export function monthRange(date: string) {
  const [year, month] = date.split('-').map(Number);
  return { from: `${year}-${pad(month)}-01`, to: toDateText(new Date(year, month, 0)) };
}

export const shiftMonth = (date: string, months: number) => {
  const [year, month] = date.split('-').map(Number);
  return toDateText(new Date(year, month - 1 + months, 1));
};

// Bỏ dấu để tìm kiếm: gõ "nguyen" vẫn ra "Nguyễn". Chữ đ không tách được khi chuẩn hóa nên đổi riêng.
export const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gi, 'd').toLowerCase();

export const fmtDate = (date?: string | null) => (date ? `${date.slice(8, 10)}/${date.slice(5, 7)}/${date.slice(0, 4)}` : '');
export const fmtDay = (date?: string | null) => (date ? `${date.slice(8, 10)}/${date.slice(5, 7)}` : '');
export const fmtMonth = (date: string) => t('Tháng {date}/{date2}', { date: Number(date.slice(5, 7)), date2: date.slice(0, 4) });
export const fmtDateTime = (at?: string | null) => (at ? `${fmtDate(at.slice(0, 10))} ${at.slice(11, 16)}` : '');
export const fmtTime = (at?: string | null) => (at ? at.slice(11, 16) : '');

const WEEKDAYS = [t('CN'), t('T2'), t('T3'), t('T4'), t('T5'), t('T6'), t('T7')];
export const weekdayOf = (date: string) => WEEKDAYS[new Date(`${date}T00:00:00`).getDay()];
export const LONG_WEEKDAYS = [t('Chủ nhật'), t('Thứ hai'), t('Thứ ba'), t('Thứ tư'), t('Thứ năm'), t('Thứ sáu'), t('Thứ bảy')];
export const fmtLongDate = (date: string) => `${LONG_WEEKDAYS[new Date(`${date}T00:00:00`).getDay()]}, ${fmtDate(date)}`;
export const isWeekend = (date: string) => [0, 6].includes(new Date(`${date}T00:00:00`).getDay());

export const fmtSeniority = (s?: { years: number; months: number } | null) => (s ? t('{x}{months} tháng', { x: s.years ? t('{years} năm ', { years: s.years }) : '', months: s.months }) : '');

// Cùng cách tính với core/policy.ts seniority, dùng cho bảng nhân viên.
export function seniorityText(joinDate: string, endDate = todayText()) {
  const [y1, m1, d1] = joinDate.split('-').map(Number);
  const [y2, m2, d2] = endDate.split('-').map(Number);
  const months = Math.max(0, (y2 - y1) * 12 + (m2 - m1) - (d2 < d1 ? 1 : 0));
  return fmtSeniority({ years: Math.floor(months / 12), months: months % 12 });
}

// Mức lương hiển thị theo triệu đồng, bỏ trống là "Thỏa thuận".
export const fmtSalaryRange = (min?: number | null, max?: number | null) => {
  const m = (n: number) => t('{n} triệu', { n: (n / 1_000_000).toLocaleString(NUMBER_LOCALE, { maximumFractionDigits: 1 }) });
  if (min && max) return `${m(min)} – ${m(max)}`;
  if (min) return t('Từ {min}', { min: m(min) });
  if (max) return t('Đến {max}', { max: m(max) });
  return t('Thỏa thuận');
};

export const fmtNumber = (n: number | null | undefined, digits = 2) =>
  n === null || n === undefined ? '' : n.toLocaleString(NUMBER_LOCALE, { maximumFractionDigits: digits });

export const initials = (name = '') =>
  name
    .trim()
    .split(/\s+/)
    .slice(-2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();
