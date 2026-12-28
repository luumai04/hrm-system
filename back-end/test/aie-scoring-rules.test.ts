import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cvSections, decideCriterion, type ModelDecision } from '../src/modules/aie/models/scoring-rules.ts';
import type { ExperiencePeriod } from '../src/modules/aie/models/policy.ts';

const CV = [
  'Giới thiệu', // 1
  '8 năm kinh nghiệm, thành thạo mọi phần mềm kế toán', // 2
  'Kinh nghiệm làm việc', // 3
  'Kế toán kho 01/2020 – 12/2023', // 4
  'Đối chiếu 450 hợp đồng mua bán của 12 kho', // 5
  'Lập báo cáo thuế hằng tháng', // 6
  'MISA, Excel', // 7
  'Quyết toán thuế cuối năm', // 8
  'Dẫn dắt nhóm kế toán kho', // 9
  'Kỹ năng', // 10
  'SAP, đối chiếu công nợ, Fast', // 11
  'Chứng chỉ', // 12
  'CPA Việt Nam', // 13
];
const job = (title: string, fromYear: number, toYear: number, description = ''): ExperiencePeriod & { description: string } => ({ title, fromYear, fromMonth: 1, toYear, toMonth: 12, isCurrent: false, description });
const EXPERIENCE = [job('Kế toán kho', 2016, 2023)];

function decide(level: string, change: Partial<ModelDecision>, { name = 'Nghiệp vụ', groupName = 'Kỹ năng chuyên môn', jd = '', cv = CV, experience = EXPERIENCE } = {}) {
  const decision: ModelDecision = { level: 'PARTIAL', evidenceLines: [6], reason: 'Lý do.', requiredMonths: null, relevantExperience: [], adjacentExperience: [], listItems: [], quantity: null, tools: [], ...change };
  return decideCriterion({ name, groupName, level }, decision, { lines: cv, experience, month: '2026-12', jd });
}

test('Quy tắc 1: danh sách "n trong m" do code đếm từng mục có dòng CV, không theo mức mô hình tự xếp', () => {
  const level = 'Làm 2 trong 5 việc: báo cáo thuế, quyết toán, đối chiếu, kiểm kê, lương. Vượt: Làm từ 4 trong 5 việc. Một phần: Mới làm 1 việc.';
  const items = (...lines: number[]) => lines.map((line, i) => ({ item: `việc ${i}`, line }));
  const two = decide(level, { level: 'PARTIAL', listItems: items(6, 8) });
  assert.equal(two.level, 'MEETS');
  assert.match(two.reason, /Quy tắc hệ thống:.*2\/5/);
  assert.equal(decide(level, { level: 'MEETS', listItems: items(5, 6, 8, 9) }).level, 'EXCEEDS');
  assert.equal(decide(level, { level: 'MEETS', listItems: items(6) }).level, 'PARTIAL');
  // Mục trùng, dòng không tồn tại và mục chỉ có ở phần Kỹ năng không được đếm để lên Đáp ứng.
  assert.equal(decide(level, { level: 'MEETS', listItems: [{ item: 'thuế', line: 6 }, { item: 'Thuế', line: 6 }, { item: 'kho', line: 99 }] }).level, 'PARTIAL');
  assert.equal(decide(level, { level: 'MEETS', listItems: items(6, 11) }).level, 'PARTIAL');
});

test('Quy tắc 2, 7: số lượng do code so với mốc; mốc AI đề xuất nhận từ 90%, mốc JD ghi rõ thì giữ đúng', () => {
  const level = 'Đã đối chiếu từ 100 hợp đồng. Vượt: Đã đối chiếu từ 300 hợp đồng gồm cả hợp đồng nước ngoài. Một phần: Dưới 50 hợp đồng.';
  const got = decide(level, { quantity: { value: 450, threshold: 100, line: 5 } });
  assert.equal(got.level, 'EXCEEDS');
  assert.match(got.reason, /450/);
  // Con số không có trong dòng CV mô hình chỉ thì bỏ qua.
  assert.equal(decide(level, { quantity: { value: 900, threshold: 100, line: 5 } }).level, 'PARTIAL');
  const cv = CV.map((line) => line.replace('450', '92'));
  const near = { quantity: { value: 92, threshold: 100, line: 5 } };
  assert.equal(decide(level, near, { cv }).level, 'MEETS');
  assert.equal(decide(level, near, { cv, jd: 'Đã đối chiếu tối thiểu 100 hợp đồng' }).level, 'PARTIAL');
  assert.equal(decide(level, { ...near, level: 'MEETS' }, { cv, jd: 'Đã đối chiếu tối thiểu 100 hợp đồng' }).level, 'PARTIAL');
});

