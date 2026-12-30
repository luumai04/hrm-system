// Ngày và giờ gõ tay. Ngày gõ theo dd/mm/yyyy, giờ theo 24h; hệ thống vẫn giữ YYYY-MM-DD và HH:mm.
const pad = (text: string) => text.padStart(2, '0');

export function parseDateText(text: string): string | null {
  const value = text.trim();
  const iso = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const typed = value.match(/^(\d{1,2})[/.\- ](\d{1,2})[/.\- ](\d{4})$/) ?? value.match(/^(\d{2})(\d{2})(\d{4})$/);
  const [year, month, day] = iso ? [iso[1], iso[2], iso[3]] : typed ? [typed[3], pad(typed[2]), pad(typed[1])] : [];
  if (!year) return null;
  // Loại ngày không có thật như 31/02: Date tự đẩy sang tháng sau nên so lại từng phần.
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  const real = date.getUTCFullYear() === Number(year) && date.getUTCMonth() === Number(month) - 1 && date.getUTCDate() === Number(day);
  return real ? `${year}-${month}-${day}` : null;
}

export function parseTimeText(text: string): string | null {
  const match = text.trim().match(/^(\d{1,2})[:h.](\d{2})(?::\d{2})?$/) ?? text.trim().match(/^(\d{1,2})(\d{2})$/);
  if (!match || Number(match[1]) > 23 || Number(match[2]) > 59) return null;
  return `${pad(match[1])}:${match[2]}`;
}

// Tự thêm dấu gạch khi đang gõ tới, vì bàn phím số trên điện thoại không có phím này; đang xóa thì để nguyên.
export const autoSlash = (next: string, previous: string) => (next.length > previous.length && /^\d{2}(\/\d{2})?$/.test(next) ? `${next}/` : next);
export const autoColon = (next: string, previous: string) => (next.length > previous.length && /^\d{2}$/.test(next) ? `${next}:` : next);
