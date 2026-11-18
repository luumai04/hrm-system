import { createStateMachine } from '../../../shared/state-machine.ts';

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
  'MSG-AIE-01': 'Không đọc được nội dung CV. Hãy kiểm tra file và tải lại.',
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

// Mức ≥ "Đáp ứng một phần" phải có bằng chứng (BR-AIE-06).
const NEEDS_EVIDENCE: MatchLevel[] = ['EXCEEDS', 'MEETS', 'PARTIAL'];
export const MET_LEVELS: MatchLevel[] = ['EXCEEDS', 'MEETS'];
const UNMET_LEVELS: MatchLevel[] = ['NOT_MET', 'UNKNOWN'];

export type ScoreMap = Record<MatchLevel, number>;

const normal = (value: string) => value.normalize('NFC').replace(/\s+/g, ' ').trim().toLocaleLowerCase('vi');

// BR-AIE-06.
export function validEvidence(evidence: string[], source: string) {
  const body = normal(source);
  return [...new Set(evidence)].filter((quote) => normal(quote) && body.includes(normal(quote)));
}
export const settleLevel = (level: MatchLevel, evidence: string[]): MatchLevel => (NEEDS_EVIDENCE.includes(level) && !evidence.length ? 'UNKNOWN' : level);

// BR-AIE-07.
export function experienceLevel(months: number, requiredMonths: number): MatchLevel {
  const ratio = months / requiredMonths;
  if (ratio >= 1.5) return 'EXCEEDS';
  if (ratio >= 1) return 'MEETS';
  return ratio >= 0.5 ? 'PARTIAL' : 'NOT_MET';
}

export interface ExperiencePeriod {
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

const HIDDEN = '[ẨN]';
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const PHONE = /(?<!\d)(?:\+?84|0)(?:[\s.-]?\d){8,10}(?!\d)/g;
const SOCIAL = /(?:https?:\/\/)?(?:www\.)?(?:linkedin\.com|facebook\.com|fb\.com|github\.com|twitter\.com|x\.com|zalo\.me|instagram\.com|tiktok\.com)\/\S*/gi;
const PERSONAL_LINE = /(?<!\p{L})(họ và tên|họ tên|full name|ngày sinh|năm sinh|date of birth|dob|tuổi|age|giới tính|gender|sex|hôn nhân|tình trạng hôn nhân|marital status|địa chỉ|nơi ở|quê quán|address)(\s*[:：]\s*)[^\n]*/giu;
const AGE = /(?<!\d)\d{2}\s*tuổi/giu;

export function findContacts(text: string) {
  return { email: text.match(EMAIL)?.[0] ?? null, phone: text.match(PHONE)?.[0] ?? null };
}

export const maskContacts = (text: string) => text.replace(EMAIL, HIDDEN).replace(PHONE, HIDDEN);

// BR-AIE-05. Ảnh không có trong văn bản nên không cần xử lý ở đây.
export function maskPersonal(text: string, fullName: string | null) {
  const masked = maskContacts(text).replace(SOCIAL, HIDDEN).replace(PERSONAL_LINE, `$1$2${HIDDEN}`).replace(AGE, HIDDEN);
  const name = fullName?.trim();
  return name ? masked.replace(new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'giu'), HIDDEN) : masked;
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

export interface RankInput {
  score: number | null;
  warningCount: number;
  requiredScore: number;
  appliedAt: string;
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
export function cleanQuestions(items: { question: string; expected: string }[], max: number) {
  const seen = new Set<string>();
  return items
    .map((q) => ({ question: q.question.trim().slice(0, 300), expected: q.expected.trim().slice(0, 500) }))
    .filter((q) => q.question && !seen.has(q.question.toLowerCase()) && seen.add(q.question.toLowerCase()))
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