test('Quy tắc 3: bằng chứng chỉ ở mục kỹ năng hoặc giới thiệu thì tối đa Một phần, trừ bằng cấp, chứng chỉ, ngoại ngữ', () => {
  assert.deepEqual([cvSections(CV)[1], cvSections(CV)[5], cvSections(CV)[10], cvSections(CV)[12]], ['INTRO', 'WORK', 'SKILLS', 'CERT']);
  const capped = decide('Đã dùng SAP', { level: 'MEETS', evidenceLines: [11] });
  assert.equal(capped.level, 'PARTIAL');
  assert.match(capped.reason, /mục kỹ năng/);
  assert.equal(decide('Có chứng chỉ tin học', { level: 'MEETS', evidenceLines: [11] }, { name: 'Chứng chỉ tin học' }).level, 'MEETS');
  // Mô hình chỉ dẫn dòng kỹ năng nhưng công cụ có ở công việc thì không hạ.
  assert.equal(decide('Đã dùng MISA', { level: 'MEETS', evidenceLines: [11], tools: [{ name: 'MISA', line: 7 }] }).level, 'MEETS');
  // CV không có tiêu đề mục thì không đủ căn cứ để hạ.
  assert.equal(decide('Đã dùng SAP', { level: 'MEETS', evidenceLines: [1] }, { cv: ['Dùng SAP ở công ty A'] }).level, 'MEETS');
});

test('Quy tắc 4: Vượt phải có số liệu, chứng chỉ hoặc vai trò dẫn dắt ở phần công việc; số năm khai mâu thuẫn thì tối đa Đáp ứng', () => {
  const plain = decide('Lập báo cáo thuế', { level: 'EXCEEDS', evidenceLines: [6] });
  assert.equal(plain.level, 'MEETS');
  assert.match(plain.reason, /mức Vượt/);
  assert.equal(decide('Đối chiếu', { level: 'EXCEEDS', evidenceLines: [5] }).level, 'EXCEEDS');
  assert.equal(decide('Dẫn dắt', { level: 'EXCEEDS', evidenceLines: [9] }).level, 'EXCEEDS');
  assert.equal(decide('CPA', { level: 'EXCEEDS', evidenceLines: [13] }).level, 'EXCEEDS');
  // Mốc thời gian không phải là số liệu.
  assert.equal(decide('Kế toán kho', { level: 'EXCEEDS', evidenceLines: [4] }).level, 'MEETS');
  const short = [job('Kế toán kho', 2020, 2022)];
  assert.equal(decide('Dẫn dắt', { level: 'EXCEEDS', evidenceLines: [9] }, { experience: short }).level, 'MEETS');
  assert.equal(decide('CPA', { level: 'EXCEEDS', evidenceLines: [13] }, { experience: short }).level, 'EXCEEDS');
});

test('Quy tắc 4: mức Vượt ghi mốc số năm thì số năm đi làm trên CV là căn cứ, không đòi thêm số liệu', () => {
  const level = 'Đã làm kế toán ở 1 trong các mảng: sản xuất, bán lẻ. Vượt: Có từ 3 năm làm kế toán mảng sản xuất. Một phần: Mảng dịch vụ.';
  const cv = CV.toSpliced(1, 1, 'Kế toán mảng sản xuất');
  const domain = (experience: typeof EXPERIENCE, change: Partial<ModelDecision> = {}) => decide(level, { level: 'EXCEEDS', evidenceLines: [6], ...change }, { cv, experience });
  assert.equal(domain([job('Kế toán kho', 2021, 2023)]).level, 'EXCEEDS');
  assert.equal(domain([job('Kế toán kho', 2022, 2023)]).level, 'MEETS');
  // Mô hình chỉ ra mục đúng mảng thì chỉ cộng các mục đó; thực tập và mục không ghi năm không được cộng.
  const mixed = [job('Kế toán bán lẻ', 2017, 2021), job('Kế toán kho', 2022, 2023)];
  assert.equal(domain(mixed, { relevantExperience: [2] }).level, 'MEETS');
  assert.equal(domain([job('Thực tập kế toán', 2019, 2023)]).level, 'MEETS');
  // Không nâng mức mô hình đã xếp, và CV khai số năm mâu thuẫn vẫn tối đa Đáp ứng.
  assert.equal(domain([job('Kế toán kho', 2016, 2023)], { level: 'MEETS' }).level, 'MEETS');
  assert.equal(decide(level, { level: 'EXCEEDS', evidenceLines: [6] }, { experience: [job('Kế toán kho', 2020, 2023)] }).level, 'MEETS');
});

