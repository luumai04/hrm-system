import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { test } from 'node:test';

// Thuật ngữ thống nhất (chốt 28/12/2026): docs/Thuật ngữ hệ thống.md. Chữ hiển thị không quay lại từ cũ.
const ROOT = join(import.meta.dirname, '../..');
const SOURCES = ['back-end/src', 'front-end/src'];
// Lời nhắc cho mô hình có nêu từ cũ để hiểu cách người dùng hỏi; mã nguồn của AIE giữ nguyên câu chữ đã chạy thử.
const SKIPPED = /services[\\/]prompts\.ts$|\.test\.ts$/;
const VIETNAMESE = /[À-ỹĐđ]/;

const OLD_TERMS: [RegExp, string][] = [
  [/(?<![\p{L}'])OT(?![\p{L}'])/u, 'Làm thêm giờ'],
  [/(?<![\p{L}/_-])Onsite(?![\p{L}(])/u, 'Công tác'],
  [/(?<![\p{L}/_-])[Cc]heck-?(in|out)(?![\p{L}(])/u, 'Giờ vào, Giờ ra'],
  [/công định mức|định mức công/iu, 'Công chuẩn, Số công của ca'],
  [/mẫu khung giờ|lịch mẫu/iu, 'Mẫu ca trong ngày, Mẫu lịch làm việc'],
  [/mở chốt/iu, 'Mở lại kỳ công'],
  [/khử trùng|quân số|chế độ làm việc/iu, 'xem bảng thuật ngữ'],
  [/xuất bản(?!g)/iu, 'Công bố'],
  [/cho nghỉ việc/iu, 'Xác nhận nghỉ việc'],
  [/phép chuyển năm|phép năm cũ|tạm giữ|khả dụng/iu, 'xem bảng thuật ngữ'],
  [/nhu cầu tuyển|phiếu phỏng vấn|bằng chứng|ngày nhận việc/iu, 'xem bảng thuật ngữ'],
  [/ngừng dùng/iu, 'Ngừng sử dụng'],
  [/(?<![\p{L}./_-])(file|import|pipeline|offer|team|tag)(?![\p{L}./_(=:-]| = )/iu, 'từ tiếng Việt tương ứng'],
];

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name);
    if (e.isDirectory()) return e.name === 'node_modules' ? [] : files(path);
    return /\.tsx?$/.test(e.name) && !SKIPPED.test(path) ? [path] : [];
  });
}

// Chuỗi và chữ JSX có dấu tiếng Việt, bỏ phần ${...} và comment.
function visibleTexts(line: string) {
  if (/^\s*(\/\/|\*|\/\*|\{\/\*)/.test(line)) return [];
  const code = line.replace(/\$\{[^}]*\}/g, ' ').replace(/\s\/\/ .*$/, '');
  return [...code.matchAll(/'([^']*)'|"([^"]*)"|`([^`]*)`|>([^<>{}]+)</g)].map((m) => m.slice(1).find(Boolean) ?? '').filter((t) => VIETNAMESE.test(t));
}

// Nhãn tiếng Anh không có dấu nên hàm trên bỏ qua: nhãn, tiêu đề cột và chữ JSX đứng một mình.
const PLAIN_LABEL = /(?:label|title|header)(?:: |=)['"](Form|File|Link|Import|Tag|Team|OT|Onsite|Offer|Check-in|Check-out)\b[^'"]*['"]|>(Form|File|Link|Import|Tag|Team|OT|Onsite|Offer|Check-in|Check-out)</;

test('Nhãn không còn từ tiếng Anh cũ', () => {
  const found = SOURCES.flatMap((s) => files(join(ROOT, s))).flatMap((path) =>
    readFileSync(path, 'utf8').split('\n').flatMap((line, i) => (PLAIN_LABEL.test(line) ? [`${relative(ROOT, path)}:${i + 1} ${line.trim()}`] : [])));
  assert.deepEqual(found, []);
});

test('Chữ hiển thị dùng đúng thuật ngữ đã chốt', () => {
  const found = SOURCES.flatMap((s) => files(join(ROOT, s))).flatMap((path) =>
    readFileSync(path, 'utf8').split('\n').flatMap((line, i) =>
      visibleTexts(line).flatMap((text) => OLD_TERMS.filter(([old]) => old.test(text)).map(([, use]) => `${relative(ROOT, path)}:${i + 1} "${text.trim()}" -> ${use}`))));
  assert.deepEqual(found, []);
});
