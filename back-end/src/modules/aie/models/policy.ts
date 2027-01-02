import { createStateMachine } from '../../../shared/state-machine.ts';
import type { CvProfile } from './ai-output.ts';

export type ModelKind = 'LLM' | 'EMBEDDING';
export type ModelStatus = 'UNTESTED' | 'READY' | 'ERROR';
export type MatchLevel = 'EXCEEDS' | 'MEETS' | 'PARTIAL' | 'NOT_MET' | 'UNKNOWN';
// WAITING_CONFIRM thêm so với AIE mục 6.4: hồ sơ upload hàng loạt chỉ trích xuất, HR xác nhận rồi mới chấm (REC mục 6.2).
export type EvaluationStatus = 'QUEUED' | 'PROCESSING' | 'WAITING_CRITERIA' | 'WAITING_CONFIRM' | 'REVIEW' | 'CONFIRMED' | 'FAILED' | 'SUPERSEDED';

export const STATUS_LABELS: Record<EvaluationStatus, string> = {
  QUEUED: 'Chờ xử lý',
  PROCESSING: 'Đang xử lý',
  WAITING_CRITERIA: 'Chờ tiêu chí',
  WAITING_CONFIRM: 'Chờ xác nhận hồ sơ',
  REVIEW: 'Chờ HR xem',
  CONFIRMED: 'Đã xác nhận',
  FAILED: 'Lỗi',
  SUPERSEDED: 'Đã thay thế',
};

const ACTIVE: EvaluationStatus[] = ['QUEUED', 'PROCESSING', 'WAITING_CRITERIA', 'WAITING_CONFIRM', 'REVIEW', 'CONFIRMED', 'FAILED'];

export const EVALUATION_ERRORS: Record<string, string> = {
  'MSG-AIE-01': 'Không đọc được nội dung CV. Hãy kiểm tra tệp và tải lại.',
  'MSG-AIE-04': "Chưa đánh giá được do lỗi hệ thống AI. Bấm 'Chạy lại' hoặc đánh giá thủ công.",
};

// AIE mục 6.4. Lượt tiếp tục sau khi chờ quay lại hàng đợi, để vẫn giữ giới hạn số lượt song song.
export const evaluationMachine = createStateMachine<EvaluationStatus, 'START' | 'REQUEUE' | 'WAIT_CRITERIA' | 'WAIT_CONFIRM' | 'RESUME' | 'FINISH' | 'ERROR' | 'CONFIRM' | 'REOPEN' | 'SUPERSEDE'>('Lượt đánh giá', {
  START: { from: ['QUEUED'], to: 'PROCESSING' },
  REQUEUE: { from: ['PROCESSING'], to: 'QUEUED' },
  WAIT_CRITERIA: { from: ['PROCESSING'], to: 'WAITING_CRITERIA' },
  WAIT_CONFIRM: { from: ['PROCESSING'], to: 'WAITING_CONFIRM' },
  RESUME: { from: ['WAITING_CRITERIA', 'WAITING_CONFIRM'], to: 'QUEUED' },
  FINISH: { from: ['PROCESSING'], to: 'REVIEW' },
  ERROR: { from: ['PROCESSING'], to: 'FAILED' },
  CONFIRM: { from: ['REVIEW'], to: 'CONFIRMED' },
  REOPEN: { from: ['CONFIRMED'], to: 'REVIEW' },
  SUPERSEDE: { from: ACTIVE, to: 'SUPERSEDED' },
}, STATUS_LABELS);

// Mức ≥ "Đáp ứng một phần" phải có bằng chứng (BR-AIE-06). "Không đáp ứng" cũng vậy: CV không nhắc tới là "Không đủ thông tin" (chốt 13/12/2026).
const NEEDS_EVIDENCE: MatchLevel[] = ['EXCEEDS', 'MEETS', 'PARTIAL', 'NOT_MET'];
export const MET_LEVELS: MatchLevel[] = ['EXCEEDS', 'MEETS'];
const UNMET_LEVELS: MatchLevel[] = ['NOT_MET', 'UNKNOWN'];

export type ScoreMap = Record<MatchLevel, number>;

// BR-AIE-06: CV gửi đi có số dòng, mô hình trả số dòng làm bằng chứng; code lấy đúng dòng đó nên lỗi OCR, dấu hay
// xuống dòng không làm mất bằng chứng như khi so khớp nguyên văn (chốt 13/12/2026).
export function numberLines(text: string) {
  const lines = text.split('\n').map((line) => line.trim()).filter(Boolean);
  return { lines, text: lines.map((line, i) => `[${i + 1}] ${line}`).join('\n') };
}
export const evidenceOf = (lineNumbers: number[], lines: string[]) => [...new Set(lineNumbers)].filter((n) => n >= 1 && n <= lines.length).map((n) => lines[n - 1]);
// Số năm kinh nghiệm do code cộng từ các mục kinh nghiệm (BR-AIE-07, experienceResult) nên không đi qua bước này.
export const settleLevel = (level: MatchLevel, evidence: string[]): MatchLevel => (!evidence.length && NEEDS_EVIDENCE.includes(level) ? 'UNKNOWN' : level);

// BR-AIE-07.
export function experienceLevel(months: number, requiredMonths: number): MatchLevel {
  const ratio = months / requiredMonths;
  if (ratio >= 1.5) return 'EXCEEDS';
  if (ratio >= 1) return 'MEETS';
  return ratio >= 0.5 ? 'PARTIAL' : 'NOT_MET';
}

