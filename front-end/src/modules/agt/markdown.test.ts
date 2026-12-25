import { describe, expect, it } from 'vitest';
import { parseMarkdown } from './markdown';

describe('parseMarkdown', () => {
  it('đọc bảng: bỏ dòng kẻ, giữ căn lề, bù ô thiếu', () => {
    expect(parseMarkdown('| Họ tên | Số ngày |\n| :--- | ---: |\n| Đỗ Minh Thịnh | 0,5 |\n| Đinh Mỹ Thảo |')).toEqual([
      { type: 'table', align: ['left', 'right'], header: ['Họ tên', 'Số ngày'], rows: [['Đỗ Minh Thịnh', '0,5'], ['Đinh Mỹ Thảo', '']] },
    ]);
  });

  it('nhận bảng Gemini viết thiếu hoặc sai dòng kẻ', () => {
    const table = [{ type: 'table', align: ['left', 'left'], header: ['Phòng', 'Hồ sơ'], rows: [['Kỹ thuật', '2'], ['Nhân sự', '6']] }];
    expect(parseMarkdown('| Phòng | Hồ sơ |\n| Kỹ thuật | 2 |\n| Nhân sự | 6 |')).toEqual(table);
    expect(parseMarkdown('| Phòng | Hồ sơ |\n| | --- |\n| Kỹ thuật | 2 |\n| Nhân sự | 6 |')).toEqual(table);
  });

  it('một dòng có dấu | mà không có dòng kẻ bên dưới vẫn là đoạn văn', () => {
    expect(parseMarkdown('Chỉ tiêu 2 | Ứng viên 4')).toEqual([{ type: 'text', text: 'Chỉ tiêu 2 | Ứng viên 4' }]);
  });

  it('tiêu đề, bỏ dòng ---, bỏ emoji, bỏ dấu ** bọc cả tiêu đề', () => {
    expect(parseMarkdown('---\n### 📊 **Tổng quan tháng 12**\n📌 Lưu ý')).toEqual([
      { type: 'heading', text: 'Tổng quan tháng 12' },
      { type: 'text', text: 'Lưu ý' },
    ]);
  });

  it('danh sách có cấp con và danh sách đánh số giữ đúng số', () => {
    expect(parseMarkdown('* Kỹ thuật\n  * Kiểm thử\n\n2. Lý do nghỉ')).toEqual([
      { type: 'list', items: [{ depth: 0, marker: null, text: 'Kỹ thuật' }, { depth: 1, marker: null, text: 'Kiểm thử' }] },
      { type: 'list', items: [{ depth: 0, marker: '2.', text: 'Lý do nghỉ' }] },
    ]);
  });

  it('không nhầm chữ số và ngày thành emoji', () => {
    expect(parseMarkdown('Ngày 25/12/2026 còn 13 ngày #1')).toEqual([{ type: 'text', text: 'Ngày 25/12/2026 còn 13 ngày #1' }]);
  });
});