test('Quy tắc 5: tên công cụ phải có trên CV; công cụ đa dụng quy đổi phải kèm việc đã làm', () => {
  assert.equal(decide('Đã dùng Bravo', { level: 'MEETS', evidenceLines: [7], tools: [{ name: 'Bravo', line: 7 }] }).level, 'PARTIAL');
  const excel = { level: 'MEETS', evidenceLines: [7], tools: [{ name: 'Excel', line: 7 }] } as const;
  assert.equal(decide('Đã dùng MISA hoặc công cụ tương đương', { ...excel, evidenceLines: [7], tools: [...excel.tools] }).level, 'PARTIAL');
  // Tiêu chí hỏi đúng công cụ đa dụng đó thì vẫn tính.
  assert.equal(decide('Đã dùng Excel', { ...excel, evidenceLines: [7], tools: [...excel.tools] }).level, 'MEETS');
  // Có dòng tả việc đã làm thì tính.
  assert.equal(decide('Đã dùng MISA hoặc công cụ tương đương', { ...excel, evidenceLines: [6, 7], tools: [...excel.tools] }).level, 'MEETS');
  assert.equal(decide('Đã dùng Fast hoặc công cụ tương đương', { level: 'MEETS', evidenceLines: [7], tools: [{ name: 'MISA', line: 7 }] }).level, 'MEETS');
});

test('Quy tắc 6: mọi nhánh của nghề đều tính kinh nghiệm dù mô hình bỏ sót; nghề khác không được tính', () => {
  const level = 'Tối thiểu 4 năm làm kế toán với các chức danh Kế toán thuế, Kế toán trưởng.';
  const years = (experience: ReturnType<typeof job>[], change: Partial<ModelDecision> = {}, name = 'Kinh nghiệm kế toán', text = level) =>
    decide(text, { level: 'PARTIAL', evidenceLines: [], requiredMonths: 48, ...change }, { name, groupName: 'Kinh nghiệm', experience });
  const kept = years([job('Kế toán kho', 2020, 2024)], { adjacentExperience: [1] });
  assert.equal(kept.level, 'MEETS');
  assert.match(kept.reason, /Kế toán kho/);
  assert.equal(years([job('Nhân viên bán hàng', 2020, 2024)], { adjacentExperience: [1] }).level, 'PARTIAL');
  const tester = 'Tối thiểu 4 năm làm kiểm thử với các chức danh Tester, QA/QC Engineer, Test Lead.';
  const sdet = job('Senior SDET', 2020, 2024, 'Thiết kế nền tảng kiểm thử cho 40 dịch vụ\nViết thư viện sinh dữ liệu kiểm thử\nHướng dẫn 3 kỹ sư');
  assert.equal(years([sdet], { adjacentExperience: [1] }, 'Kinh nghiệm kiểm thử phần mềm', tester).level, 'MEETS');
  assert.equal(years([job('Automation Tester', 2020, 2024)], {}, 'Kinh nghiệm kiểm thử phần mềm', tester).level, 'MEETS');
  // Lập trình viên có một việc kiểm thử, hoặc BA hỗ trợ kiểm thử, không phải là nghề kiểm thử.
  const dev = job('Backend Developer', 2020, 2024, 'Viết API đơn hàng\nViết kiểm thử đơn vị\nTối ưu truy vấn\nTriển khai lên máy chủ');
  assert.equal(years([dev], { adjacentExperience: [1] }, 'Kinh nghiệm kiểm thử phần mềm', tester).level, 'PARTIAL');
  // Yêu cầu gắn với một lĩnh vực hoặc chỉ tính một nhánh thì không tự nới.
  assert.equal(years([job('Kế toán kho', 2020, 2024)], { adjacentExperience: [1] }, 'Kinh nghiệm kế toán', 'Tối thiểu 4 năm làm kế toán trong lĩnh vực ngân hàng').level, 'PARTIAL');
});

test('Giữ kết luận của mô hình khi không quy tắc nào chạm tới, và vẫn hạ xuống Không đủ thông tin khi thiếu bằng chứng', () => {
  assert.deepEqual(decide('Lập báo cáo thuế', { level: 'MEETS' }), { level: 'MEETS', evidence: [CV[5]], reason: 'Lý do.' });
  assert.equal(decide('Lập báo cáo thuế', { level: 'MEETS', evidenceLines: [] }).level, 'UNKNOWN');
  assert.equal(decide('Lập báo cáo thuế', { level: 'NOT_MET' }).level, 'NOT_MET');
});
