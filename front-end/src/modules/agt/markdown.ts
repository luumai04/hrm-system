// Phần Markdown mô hình hay dùng khi trả lời: đoạn văn, tiêu đề, danh sách, bảng. Chỉ tách khối, việc vẽ nằm ở RichText.
export type Align = 'left' | 'right' | 'center';
export interface ListItem {
  depth: number;
  // Số của danh sách đánh số ("2."); null là gạch đầu dòng.
  marker: string | null;
  text: string;
}
export type Block =
  | { type: 'text'; text: string }
  | { type: 'heading'; text: string }
  | { type: 'list'; items: ListItem[] }
  | { type: 'table'; align: Align[]; header: string[]; rows: string[][] };

const EMOJI = /[\p{Extended_Pictographic}\u{FE0F}\u{200D}]+\s*/gu;
const RULE = /^\s*([-*_])(\s*\1){2,}\s*$/;
const RULE_CELL = /^:?-*:?$/;
// Dòng có dấu | ở cả hai đầu.
const FENCED = /^\s*\|.*\|\s*$/;
const ITEM = /^(\s*)(?:[-*•]|(\d+[.)]))\s+(.*)$/;

const cellsOf = (line: string) => line.trim().replace(/^\||\|$/g, '').split('|').map((cell) => cell.trim());
const isTableRule = (line = '') => line.includes('|') && line.includes('-') && cellsOf(line).every((cell) => RULE_CELL.test(cell));
const alignOf = (cell: string): Align => (cell.endsWith(':') ? (cell.startsWith(':') ? 'center' : 'right') : 'left');

export function parseMarkdown(source: string): Block[] {
  const lines = source.replace(EMOJI, '').split('\n');
  const blocks: Block[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    // Gemini có lúc bỏ dòng kẻ dưới tiêu đề (thử 25/12/2026): hai dòng liền nhau đóng khung bằng | cũng là bảng.
    const ruled = line.includes('|') && isTableRule(lines[i + 1]);
    if (ruled || (FENCED.test(line) && FENCED.test(lines[i + 1] ?? ''))) {
      const header = cellsOf(line);
      const rule = ruled ? cellsOf(lines[i + 1]) : [];
      const rows: string[][] = [];
      for (i += ruled ? 2 : 1; i < lines.length && lines[i].includes('|'); i += 1) {
        const cells = cellsOf(lines[i]);
        rows.push(header.map((_, c) => cells[c] ?? ''));
      }
      i -= 1;
      blocks.push({ type: 'table', align: header.map((_, c) => alignOf(rule[c] ?? '')), header, rows });
      continue;
    }
    if (!line.trim() || RULE.test(line)) {
      // Dòng trống ngắt danh sách, để danh sách sau không dính vào danh sách trước.
      if (blocks.at(-1)?.type === 'list') blocks.push({ type: 'text', text: '' });
      continue;
    }
    const item = ITEM.exec(line);
    if (item) {
      const next = { depth: Math.min(Math.floor(item[1].length / 2), 3), marker: item[2] ?? null, text: item[3] };
      const last = blocks.at(-1);
      if (last?.type === 'list') last.items.push(next);
      else blocks.push({ type: 'list', items: [next] });
      continue;
    }
    const heading = /^\s*#+\s+(.*)$/.exec(line);
    if (heading) blocks.push({ type: 'heading', text: heading[1].replaceAll('**', '').trim() });
    else blocks.push({ type: 'text', text: line.trim() });
  }
  return blocks.filter((b) => b.type !== 'text' || b.text);
}
