// Toàn hệ thống chạy giờ Việt Nam (BR-ATT-08), không phụ thuộc múi giờ máy chủ.
const formatter = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Ho_Chi_Minh',
  dateStyle: 'short',
  timeStyle: 'medium',
});

let fixedNow: string | null = null;

// Dùng trong test: setClock('2026-10-30 08:00:00'), setClock(null) để trả về giờ thật.
export const setClock = (value: string | null) => {
  fixedNow = value;
};

export const nowStr = () => fixedNow ?? formatter.format(new Date());
export const today = () => nowStr().slice(0, 10);
export const nowTime = () => nowStr().slice(11, 16);

const toUtc = (date: string) => new Date(`${date}T00:00:00Z`);
const fromUtc = (d: Date) => d.toISOString().slice(0, 10);
const atUtc = (at: string) => new Date(`${at.replace(' ', 'T')}Z`).getTime();

export const addDays = (date: string, days: number) => fromUtc(new Date(toUtc(date).getTime() + days * 86400000));
export const diffDays = (from: string, to: string) => Math.round((toUtc(to).getTime() - toUtc(from).getTime()) / 86400000);
export const addMinutes = (at: string, minutes: number) =>
  new Date(atUtc(at) + minutes * 60000).toISOString().slice(0, 19).replace('T', ' ');
export const minutesBetween = (from: string, to: string) => Math.round((atUtc(to) - atUtc(from)) / 60000);

export function eachDay(from: string, to: string) {
  const days: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);
  return days;
}

// Thứ 2 = 1 ... Chủ nhật = 7.
export const weekday = (date: string) => toUtc(date).getUTCDay() || 7;

export const toMin = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
export const fromMin = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

export const dm = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}`;
export const dmy = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}/${date.slice(0, 4)}`;
export const my = (date: string) => `${date.slice(5, 7)}/${date.slice(0, 4)}`;

export const lastDayOfMonth = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();
// Cùng ngày của n tháng sau; tháng ngắn hơn thì lấy ngày cuối tháng.
export function addMonths(date: string, n: number) {
  const index = Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1 + n;
  const [year, month] = [Math.floor(index / 12), (index % 12) + 1];
  const pad = (v: number) => String(v).padStart(2, '0');
  return `${year}-${pad(month)}-${pad(Math.min(Number(date.slice(8, 10)), lastDayOfMonth(year, month)))}`;
}
export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
export const roundHalf = (n: number) => Math.round(n * 2) / 2;
