import { createStateMachine } from '../../../shared/state-machine.ts';
import type { ConfirmCard, ToolKind } from '../../../shared/agent-tool.ts';

export type MessageRole = 'USER' | 'ASSISTANT' | 'TOOL';
export type ToolCallStatus = 'PROPOSED' | 'CONFIRMED' | 'CANCELLED' | 'DONE' | 'FAILED' | 'DENIED' | 'EXPIRED';
export type IndexStatus = 'PROCESSING' | 'READY' | 'FAILED';
export type { ToolKind };

export interface Citation {
  n: number;
  documentId: number;
  title: string;
  version: number;
  section: string;
  text: string;
}

export interface Proposal {
  toolCallId: number;
  card: ConfirmCard;
}

export interface MessageData {
  citations?: Citation[];
  proposals?: Proposal[];
  // Câu trả lời thay thế khi mô hình lỗi, để người dùng biết hỏi lại.
  error?: boolean;
}

export const TOOL_CALL_LABELS: Record<ToolCallStatus, string> = {
  PROPOSED: 'Chờ xác nhận',
  CONFIRMED: 'Đã xác nhận',
  CANCELLED: 'Đã hủy',
  DONE: 'Đã thực hiện',
  FAILED: 'Lỗi',
  DENIED: 'Không có quyền',
  EXPIRED: 'Hết hạn',
};

// Bảng 54: tool Đọc đi thẳng tới DONE hoặc DENIED; tool Ghi đi PROPOSED → CONFIRMED → DONE/FAILED,
// người dùng hủy được, quá hạn thì EXPIRED.
export const toolCallMachine = createStateMachine<ToolCallStatus, 'confirm' | 'cancel' | 'expire' | 'finish' | 'fail' | 'deny'>(
  'Thao tác',
  {
    confirm: { from: ['PROPOSED'], to: 'CONFIRMED' },
    cancel: { from: ['PROPOSED'], to: 'CANCELLED' },
    expire: { from: ['PROPOSED'], to: 'EXPIRED' },
    finish: { from: ['CONFIRMED'], to: 'DONE' },
    fail: { from: ['CONFIRMED'], to: 'FAILED' },
    deny: { from: ['CONFIRMED'], to: 'DENIED' },
  },
  TOOL_CALL_LABELS,
);

export const CARD_MINUTES = 30;
export const HISTORY_MESSAGES = 12;
// Quá số tin chưa tóm tắt này thì gộp phần cũ vào summary để không vượt giới hạn token.
export const SUMMARIZE_AFTER = 20;
export const MAX_TOOL_ROUNDS = 5;
const RESULT_MAX_CHARS = 12_000;
const LIST_MAX_ITEMS = 60;

// "Yêu cầu OT" giữa câu thành "yêu cầu OT": chỉ hạ chữ đầu, giữ chữ viết tắt.
export const midSentence = (title: string) => title.charAt(0).toLowerCase() + title.slice(1);

export const titleOf = (question: string) => {
  const line = question.replace(/\s+/g, ' ').trim();
  return line.length > 60 ? `${line.slice(0, 57)}...` : line;
};

// Bỏ trường rỗng và cắt danh sách dài trước khi gửi kết quả tool cho mô hình: bớt token, mô hình đọc dễ hơn.
export function compact(value: unknown): unknown {
  if (Array.isArray(value)) {
    const items = value.slice(0, LIST_MAX_ITEMS).map(compact);
    return value.length > LIST_MAX_ITEMS ? { items, note: `Chỉ hiện ${LIST_MAX_ITEMS}/${value.length} dòng đầu.` } : items;
  }
  if (value && typeof value === 'object') {
    const entries = Object.entries(value).filter(([, v]) => v !== null && v !== undefined && v !== '' && !(Array.isArray(v) && !v.length));
    return Object.fromEntries(entries.map(([k, v]) => [k, compact(v)]));
  }
  return value;
}

