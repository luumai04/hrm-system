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
const HEADING = /^(chương|chuong|mục|muc|điều|dieu|phần|phan|phụ lục|phu luc)\s+[\dIVXLC]+\b|^\d+(\.\d+)*[.)]?\s+\S/iu;
const CHUNK_CHARS = 1200;

export function splitSections(text: string) {
  const sections: { section: string; lines: string[] }[] = [];
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    if (HEADING.test(line) && line.length <= 150) sections.push({ section: line.length > 80 ? `${line.slice(0, 77)}...` : line, lines: [line] });
    else if (sections.length) sections.at(-1)!.lines.push(line);
    else sections.push({ section: 'Phần đầu', lines: [line] });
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

// Chỉ giữ đoạn mô hình thật sự trích [n]; không trích số nào thì không hiện nguồn.
export const citedOnly = (answer: string, citations: Citation[]) => citations.filter((c) => answer.includes(`[${c.n}]`));
