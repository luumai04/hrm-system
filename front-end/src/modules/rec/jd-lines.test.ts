import { describe, expect, it } from 'vitest';
import { allPicked, jdLines, pickedJd, sameAsDraft } from './jd-lines';

const draft = { description: 'Bán phần mềm cho doanh nghiệp nhỏ', requirements: 'Giỏi tiếng Anh. Có xe máy.', benefits: 'Thưởng tháng 13' };
const clarified = {
  description: '- Bán phần mềm cho doanh nghiệp nhỏ ở Hà Nội\n- Chăm sóc khách hàng cũ',
  requirements: '- Giỏi tiếng Anh\n\n- Có xe máy',
  benefits: '',
};

describe('jdLines', () => {
  it('tách từng dòng, bỏ dòng trống', () => {
    expect(jdLines(clarified.requirements)).toEqual(['- Giỏi tiếng Anh', '- Có xe máy']);
    expect(jdLines('')).toEqual([]);
  });
});

describe('pickedJd', () => {
  it('mặc định tick hết: mỗi phần AI có viết thì thay bằng bản của AI, phần AI để trống giữ bản nháp', () => {
    expect(pickedJd(draft, clarified, allPicked(clarified))).toEqual({
      description: '- Bán phần mềm cho doanh nghiệp nhỏ ở Hà Nội\n- Chăm sóc khách hàng cũ',
      requirements: '- Giỏi tiếng Anh\n- Có xe máy',
      benefits: 'Thưởng tháng 13',
    });
  });

  it('bỏ tick dòng nào thì dòng đó không vào; phần không tick dòng nào giữ nguyên bản nháp', () => {
    const picked = { description: [true, false], requirements: [false, false], benefits: [] };
    expect(pickedJd(draft, clarified, picked)).toEqual({
      description: '- Bán phần mềm cho doanh nghiệp nhỏ ở Hà Nội',
      requirements: 'Giỏi tiếng Anh. Có xe máy.',
      benefits: 'Thưởng tháng 13',
    });
  });
});

describe('sameAsDraft', () => {
  it('dòng AI chỉ thêm gạch đầu dòng, dấu chấm hay đổi chữ hoa thì coi là giống bản nháp', () => {
    expect(sameAsDraft('- Giỏi tiếng Anh', draft.requirements)).toBe(true);
    expect(sameAsDraft('- có xe máy.', draft.requirements)).toBe(true);
    expect(sameAsDraft('- Bán phần mềm cho doanh nghiệp nhỏ ở Hà Nội', draft.description)).toBe(false);
  });
});