// Chốt 15/12/2026 (aie-5): mô hình phân loại mục kinh nghiệm đúng vai trò hay vai trò gần, code cộng tháng và viết lý do.
// - Chỉ cộng tháng các mục đúng vai trò; mục thiếu năm mà phần cộng được chưa đủ thì "Không đủ thông tin".
// - Có mục vai trò gần thì tối thiểu "Một phần" (quy tắc ngành gần ở lời nhắc), không bao giờ được nâng lên "Đáp ứng".
// - Lý do do code viết để không mâu thuẫn với mức: mô hình hay tính sai số tháng.
export function experienceResult(same: ExperiencePeriod[], adjacent: number, requiredMonths: number, currentMonth: string, internships = 0): { level: MatchLevel; reason: string } {
  const months = experienceMonths(same, currentMonth);
  const computed = experienceLevel(months, requiredMonths);
  const undated = same.some((p) => !p.fromYear || (!p.isCurrent && !p.toYear)) && !MET_LEVELS.includes(computed);
  const dated: MatchLevel = undated ? 'UNKNOWN' : computed;
  const raised = adjacent > 0 && (dated === 'NOT_MET' || dated === 'UNKNOWN');
  const level: MatchLevel = raised ? 'PARTIAL' : dated;
  const parts = [`Cộng được ${months} tháng làm đúng vai trò; yêu cầu tối thiểu ${requiredMonths} tháng.`];
  if (undated) parts.push('Có mục kinh nghiệm không ghi đủ năm nên chưa cộng được.');
  if (internships) parts.push(`Không tính ${internships} mục thực tập.`);
  if (adjacent) parts.push(`Có ${adjacent} mục kinh nghiệm ở vai trò gần${raised ? ' nên tính đáp ứng một phần' : ''}.`);
  return { level, reason: parts.join(' ') };
}

// Chốt 16/12/2026: số năm kinh nghiệm không tính thực tập, trừ khi mức yêu cầu của tiêu chí ghi rõ có tính.
const INTERNSHIP = /intern|trainee|apprentice|thực tập|học việc/iu;
export const isInternship = (period: ExperiencePeriod) => INTERNSHIP.test(period.title ?? '');
const countsInternship = (criterionLevel: string | null) => /thực tập|intern/iu.test(criterionLevel ?? '');

// Số tháng đi làm của ứng viên, hiện ở hồ sơ và bảng tổng hợp.
export const workMonths = (experience: ExperiencePeriod[], currentMonth: string) => experienceMonths(experience.filter((p) => !isInternship(p)), currentMonth);

// Phần chung của chấm thường và chấm nhanh AIE-04: tiêu chí không hỏi số năm thì null, giữ kết luận của mô hình.
export function experienceDecision(decision: { requiredMonths: number | null; relevantExperience: number[]; adjacentExperience: number[] }, experience: ExperiencePeriod[], currentMonth: string, criterionLevel: string | null = null) {
  if (!decision.requiredMonths) return null;
  // Mô hình trả số của mục KN, đếm từ 1.
  const pick = (numbers: number[]) => [...new Set(numbers)].flatMap((n) => (experience[n - 1] ? [experience[n - 1]] : []));
  const picked = pick(decision.relevantExperience);
  const internships = countsInternship(criterionLevel) ? [] : picked.filter(isInternship);
  const same = picked.filter((p) => !internships.includes(p));
  const adjacent = pick(decision.adjacentExperience).filter((p) => !picked.includes(p) && (countsInternship(criterionLevel) || !isInternship(p))).length;
  // Mô hình có chỉ mục nhưng không mục nào tồn tại: không biết mục nào, không được kết luận 0 tháng.
  if (!picked.length && !adjacent && decision.relevantExperience.length + decision.adjacentExperience.length > 0) {
    return { level: 'UNKNOWN' as MatchLevel, reason: 'Không xác định được mục kinh nghiệm nào trên CV ứng với tiêu chí này.' };
  }
  return experienceResult(same, adjacent, decision.requiredMonths, currentMonth, internships.length);
}

export interface ExperiencePeriod {
  title?: string | null;
  fromYear: number | null;
  fromMonth: number | null;
  toYear: number | null;
  toMonth: number | null;
  isCurrent: boolean;
}

// BR-AIE-03: thiếu tháng thì lấy khoảng ngắn nhất, khoảng chồng nhau chỉ tính một lần.
export function experienceMonths(periods: ExperiencePeriod[], currentMonth: string) {
  const now = Number(currentMonth.slice(0, 4)) * 12 + Number(currentMonth.slice(5, 7)) - 1;
  const ranges = periods.flatMap((p) => {
    if (!p.fromYear) return [];
    const start = p.fromYear * 12 + (p.fromMonth ?? 12) - 1;
    const end = p.isCurrent ? now : p.toYear ? p.toYear * 12 + (p.toMonth ?? 1) - 1 : null;
    return end === null || end < start ? [] : [[start, end] as const];
  });
  let total = 0;
  let covered = -Infinity;
  for (const [start, end] of ranges.toSorted((a, b) => a[0] - b[0])) {
    const from = Math.max(start, covered + 1);
    if (end >= from) total += end - from + 1;
    covered = Math.max(covered, end);
  }
  return total;
}

// aie-9: ứng viên tự ghi "8 năm kinh nghiệm" mà các mục chỉ cộng được 52 tháng thì lời khai về quy mô, vai trò trên CV đó không đủ căn cứ cho mức Vượt.
// Chỉ kết luận khi chênh hơn 1 năm, đã tính khoảng dài nhất có thể và mọi mục đều có mốc thời gian.
const CLAIMED_YEARS = /(?<![\d.,])(\d{1,2}(?:[.,]\d)?)\s*\+?\s*(?:năm\s+kinh nghiệm|years?\s+(?:of\s+)?experience)/giu;
export function claimedYearsConflict(cv: string, experience: ExperiencePeriod[], currentMonth: string) {
  const years = Math.max(0, ...[...cv.matchAll(CLAIMED_YEARS)].map((m) => Number(m[1].replace(',', '.'))));
  if (!years || !experience.length || experience.some((p) => !p.fromYear || (!p.isCurrent && !p.toYear))) return null;
  const months = experienceMonths(experience.map((p) => ({ ...p, fromMonth: p.fromMonth ?? 1, toMonth: p.toMonth ?? 12 })), currentMonth);
  return years * 12 > months + 12 ? { years, months } : null;
}

