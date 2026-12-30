import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { parseSync } from 'vite';
import { expect, test } from 'vitest';
import { en } from '@i18n/en';

// Mọi câu đi qua t() trong hai phần mã nguồn phải có bản tiếng Anh, đủ tham số.
const ROOT = join(import.meta.dirname, '../../..');

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : files(path);
    return /\.tsx?$/.test(entry.name) && !/\.(test|d)\.ts$/.test(entry.name) ? [path] : [];
  });
}

type Node = { type: string; [key: string]: unknown };
function walk(value: unknown, visit: (node: Node) => void) {
  if (Array.isArray(value)) for (const item of value) walk(item, visit);
  else if (value && typeof value === 'object') {
    if ('type' in value) visit(value as Node);
    for (const child of Object.values(value)) walk(child, visit);
  }
}

function keysOf(path: string) {
  const keys: string[] = [];
  walk(parseSync(path, readFileSync(path, 'utf8')).program, (node) => {
    if (node.type !== 'CallExpression' || (node.callee as { name?: string }).name !== 't') return;
    // t(ngắn ? 'A' : 'B') cũng tính cả hai câu.
    const collect = (arg: Node) => {
      if (arg?.type === 'Literal' && typeof arg.value === 'string') keys.push(arg.value);
      if (arg?.type === 'ConditionalExpression') [arg.consequent, arg.alternate].forEach((branch) => collect(branch as Node));
    };
    collect((node.arguments as Node[])[0]);
  });
  return keys;
}

const holes = (text: string) => [...new Set([...text.matchAll(/\{(\w+)[}?]/g)].map((m) => m[1]))].sort();

test('Câu nào dùng t() cũng có bản tiếng Anh', () => {
  const missing = ['back-end/src', 'front-end/src'].flatMap((dir) => files(join(ROOT, dir))).flatMap((path) =>
    keysOf(path).filter((key) => !Object.hasOwn(en, key)).map((key) => `${relative(ROOT, path)}: ${key}`));
  expect(missing).toEqual([]);
});

test('Bản tiếng Anh dùng đủ và đúng tham số của câu gốc', () => {
  const wrong = Object.entries(en).filter(([vi, text]) => holes(vi).join() !== holes(text).join()).map(([vi, text]) => `${vi} -> ${text}`);
  expect(wrong).toEqual([]);
});

const VIETNAMESE = /[\u00C0-\u024F\u1EA0-\u1EF9]/;

// Chữ Việt nằm ngoài t(): chữ trên JSX, chuỗi ghép và chuỗi thường. Bỏ qua lời gọi hàm trong skip.
function rawText(path: string, skip: string[]) {
  const found: { composed: boolean; text: string }[] = [];
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) return value.forEach(visit);
    if (!value || typeof value !== 'object') return;
    const node = value as Node;
    if (node.type === 'CallExpression') {
      const callee = node.callee as { name?: string; object?: { name?: string } };
      if (skip.includes(callee.name ?? callee.object?.name ?? '')) return;
      if (callee.name === 't') return visit((node.arguments as Node[]).slice(1));
    }
    const text = node.type === 'TemplateLiteral' ? (node.quasis as { value: { cooked: string } }[]).map((q) => q.value.cooked).join('{}') : node.type === 'JSXText' || node.type === 'Literal' ? node.value : null;
    if (typeof text === 'string' && VIETNAMESE.test(text)) found.push({ composed: node.type !== 'Literal', text: node.type === 'JSXText' ? text.trim() : text });
    Object.values(node).forEach(visit);
  };
  visit(parseSync(path, readFileSync(path, 'utf8')).program);
  return found;
}

test('Giao diện không còn chữ tiếng Việt viết thẳng, ngoài t()', () => {
  // Hộp chọn ngôn ngữ luôn hiện tên của cả hai ngôn ngữ.
  const paths = files(join(ROOT, 'front-end/src')).filter((path) => !path.endsWith('language.tsx'));
  // Chuỗi thường được phép khi đã có bản Anh: nhãn đi qua t(biến) lúc hiển thị, hoặc mã so với dữ liệu của server.
  const raw = paths.flatMap((path) => rawText(path, []).filter((r) => r.composed || !Object.hasOwn(en, r.text)).map((r) => `${relative(ROOT, path)}: ${r.text}`));
  expect(raw).toEqual([]);
});

// Chữ không hiện cho người dùng, hoặc cố ý giữ tiếng Việt: nhật ký, lời nhắc và công cụ của mô hình AI, dữ liệu mẫu, thư gửi ứng viên, nhận xét AI chấm CV.
// employee-import: các giá trị tiếng Việt nhận trong tệp nhập.
const KEPT_VIETNAMESE = [/agent-tools\.ts$/, /prompts\.ts$/, /scoring-rules\.ts$/, /adapters[\\/]llm\.ts$/, /aie[\\/]models[\\/]policy\.ts$/, /seed-(demo|staff)\.ts$/, /i18n[\\/]/, /rec[\\/]index\.ts$/, /dev-ui\.ts$/, /employee-import\.service\.ts$/];
const KEPT_TEXT = ['Đăng nhập%', 'Trả về JSON.', 'kiểm tra', 'Không có quyền chức năng', 'Không có quyền.', 'Lỗi: tham số không phải JSON hợp lệ.', 'Phần đầu', 'Không tìm thấy đoạn nào trong tài liệu công ty đang áp dụng.', 'Đã hiện thẻ xác nhận cho người dùng. Đơn CHƯA được gửi; chỉ gửi khi người dùng bấm Xác nhận.', 'Tìm đoạn liên quan trong nội quy, quy chế, quy định, chính sách đang áp dụng của công ty (mục Tài liệu). Trả các đoạn đánh số [n] để trích dẫn.'];

test('Câu tiếng Việt ở server đều có bản tiếng Anh', () => {
  const paths = files(join(ROOT, 'back-end/src')).filter((path) => !KEPT_VIETNAMESE.some((rule) => rule.test(path)));
  const raw = paths.flatMap((path) =>
    rawText(path, ['audit', 'logHistory', 'console'])
      .filter((r) => !r.composed && !Object.hasOwn(en, r.text) && !KEPT_TEXT.includes(r.text))
      .map((r) => `${relative(ROOT, path)}: ${r.text}`));
  expect(raw).toEqual([]);
});