export function toolResultText(value: unknown) {
  const text = JSON.stringify(compact(value));
  return text.length > RESULT_MAX_CHARS ? `${text.slice(0, RESULT_MAX_CHARS)}... (đã cắt bớt, hãy hỏi hẹp hơn)` : text;
}

// AGT-03: tách văn bản theo mục để trích dẫn đúng "Điều 5", "Chương II", "1.2"... Mỗi đoạn ≤ 1200 ký tự.
// Nhận cả chữ không dấu vì file PDF xuất từ một số phần mềm bị mất dấu.
// Dòng bị ngắt giữa câu dễ bị nhận nhầm là tiêu đề ("150.000 đồng mỗi ngày", "phần lớn nhân viên", "...sa thải theo
// / Điều 26.", "...tuân thủ / Chương IV, V về bảo mật"), nên tiêu đề phải viết hoa chữ đầu, sau số phải có tên mục,
// số Điều phải tăng dần. Văn bản đã chia theo Điều thì các khoản "1.", "2." nằm trong Điều đó, không tách riêng,
// để đoạn "1. Số ngày..." không mất tên "Điều 2. Nghỉ phép năm".
const PART = /^(?:Chương|CHƯƠNG|Chuong|CHUONG|Mục|MỤC|Muc|MUC|Phần|PHẦN|Phan|PHAN|Phụ lục|PHỤ LỤC|Phu luc|PHU LUC)\s+(?:\d+|[IVXLC]+)\s*(?:[.:–-]|$|\s\p{Lu})/u;
const ARTICLE = /^(?:Điều|ĐIỀU|Dieu|DIEU)\s+(\d+)\s*(?:[.:]\s*\S|\s\p{Lu})/u;
const NUMBERED = /^\d{1,2}(\.\d{1,2})*[.)]\s+\p{Lu}|^\d{1,2}(\.\d{1,2})+\s+\p{Lu}/u;
// Nhãn trích dẫn của Điều dừng ở tên Điều: "Điều 1. Mục đích. Quy định này..." thành "Điều 1. Mục đích".
const ARTICLE_LABEL = /^(?:Điều|ĐIỀU|Dieu|DIEU)\s+\d+\s*[.:]?\s*[^.:;]+/u;
const CHUNK_CHARS = 1200;
const startsUpper = (line: string) => line[0] !== line[0].toLowerCase() || /^\d/.test(line);
const shorten = (label: string) => (label.length > 80 ? `${label.slice(0, 77)}...` : label);

export function splitSections(text: string) {
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const byArticle = lines.some((l) => ARTICLE.test(l) && startsUpper(l));
  const sections: { section: string; lines: string[]; part: boolean }[] = [];
  let lastArticle = 0;
  for (const line of lines) {
    const part = PART.test(line);
    const article = Number(ARTICLE.exec(line)?.[1] ?? 0);
    // File Word hay viết cả Điều trên một đoạn dài, nên tiêu đề Điều không giới hạn độ dài (đã phải có tên và số tăng dần).
    const isArticle = article > lastArticle && startsUpper(line);
    const heading = isArticle || ((part || (!byArticle && NUMBERED.test(line))) && startsUpper(line) && line.length <= 150);
    if (isArticle) lastArticle = article;
    if (heading) sections.push({ section: shorten(isArticle ? ARTICLE_LABEL.exec(line)![0].trim() : line), lines: [line], part });
    else if (sections.length) sections.at(-1)!.lines.push(line);
    else sections.push({ section: 'Phần đầu', lines: [line], part: true });
  }
  // Dòng tên chương hay tên văn bản đứng một mình thì gộp vào mục ngay sau, không thành một đoạn chỉ có tiêu đề.
  for (let i = sections.length - 2; i >= 0; i -= 1) {
    if (sections[i].part && sections[i].lines.length === 1) sections[i + 1].lines.unshift(...sections.splice(i, 1)[0].lines);
  }
  const chunks: { section: string; text: string }[] = [];
  for (const { section, lines } of sections) {
    let current = '';
    for (const line of lines) {
      if (current && current.length + line.length + 1 > CHUNK_CHARS) {
        chunks.push({ section, text: current });
        current = '';
      }
      current = current ? `${current}\n${line}` : line;
    }
    if (current) chunks.push({ section, text: current });
  }
  return chunks;
}