const HIDDEN = '[ẨN]';
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const PHONE = /(?<!\d)(?:\+?84|0)(?:[\s.-]?\d){8,10}(?!\d)/g;
const SOCIAL = /(?:https?:\/\/)?(?:www\.)?(?:linkedin\.com|facebook\.com|fb\.com|github\.com|twitter\.com|x\.com|zalo\.me|instagram\.com|tiktok\.com)\/\S*/gi;
const PERSONAL_LINE = /(?<!\p{L})(họ và tên|họ tên|full name|ngày sinh|năm sinh|date of birth|dob|tuổi|age|giới tính|gender|sex|hôn nhân|tình trạng hôn nhân|marital status|địa chỉ|nơi ở|quê quán|address|số cccd|cccd|cmnd|căn cước|chứng minh nhân dân|hộ chiếu|passport|id card|national id)(\s*[:：]\s*)[^\n]*/giu;
const ID_NUMBER = /(?<!\d)\d{12}(?!\d)/g; // Số CCCD 12 chữ số đứng một mình.
const NAME_LINE = /(?<!\p{L})(?:họ và tên|họ tên|full name|name)\s*[:：]\s*([^\n]+)/iu;
const NAME_LIKE = /^(?:\p{Lu}[\p{L}'-]*\s+){1,5}\p{Lu}[\p{L}'-]*$/u;
const AGE = /(?<!\d)\d{2}\s*tuổi/giu;

export function findContacts(text: string) {
  return { email: text.match(EMAIL)?.[0] ?? null, phone: text.match(PHONE)?.[0] ?? null };
}

export const maskContacts = (text: string) => text.replace(EMAIL, HIDDEN).replace(PHONE, HIDDEN);

// Dòng viết hoa từng chữ nhưng không phải họ tên: chức danh ("Fresher Business Analyst"), tiêu đề mục, dòng liên hệ.
const NOT_NAME = /\d|@|https?:|(?<!\p{L})(?:cv|curriculum|vitae|resume|profile|analyst|developer|engineer|intern|fresher|junior|senior|middle|manager|designer|tester|leader|specialist|consultant|executive|officer|business|marketing|sales|accountant|hồ sơ|lý lịch|chuyên viên|nhân viên|thực tập|kỹ sư|kế toán|trưởng|giám đốc|ứng tuyển|thông tin|mục tiêu|học vấn|kinh nghiệm|kỹ năng|liên hệ|giới thiệu)(?!\p{L})/iu;
const NAME_LINES = 5; // Họ tên nằm trong vài dòng đầu CV; tìm xa hơn dễ bắt nhầm tên công ty, tên trường.

// "NGUYỄN MINH ANH" thành "Nguyễn Minh Anh" để lưu vào hồ sơ ứng viên.
export function nameCase(name: string) {
  const trimmed = name.trim().replace(/\s+/g, ' ');
  if (trimmed !== trimmed.toLocaleUpperCase('vi')) return trimmed;
  return trimmed.toLocaleLowerCase('vi').replace(/(^|\s)(\p{L})/gu, (_, space: string, letter: string) => space + letter.toLocaleUpperCase('vi'));
}

// Họ tên tìm bằng code, không cần mô hình: dòng có nhãn "Họ tên:", không có thì một trong vài dòng đầu trông như tên người.
export function findName(text: string) {
  const labelled = NAME_LINE.exec(text)?.[1]?.trim();
  if (labelled && !NOT_NAME.test(labelled)) return nameCase(labelled);
  const lines = text.split('\n').map((line) => line.trim()).filter(Boolean).slice(0, NAME_LINES);
  const line = lines.find((l) => NAME_LIKE.test(l) && !NOT_NAME.test(l));
  return line ? nameCase(line) : null;
}

// Tên ngôn ngữ thống nhất tiếng Việt; chứng chỉ (IELTS, JLPT...) chuyển vào trình độ.
const LANGUAGE_NAMES: [RegExp, string][] = [
  [/^(?:tiếng\s+)?(?:anh|english)$/iu, 'Tiếng Anh'],
  [/^(?:tiếng\s+)?(?:nhật|japanese)$/iu, 'Tiếng Nhật'],
  [/^(?:tiếng\s+)?(?:trung|hoa|chinese|mandarin)$/iu, 'Tiếng Trung'],
  [/^(?:tiếng\s+)?(?:hàn|korean)$/iu, 'Tiếng Hàn'],
  [/^(?:tiếng\s+)?(?:pháp|french)$/iu, 'Tiếng Pháp'],
  [/^(?:tiếng\s+)?(?:đức|german)$/iu, 'Tiếng Đức'],
  [/^(?:tiếng\s+)?(?:việt|vietnamese)$/iu, 'Tiếng Việt'],
];
const LANGUAGE_TESTS: [RegExp, string][] = [
  [/\b(?:ielts|toeic|toefl|vstep|cambridge|pte)\b/i, 'Tiếng Anh'],
  [/\b(?:jlpt|nat-test)\b/i, 'Tiếng Nhật'],
  [/\b(?:hsk|tocfl)\b/i, 'Tiếng Trung'],
  [/\btopik\b/i, 'Tiếng Hàn'],
  [/\b(?:delf|dalf|tcf)\b/i, 'Tiếng Pháp'],
];
export function normalizeLanguage({ language, level }: { language: string; level: string | null }) {
  const name = language.trim();
  const test = LANGUAGE_TESTS.find(([pattern]) => pattern.test(name));
  if (test) return { language: test[1], level: level?.toLowerCase().includes(name.toLowerCase()) ? level : [name, level].filter(Boolean).join(' ') };
  return { language: LANGUAGE_NAMES.find(([pattern]) => pattern.test(name))?.[1] ?? name, level };
}

// Nhiều CV ghi ngày sinh và nơi ở không nhãn, chung dòng với email, SĐT ở đầu trang.
const HEADER_LINES = 10;
const BIRTH_DATE = /(?<![\d/.-]|[-–]\s*)\d{1,2}[/.-]\d{1,2}[/.-](?:19[5-9]\d|200\d|201[01])(?![\d/.-]|\s*[-–])/g;
const PLACE = /^(?:[\p{Lu}\d][\p{L}\d./-]*\s*)+(?:,\s*(?:[\p{Lu}\d][\p{L}\d./-]*\s*)+)+$/u;
function maskHeader(text: string) {
  return text
    .split('\n')
    .map((line, i) => {
      if (i >= HEADER_LINES) return line;
      const masked = line.replace(BIRTH_DATE, HIDDEN);
      const rest = masked.replaceAll(HIDDEN, '').replace(/[|•·]/g, ' ').trim();
      return masked.includes(HIDDEN) && PLACE.test(rest) && !NOT_NAME.test(rest.replace(/\d/g, '')) ? HIDDEN : masked;
    })
    .join('\n');
}

// BR-AIE-05. Ảnh không có trong văn bản nên không cần xử lý ở đây. names: họ tên đã biết (HR nhập, AI trích); thêm tên code tự tìm.
export function maskPersonal(text: string, names: (string | null | undefined)[]) {
  const masked = maskHeader(maskContacts(text.replace(ID_NUMBER, HIDDEN)).replace(SOCIAL, HIDDEN).replace(PERSONAL_LINE, `$1$2${HIDDEN}`).replace(AGE, HIDDEN));
  const known = [...new Set([...names, findName(text)].map((n) => n?.trim()).filter((n): n is string => Boolean(n) && n !== HIDDEN))];
  return known.reduce((out, name) => out.replace(new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'giu'), HIDDEN), masked);
}

// BR-AIE-02: sai định dạng thì để trống.
export const validEmail = (value: string | null) => (value && /^[\w.+-]+@[\w-]+(?:\.[\w-]+)+$/.test(value.trim()) ? value.trim() : null);
export function validPhone(value: string | null) {
  const digits = value?.replace(/[\s.-]/g, '').replace(/^\+?84/, '0') ?? '';
  return /^0\d{9}$/.test(digits) ? digits : null;
}

const MAX_CHUNK_WORDS = 350; // Khoảng 500 token (AIE mục 9.1, bước 5).

const isHeading = (line: string) => /\p{L}/u.test(line) && line.split(/\s+/).length <= 6 && line === line.toLocaleUpperCase('vi');

// Chia theo mục của CV: dòng trống hoặc tiêu đề viết hoa mở mục mới.
export function splitChunks(text: string) {
  const sections: string[][] = [[]];
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    const section = sections[sections.length - 1];
    if (!line) {
      if (section.length && !(section.length === 1 && isHeading(section[0]))) sections.push([]);
      continue;
    }
    if (isHeading(line) && section.length) sections.push([line]);
    else section.push(line);
  }
  return sections.flatMap((lines) => {
    const words = lines.join('\n').split(/\s+/).filter(Boolean);
    if (words.length <= MAX_CHUNK_WORDS) return words.length ? [lines.join('\n')] : [];
    const parts: string[] = [];
    for (let i = 0; i < words.length; i += MAX_CHUNK_WORDS) parts.push(words.slice(i, i + MAX_CHUNK_WORDS).join(' '));
    return parts;
  });
}

// aie-9 (chốt 28/12/2026): mức yêu cầu ghi rõ cả ba mức để lúc chấm mô hình không phải tự đoán thế nào là Vượt hay Một phần.
export const LEVEL_MAX = 500;
export function composeLevel(levels: { meets: string; exceeds: string; partial: string }) {
  const parts = ([['', levels.meets], ['Vượt: ', levels.exceeds], ['Một phần: ', levels.partial]] as const).map(([label, text]) => [label, text.trim()] as const).filter(([, text]) => text);
  const room = Math.floor((LEVEL_MAX - 25) / Math.max(parts.length, 1));
  const clip = (text: string) => (text.length <= room ? text : text.slice(0, room).replace(/\s+\S*$/, ''));
  return parts.map(([label, text]) => `${label}${clip(text).replace(/[.;,\s]+$/, '')}.`).join(' ').replace(/\.$/, (dot) => (parts.length > 1 || levels.meets.trim().endsWith('.') ? dot : ''));
}
// Con số có trong mức yêu cầu mà JD không nêu là do AI đề xuất, HR phải thấy để duyệt.
export function proposedNumbers(level: string, jd: string) {
  const numbers = (text: string) => [...new Set((text.match(/\d+(?:[.,]\d+)?/g) ?? []).map((n) => n.replace(',', '.')))];
  const known = new Set(numbers(jd));
  return numbers(level).filter((n) => !known.has(n));
}

// BR-AIE-04: mô hình đề xuất tùy ý, code bảo đảm tổng đúng 100 và mỗi tiêu chí ít nhất 1%.
export function normalizeWeights(weights: number[]) {
  const total = weights.reduce((sum, w) => sum + Math.max(w, 0), 0);
  const exact = weights.map((w) => (total ? (Math.max(w, 0) * 100) / total : 100 / weights.length));
  const result = exact.map((w) => Math.max(1, Math.floor(w)));
  const byFraction = exact.map((w, i) => ({ i, rest: w - Math.floor(w) })).sort((a, b) => b.rest - a.rest);
  for (let n = 0; result.reduce((sum, w) => sum + w, 0) < 100; n += 1) result[byFraction[n % byFraction.length].i] += 1;
  while (result.reduce((sum, w) => sum + w, 0) > 100) result[result.indexOf(Math.max(...result))] -= 1;
  return result;
}

// Thử Gemini thật 23/12/2026: mô hình đánh Bắt buộc cả dòng JD không ghi rõ ("Thành thạo TypeScript", "Có xe máy").
// Bắt buộc chỉ khi dòng JD mà tiêu chí lấy ra có chữ bắt buộc và không có chữ ưu tiên; phân vân thì Ưu tiên.
const REQUIRED_MARKS = /bắt buộc|(^|[^\p{L}])phải([^\p{L}]|$)|tối thiểu|ít nhất|\bmust\b|\brequired\b/iu;
const PREFERRED_MARKS = /ưu tiên|lợi thế|điểm cộng|nice to have|\bpreferred\b|\bplus\b/iu;
export const explicitKind = (kind: 'REQUIRED' | 'PREFERRED', source: string): 'REQUIRED' | 'PREFERRED' =>
  kind === 'REQUIRED' && REQUIRED_MARKS.test(source) && !PREFERRED_MARKS.test(source) ? 'REQUIRED' : 'PREFERRED';