// Tìm đoạn nội quy kiểu lai: vector bắt được câu hỏi diễn đạt khác văn bản ("nghỉ cưới" ↔ "kết hôn"),
// từ khóa bắt được câu nêu đích danh ("Điều 13", "31/03") mà vector hay bỏ sót.
export const TOP_K = 5;
// Chỉ giữ đoạn có độ tương đồng gần đoạn tốt nhất. Ngưỡng tuyệt đối không dùng được: với gemini-embedding-001
// câu hỏi không có trong nội quy vẫn đạt 0,63–0,69, trong khi đoạn đúng đạt 0,73–0,87, và mỗi mô hình một thang khác.
const SIMILARITY_GAP = 0.08;
// Đoạn khớp từ khóa phải đạt ít nhất nửa điểm của đoạn khớp nhất, để một chữ thông dụng trùng không kéo đoạn lạ vào.
const KEYWORD_RATIO = 0.5;
const RRF_K = 60;

// Bỏ dấu để "nghỉ cưới" khớp cả bản PDF bị mất dấu "nghi cuoi".
export const searchTokens = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

// BM25 trên chính các đoạn đang áp dụng; số đoạn của một doanh nghiệp nhỏ chỉ vài trăm nên tính ngay trong bộ nhớ.
export function keywordScores(query: string, docs: string[]) {
  const k1 = 1.2;
  const b = 0.75;
  const terms = [...new Set(searchTokens(query))];
  const tokenized = docs.map(searchTokens);
  const avgLength = tokenized.reduce((sum, t) => sum + t.length, 0) / (tokenized.length || 1);
  const idf = new Map(terms.map((term) => {
    const n = tokenized.filter((t) => t.includes(term)).length;
    return [term, Math.log(1 + (docs.length - n + 0.5) / (n + 0.5))];
  }));
  return tokenized.map((tokens) =>
    terms.reduce((score, term) => {
      const tf = tokens.filter((t) => t === term).length;
      return tf ? score + (idf.get(term)! * tf * (k1 + 1)) / (tf + k1 * (1 - b + (b * tokens.length) / avgLength)) : score;
    }, 0),
  );
}

// Gộp hai bảng xếp hạng bằng Reciprocal Rank Fusion: đoạn đứng cao ở cả hai bảng lên đầu, không cần quy đổi thang điểm.
export function rankChunks(byVector: { id: number; similarity: number }[], byKeyword: { id: number; score: number }[]) {
  const bestSimilarity = byVector[0]?.similarity ?? 0;
  const bestScore = Math.max(0, ...byKeyword.map((k) => k.score));
  const lists = [
    byVector.filter((v) => v.similarity >= bestSimilarity - SIMILARITY_GAP).map((v) => v.id),
    [...byKeyword].sort((x, y) => y.score - x.score).filter((k) => k.score > 0 && k.score >= bestScore * KEYWORD_RATIO).map((k) => k.id),
  ];
  const fused = new Map<number, number>();
  for (const list of lists) list.forEach((id, rank) => fused.set(id, (fused.get(id) ?? 0) + 1 / (RRF_K + rank + 1)));
  return [...fused.entries()].sort((x, y) => y[1] - x[1]).slice(0, TOP_K).map(([id]) => id);
}

// Chỉ giữ đoạn mô hình thật sự trích [n]; không trích số nào thì không hiện nguồn.
export const citedOnly = (answer: string, citations: Citation[]) => citations.filter((c) => answer.includes(`[${c.n}]`));