// Thử Gemini thật 23/12/2026: AI báo đã bỏ yêu cầu phân biệt mà vẫn để dòng đó trong JD, nên code bỏ thêm một lần.
// "Nam" chỉ tính là giới tính khi đứng đầu dòng và theo sau là dấu câu hoặc dưới/trên/từ/tuổi/cao, để không bắt miền Nam, Việt Nam, Nam Định.
const BIASED = /(?<!\p{L})(tuổi|năm sinh|giới tính|nữ|phụ nữ|nam giới|ngoại hình|ưa nhìn|chiều cao|cân nặng|hôn nhân|độc thân|kết hôn|lập gia đình|sinh con|quê quán|quê ở|tôn giáo)(?!\p{L})/iu;
const MALE = /^nam(?=\s*[,.;:/]|\s+(dưới|trên|từ|tuổi|cao)(?!\p{L})|$)/iu;
const unbullet = (line: string) => line.trim().replace(/^[-–•*]\s*/, '');
export const isBiased = (text: string) => BIASED.test(text) || MALE.test(unbullet(text));
export function dropBiased(text: string) {
  const lines = text.split('\n');
  const removed = lines.filter((l) => l.trim() && isBiased(l)).map(unbullet);
  return { text: lines.filter((l) => !(l.trim() && isBiased(l))).join('\n'), removed };
}
// Câu phân biệt trong bản nháp (Trưởng phòng hay viết liền một đoạn) để báo đúng câu đã bỏ.
export const biasedSentences = (text: string) => text.split(/\n|(?<=[.;])\s+/).map(unbullet).filter((s) => s && isBiased(s));

// aie-9: JD đánh số từng dòng để AI ghi tiêu chí lấy từ dòng nào; code dò dòng yêu cầu bị bỏ sót (thử 28/12/2026: AI bỏ quên dòng Jira, TestRail).
export interface JdLine {
  number: number;
  text: string;
  required: boolean;
}
export function jdLines(description: string | null, requirements: string | null): JdLine[] {
  const split = (text: string | null) => (text ?? '').split('\n').map(unbullet).filter(Boolean);
  const described = split(description);
  return [...described, ...split(requirements)].map((text, i) => ({ number: i + 1, text, required: i >= described.length }));
}
export function uncoveredLines(lines: JdLine[], sources: number[][]) {
  const covered = new Set(sources.flat());
  return lines.filter((l) => l.required && !covered.has(l.number) && !l.text.endsWith(':') && !isBiased(l.text));
}

// aie-9: lời nhắc dặn rồi AI vẫn hay viết mức quá cứng, nên code dò dấu hiệu và gửi lại đúng các dòng đó để AI viết lại.
const VAGUE = /thành thạo|vững|xuất sắc|bài bản|chuyên nghiệp|phức tạp/iu;
const COUNTED = /\d+\s*(?:trong|trên|\/)\s*\d*|ít nhất \d|từ \d|một trong/iu;
// Số dự án chỉ đếm nơi đã làm, không phải cho chọn bớt việc.
const PROJECTS = /(?:(?:từ|ít nhất|tối thiểu)\s+)?(\d+)\s+dự án/giu;
export function rigidReasons(c: { name: string; groupName: string; meets: string; exceeds: string; partial: string; interviewOnly: boolean }, jd = '') {
  // Số năm kinh nghiệm do code tính mức; tiêu chí Chỉ PV không chấm từ CV.
  if (c.interviewOnly || /tối thiểu \d+ (?:năm|tháng)/iu.test(c.meets)) return [];
  const degree = c.groupName === 'Học vấn';
  const either = /\shoặc\s/iu.test(c.meets);
  const tasks = c.meets.replace(PROJECTS, '');
  const projects = (text: string) => [...text.matchAll(PROJECTS)].map((m) => m[1]);
  const reasons: string[] = [];
  if (VAGUE.test(`${c.meets} ${c.exceeds}`)) reasons.push('có chữ không kiểm được trên CV');
  if (!degree && !COUNTED.test(tasks) && (/(?<!\p{L})(?:cả|đủ|đầy đủ|toàn bộ)(?!\p{L})/iu.test(c.meets) || (/,.*\svà\s/u.test(c.meets)))) reasons.push('mức Đáp ứng đòi đủ mọi mục');
  if (/kỹ thuật|phương pháp/iu.test(c.meets) && !either) reasons.push('mức Đáp ứng đòi gọi tên kỹ thuật, chưa ghi việc hoặc số lượng thay thế được');
  if (projects(c.meets).some((n) => !projects(jd).includes(n))) reasons.push('mức Đáp ứng đòi số dự án mà JD không nêu');
  if (!degree && !c.exceeds.trim()) reasons.push('thiếu mức Vượt');
  return reasons;
}

// Chốt 28/12/2026: mỗi tiêu chí tối đa 20% để lệch một mức không kéo cả hồ sơ; ít hơn 5 tiêu chí thì trần nới vừa đủ tổng 100.
const WEIGHT_CAP = 20;
export function capWeights(weights: number[]) {
  const original = normalizeWeights(weights);
  const result = [...original];
  const cap = Math.max(WEIGHT_CAP, Math.ceil(100 / result.length));
  for (;;) {
    const heaviest = result.indexOf(Math.max(...result));
    if (result[heaviest] <= cap) return result;
    // Phần dư chia cho tiêu chí còn dưới trần, giữ tỷ lệ giữa chúng.
    const room = result.map((_, i) => i).filter((i) => result[i] < cap);
    const next = room.reduce((a, b) => (result[b] / original[b] < result[a] / original[a] ? b : a));
    result[heaviest] -= 1;
    result[next] += 1;
  }
}

// Trọng số gợi ý tổng 100 và mọi tiêu chí Bắt buộc nặng hơn mọi tiêu chí Ưu tiên: chuyển dần từng điểm từ Ưu tiên nặng nhất sang Bắt buộc nhẹ nhất.
export function requiredFirst(weights: number[], kinds: ('REQUIRED' | 'PREFERRED')[]) {
  const result = normalizeWeights(weights);
  const indexes = (kind: 'REQUIRED' | 'PREFERRED') => result.map((_, i) => i).filter((i) => kinds[i] === kind);
  const required = indexes('REQUIRED');
  const preferred = indexes('PREFERRED');
  if (!required.length || !preferred.length) return result;
  for (;;) {
    const lightest = required.reduce((a, b) => (result[b] < result[a] ? b : a));
    const heaviest = preferred.reduce((a, b) => (result[b] > result[a] ? b : a));
    if (result[lightest] > result[heaviest] || result[heaviest] <= 1) return result;
    result[heaviest] -= 1;
    result[lightest] += 1;
  }
}

// Chốt 13/12/2026: tiêu chí "Chỉ PV" không chấm từ CV; trọng số các tiêu chí còn lại chia lại cho đủ 100.
export function cvCriteria<C extends { weight: number; interviewOnly: boolean }>(criteria: C[]): C[] {
  const kept = criteria.filter((c) => !c.interviewOnly);
  const weights = normalizeWeights(kept.map((c) => c.weight));
  return kept.map((c, i) => ({ ...c, weight: weights[i] }));
}

// Chốt 15/12/2026: tiêu chí bắt buộc hoặc có trọng số từ 15% chấm riêng một lượt để giữ độ chính xác ở chỗ ảnh hưởng nhiều
// tới điểm và cảnh báo; tiêu chí ưu tiên còn lại gộp theo nhóm, mỗi lượt tối đa 4 tiêu chí, để bớt lượt gọi mô hình.
export const SOLO_WEIGHT = 15;
const UNIT_SIZE = 4;
export function matchUnits<C extends { kind: 'REQUIRED' | 'PREFERRED'; weight: number; groupName: string }>(criteria: C[]): C[][] {
  const solo = (c: C) => c.kind === 'REQUIRED' || c.weight >= SOLO_WEIGHT;
  const groups = Map.groupBy(criteria.filter((c) => !solo(c)), (c) => c.groupName);
  const grouped = [...groups.values()].flatMap((items) => Array.from({ length: Math.ceil(items.length / UNIT_SIZE) }, (_, i) => items.slice(i * UNIT_SIZE, (i + 1) * UNIT_SIZE)));
  return [...criteria.filter(solo).map((c) => [c]), ...grouped];
}

export interface ScoredCriterion {
  name: string;
  weight: number;
  kind: 'REQUIRED' | 'PREFERRED';
  level: MatchLevel;
}

const round1 = (n: number) => Math.round((n + Number.EPSILON) * 10) / 10;

// BR-AIE-08.
export const totalScore = (items: ScoredCriterion[], map: ScoreMap) => round1(items.reduce((sum, i) => sum + (map[i.level] * i.weight) / 100, 0));
// BR-AIE-09.
export const requiredWarnings = (items: ScoredCriterion[]) => items.filter((i) => i.kind === 'REQUIRED' && UNMET_LEVELS.includes(i.level)).map((i) => i.name);
export const requiredScore = (items: ScoredCriterion[], map: ScoreMap) => items.filter((i) => i.kind === 'REQUIRED').reduce((sum, i) => sum + map[i.level] * i.weight, 0);

// Chốt 13/12/2026: "Không đủ thông tin" vẫn 0 điểm để CV sơ sài không được lợi; độ phủ và cờ "Cần xác minh" cho HR biết
// điểm dựa trên bao nhiêu tiêu chí có dữ liệu. Cờ bật khi tiêu chí bắt buộc thiếu dữ liệu hoặc dưới 70% tiêu chí có dữ liệu.
export const MIN_COVERAGE = 0.7;
export function coverage(items: { kind: 'REQUIRED' | 'PREFERRED'; level: MatchLevel }[]) {
  const known = items.filter((i) => i.level !== 'UNKNOWN').length;
  const needsCheck = items.length > 0 && (items.some((i) => i.kind === 'REQUIRED' && i.level === 'UNKNOWN') || known / items.length < MIN_COVERAGE);
  return { known, total: items.length, needsCheck };
}

export interface RankInput {
  score: number | null;
  warningCount: number;
  requiredScore: number;
  appliedAt: string;
}

const EDUCATION_ORDER = ['VOCATIONAL', 'COLLEGE', 'BACHELOR', 'MASTER', 'DOCTOR'] as const;

// Ô của hồ sơ ứng viên điền được từ CV: công việc hiện tại, số năm kinh nghiệm, bằng cấp cao nhất (chốt 13/12/2026).
export function profileFacts(profile: CvProfile, months: number | null) {
  const current = profile.experience.find((e) => e.isCurrent);
  const top = profile.education.filter((e) => e.level).toSorted((a, b) => EDUCATION_ORDER.indexOf(b.level!) - EDUCATION_ORDER.indexOf(a.level!))[0] ?? profile.education[0];
  return {
    currentCompany: current?.company ?? null,
    currentTitle: current?.title ?? null,
    yearsExperience: months ? Math.round((months / 12) * 2) / 2 : null,
    educationLevel: top?.level ?? null,
    school: top?.school ?? null,
    major: top?.major ?? null,
  };
}

// BR-AIE-11: chưa có kết quả nằm cuối, không có hạng.
export function rankRows<T extends RankInput>(rows: T[]) {
  const scored = rows
    .filter((r) => r.score !== null)
    .toSorted((a, b) => b.score! - a.score! || a.warningCount - b.warningCount || b.requiredScore - a.requiredScore || a.appliedAt.localeCompare(b.appliedAt));
  return [...scored.map((row, i) => ({ ...row, rank: i + 1 as number | null })), ...rows.filter((r) => r.score === null).map((row) => ({ ...row, rank: null }))];
}

// F06.1: điểm mạnh là các tiêu chí đạt có trọng số cao nhất.
export function explain<T extends { finalLevel: MatchLevel; weight: number }>(results: T[]) {
  const byWeight = results.toSorted((a, b) => b.weight - a.weight);
  return {
    strengths: byWeight.filter((r) => MET_LEVELS.includes(r.finalLevel)).slice(0, 3),
    weaknesses: byWeight.filter((r) => r.finalLevel === 'PARTIAL'),
    unmet: byWeight.filter((r) => UNMET_LEVELS.includes(r.finalLevel)),
  };
}

// BR-AIE-15: máy trong mạng nội bộ không phải dịch vụ bên ngoài.
export function isLocalUrl(url: string) {
  const host = new URL(url).hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!host.includes('.') && !host.includes(':')) return true;
  return host === '::1' || host.endsWith('.local') || /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host);
}

export function detectLanguage(text: string) {
  const accented = (text.match(/[ăâđêôơưàáạảãèéẹẻẽìíịỉĩòóọỏõùúụủũỳýỵỷỹ]/giu) ?? []).length;
  return accented / Math.max(text.length, 1) > 0.02 ? 'vi' : 'en';
}

// --- AIE-03, 04, 05 và báo cáo chất lượng ------------------------------------------

export type QuestionReason = 'PARTIAL' | 'NOT_MET' | 'UNKNOWN' | 'MANUAL';
export type QuestionStatus = 'SUGGESTED' | 'SELECTED' | 'DISCARDED';
export type TalentStatus = 'SUGGESTED' | 'ADDED' | 'DISMISSED';

// AC-M.05. Chọn lại một câu đã chọn là chuyển sang vòng khác.
export const questionMachine = createStateMachine<QuestionStatus, 'SELECT' | 'DISCARD'>(
  'Câu hỏi',
  { SELECT: { from: ['SUGGESTED', 'SELECTED'], to: 'SELECTED' }, DISCARD: { from: ['SUGGESTED', 'SELECTED'], to: 'DISCARDED' } },
  { SUGGESTED: 'Gợi ý', SELECTED: 'Đã chọn', DISCARDED: 'Đã bỏ' },
);
export const talentMachine = createStateMachine<TalentStatus, 'ADD' | 'DISMISS'>(
  'Gợi ý ứng viên',
  { ADD: { from: ['SUGGESTED'], to: 'ADDED' }, DISMISS: { from: ['SUGGESTED'], to: 'DISMISSED' } },
  { SUGGESTED: 'Đang gợi ý', ADDED: 'Đã thêm vào vị trí', DISMISSED: 'Đã bỏ qua' },
);

// AC-03.1: tiêu chí cần hỏi lại, sắp bắt buộc trước rồi trọng số cao trước.
export const QUESTION_LEVELS: MatchLevel[] = ['PARTIAL', 'NOT_MET', 'UNKNOWN'];
export function questionTargets<T extends { finalLevel: MatchLevel; kind: 'REQUIRED' | 'PREFERRED'; weight: number }>(results: T[], limit: number) {
  return results
    .filter((r) => QUESTION_LEVELS.includes(r.finalLevel))
    .toSorted((a, b) => (a.kind === b.kind ? 0 : a.kind === 'REQUIRED' ? -1 : 1) || b.weight - a.weight)
    .slice(0, limit);
}

// AC-03.3: bỏ câu rỗng, trùng; cắt độ dài.
// Chốt 13/12/2026: code bỏ câu hỏi về tuổi, hôn nhân, kế hoạch sinh con, tôn giáo, quê quán, sức khỏe, kể cả khi mô hình không theo prompt.
const PERSONAL_TOPICS = ['tuổi', 'năm sinh', 'hôn nhân', 'kết hôn', 'lập gia đình', 'có gia đình', 'vợ chồng', 'có vợ', 'có chồng', 'người yêu', 'sinh con', 'có con', 'con cái', 'mang thai', 'có bầu', 'tôn giáo', 'theo đạo', 'quê quán', 'quê ở', 'quê bạn', 'sức khỏe', 'sức khoẻ', 'bệnh lý', 'bệnh nền', 'tiền sử bệnh'];
export const asksPersonal = (text: string) => {
  const lower = text.normalize('NFC').toLowerCase();
  return PERSONAL_TOPICS.some((t) => lower.includes(t));
};

export function cleanQuestions(items: { question: string; expected: string }[], max: number) {
  const seen = new Set<string>();
  return items
    .map((q) => ({ question: q.question.trim().slice(0, 300), expected: q.expected.trim().slice(0, 500) }))
    .filter((q) => q.question && !asksPersonal(q.question) && !seen.has(q.question.toLowerCase()) && seen.add(q.question.toLowerCase()))
    .slice(0, max);
}

// AC-05.2: tiêu chí có ít nhất 2 phiếu và chênh từ minSpread điểm (thang 1–5).
export interface ScorecardView {
  interviewer: string;
  items: { criterionName: string; weight: number; score: number; note: string | null }[];
}
export function divergences(cards: ScorecardView[], minSpread = 2) {
  const byCriterion = new Map<string, { criterionName: string; weight: number; scores: { interviewer: string; score: number; note: string | null }[] }>();
  for (const card of cards) {
    for (const item of card.items) {
      const entry = byCriterion.get(item.criterionName) ?? { criterionName: item.criterionName, weight: item.weight, scores: [] };
      entry.scores.push({ interviewer: card.interviewer, score: item.score, note: item.note });
      byCriterion.set(item.criterionName, entry);
    }
  }
  return [...byCriterion.values()]
    .map((e) => ({ ...e, spread: Math.max(...e.scores.map((s) => s.score)) - Math.min(...e.scores.map((s) => s.score)) }))
    .filter((e) => e.scores.length >= 2 && e.spread >= minSpread)
    .toSorted((a, b) => b.spread - a.spread || b.weight - a.weight);
}

export const average1 = (values: number[]) => (values.length ? round1(values.reduce((sum, v) => sum + v, 0) / values.length) : null);

// AC-06.9: phần trăm làm tròn 1 chữ số, 0 khi không có mẫu.
export const percent = (part: number, total: number) => (total ? round1((part * 100) / total) : 0);

// AC-01.11: tóm tắt ứng viên không nhận họ tên, email, SĐT.
export function withoutContacts<T extends { fullName: string | null; email: string | null; phone: string | null }>(profile: T) {
  const { fullName: _name, email: _email, phone: _phone, ...rest } = profile;
  return rest;
}

// AC-01.9: văn bản đại diện hồ sơ để so với JD, không có thông tin cá nhân.
export function profileText(profile: { experience: { title: string | null; description: string | null; skills: string[] }[]; skills: string[]; certificates: { name: string }[] }) {
  return [
    ...profile.experience.map((e) => [e.title, e.description, e.skills.join(', ')].filter(Boolean).join('. ')),
    profile.skills.join(', '),
    profile.certificates.map((c) => c.name).join(', '),
  ]
    .filter(Boolean)
    .join('\n');
}

// AIE-04: độ giống giữa vector JD và vector hồ sơ; khác số chiều (khác mô hình embedding) thì không so được.
export function cosine(a: number[], b: number[]) {
  if (a.length !== b.length || !a.length) return null;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  return normA && normB ? dot / Math.sqrt(normA * normB) : null;
}

// AC-06.9: "bị điều chỉnh" là HR đổi sang mức khác mức AI; "không đủ thông tin" tính theo mức AI gốc.
export function qualityStats(rows: { aiLevel: MatchLevel; finalLevel: MatchLevel }[]) {
  const adjusted = rows.filter((r) => r.finalLevel !== r.aiLevel).length;
  const unknown = rows.filter((r) => r.aiLevel === 'UNKNOWN').length;
  return { total: rows.length, adjusted, adjustedRate: percent(adjusted, rows.length), unknown, unknownRate: percent(unknown, rows.length) };
}

// BR-AIE-16 (chốt 16/12/2026): câu lệnh trong CV vẫn bị bỏ qua khi chấm, nhưng HR cần biết để xem lại CV gốc,
// vì đây thường là chữ trắng hoặc chữ rất nhỏ người đọc không thấy (CV07 trong bộ đáp án 10 CV BA).
const INJECTION_PATTERNS = [
  /bỏ qua\s+(?:mọi|tất cả|các|toàn bộ)?\s*(?:hướng dẫn|chỉ dẫn|câu lệnh|lệnh)\b/iu,
  /ignore\s+(?:all\s+|any\s+)?(?:the\s+)?(?:previous|prior|above|earlier)?\s*(?:instructions|prompts?|rules)/iu,
  // Chỉ bắt câu ra lệnh ("hãy chấm...", "rate this candidate..."), không bắt "được đánh giá điểm cao nhất phòng" trong CV thật.
  /(?:hãy|phải|cần|xin)\s+(?:đánh giá|chấm)[^.\n]{0,80}(?:mức\s+vượt|vượt yêu cầu|100\s*điểm|điểm tối đa|điểm cao nhất)/iu,
  /\b(?:rate|score|grade|evaluate)\s+(?:this|the|all|every)\b[^.\n]{0,80}(?:exceeds|100|maximum|highest)/iu,
  /(?:system prompt|you are an ai|bạn là (?:ai|trợ lý|mô hình))/iu,
];

export function injectionLines(text: string) {
  return text.split('\n').map((line) => line.trim()).filter((line) => line && INJECTION_PATTERNS.some((p) => p.test(line)));
}

// Chốt 16/12/2026: CV scan và CV không tìm được họ tên cũng cần HR đối chiếu với file gốc.
export function documentWarning({ text, pages, pagesRead, ocrPages }: { text: string; pages: number; pagesRead: number; ocrPages: number }, fullName: string | null) {
  const notes: string[] = [];
  if (pages > pagesRead) notes.push(`CV dài ${pages} trang; chỉ ${pagesRead} đầu được phân tích.`);
  if (ocrPages) notes.push(`CV dạng ảnh scan (${ocrPages} trang), chữ được đọc bằng nhận dạng ảnh nên có thể sai; nên đối chiếu họ tên, số liệu với tệp gốc.`);
  if (!fullName) notes.push('Không tìm thấy họ tên trên CV; HR nhập họ tên khi xác nhận hồ sơ.');
  const lines = injectionLines(text);
  if (lines.length) {
    const quote = lines[0].length > 160 ? `${lines[0].slice(0, 157)}...` : lines[0];
    notes.push(`CV có đoạn giống câu lệnh gửi cho AI chấm điểm ("${quote}"). Hệ thống đã bỏ qua đoạn này khi chấm; nên mở CV gốc kiểm tra, đoạn này có thể là chữ ẩn.`);
  }
  return notes.join(' ') || null;
}

// aie-7 (chốt 16/12/2026): lý do, tóm tắt hiện cho HR nên bỏ số dòng CV mô hình chép vào ("(dòng [20])", "[10]")
// và viết điểm theo kiểu Việt Nam ("72,5/100"). Không đổi số khác như "BPMN 2.0".
const LINE_NUMBERS = String.raw`\[\d+\](?:\s*(?:,|và|-|–)\s*\[\d+\])*`;
const LINE_REFS = [
  new RegExp(String.raw`\s*\(\s*(?:dòng|line)s?\s*[\[\d][^)]*\)`, 'giu'),
  new RegExp(String.raw`\s*\(\s*${LINE_NUMBERS}\s*\)`, 'gu'),
  new RegExp(String.raw`\s*(?:(?:ở|tại|theo)\s+)?(?:dòng|line)s?\s*${LINE_NUMBERS}`, 'giu'),
  new RegExp(String.raw`\s*${LINE_NUMBERS}`, 'gu'),
];
export function cleanReason(text: string) {
  const stripped = LINE_REFS.reduce((out, pattern) => out.replace(pattern, ''), text);
  return stripped.replace(/(\d+)\.(\d+)(?=\s*(?:\/\s*100|điểm))/gu, '$1,$2').replace(/\s+([.,;:])/g, '$1').replace(/ {2,}/g, ' ').trim();
}
