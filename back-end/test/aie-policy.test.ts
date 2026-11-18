import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  cleanQuestions,
  cosine,
  detectLanguage,
  divergences,
  evaluationMachine,
  experienceLevel,
  experienceMonths,
  explain,
  findContacts,
  isLocalUrl,
  maskContacts,
  maskPersonal,
  normalizeWeights,
  percent,
  profileText,
  qualityStats,
  questionTargets,
  rankRows,
  requiredScore,
  requiredWarnings,
  settleLevel,
  splitChunks,
  totalScore,
  validEmail,
  validEvidence,
  validPhone,
  withoutContacts,
  type MatchLevel,
  type ScoreMap,
  type ScoredCriterion,
} from '../src/modules/aie/models/policy.ts';

const MAP: ScoreMap = { EXCEEDS: 100, MEETS: 100, PARTIAL: 50, NOT_MET: 0, UNKNOWN: 0 };
const period = (fromYear: number | null, fromMonth: number | null, toYear: number | null, toMonth: number | null, isCurrent = false) => ({ fromYear, fromMonth, toYear, toMonth, isCurrent });

test('BR-AIE-03: khoảng chồng nhau tính một lần, "Hiện tại" là tháng này, thiếu tháng lấy khoảng ngắn nhất', () => {
  assert.equal(experienceMonths([period(2020, 1, 2020, 3)], '2026-11'), 3);
  assert.equal(experienceMonths([period(2020, 1, 2022, 12), period(2022, 6, null, null, true)], '2026-11'), 83);
  assert.equal(experienceMonths([period(2020, null, 2021, null)], '2026-11'), 2);
  assert.equal(experienceMonths([period(2020, 1, 2020, 12), period(2023, 1, 2023, 6)], '2026-11'), 18);
  assert.equal(experienceMonths([period(2020, 1, 2021, 12), period(2020, 6, 2020, 9)], '2026-11'), 24);
  assert.equal(experienceMonths([period(null, 1, 2021, 1), period(2022, 1, 2021, 1), period(2020, 1, null, null)], '2026-11'), 0);
});

test('BR-AIE-07: ≥150% Vượt, ≥100% Đáp ứng, ≥50% Một phần, còn lại Không đáp ứng', () => {
  assert.equal(experienceLevel(36, 24), 'EXCEEDS');
  assert.equal(experienceLevel(35, 24), 'MEETS');
  assert.equal(experienceLevel(24, 24), 'MEETS');
  assert.equal(experienceLevel(12, 24), 'PARTIAL');
  assert.equal(experienceLevel(11, 24), 'NOT_MET');
});

test('BR-AIE-06: bằng chứng phải nguyên văn (bỏ qua khoảng trắng, hoa thường); thiếu bằng chứng hạ Không đủ thông tin', () => {
  const cv = 'Xây dựng API bằng\nNode.js   cho hệ thống';
  assert.deepEqual(validEvidence(['xây dựng api bằng node.js', 'Năm năm Java', '   '], cv), ['xây dựng api bằng node.js']);
  assert.equal(settleLevel('EXCEEDS', []), 'UNKNOWN');
  assert.equal(settleLevel('PARTIAL', []), 'UNKNOWN');
  assert.equal(settleLevel('MEETS', ['x']), 'MEETS');
  assert.equal(settleLevel('NOT_MET', []), 'NOT_MET');
});

test('BR-AIE-08, 09: điểm tổng theo trọng số, làm tròn 1 chữ số; cảnh báo tiêu chí bắt buộc, không trừ điểm', () => {
  const items: ScoredCriterion[] = [
    { name: 'A', weight: 33, kind: 'REQUIRED', level: 'MEETS' },
    { name: 'B', weight: 34, kind: 'REQUIRED', level: 'UNKNOWN' },
    { name: 'C', weight: 33, kind: 'PREFERRED', level: 'PARTIAL' },
    { name: 'D', weight: 0, kind: 'PREFERRED', level: 'NOT_MET' },
  ];
  assert.equal(totalScore(items, MAP), 49.5);
  assert.equal(totalScore([{ name: 'A', weight: 33, kind: 'PREFERRED', level: 'PARTIAL' }], { ...MAP, PARTIAL: 33 }), 10.9);
  assert.deepEqual(requiredWarnings(items), ['B']);
  assert.equal(requiredScore(items, MAP), 3300);
});

test('BR-AIE-11: điểm giảm dần, rồi ít cảnh báo, điểm nhóm bắt buộc cao, ứng tuyển sớm; chưa có kết quả nằm cuối không hạng', () => {
  const row = (id: string, score: number | null, warningCount = 0, required = 0, appliedAt = '2026-01-01 08:00:00') => ({ id, score, warningCount, requiredScore: required, appliedAt });
  const ranked = rankRows([row('chưa', null), row('E', 70), row('D', 80, 0, 100, '2026-01-02 08:00:00'), row('C', 80, 0, 100, '2026-01-01 08:00:00'), row('B', 80, 0, 200), row('F', 80, 1, 900), row('A', 90)]);
  assert.deepEqual(ranked.map((r) => r.id), ['A', 'B', 'C', 'D', 'F', 'E', 'chưa']);
  assert.deepEqual(ranked.map((r) => r.rank), [1, 2, 3, 4, 5, 6, null]);
});

test('BR-AIE-05: ẩn đúng thông tin cá nhân, không làm hỏng nội dung khác', () => {
  const text = ['Nguyễn Văn An', 'Email: an@ungvien.vn', 'Điện thoại: 0912 345 678', 'Ngày sinh: 20/05/1995', 'Giới tính: Nam', 'Tình trạng hôn nhân: Độc thân', 'Địa chỉ: 12 Lê Lợi', 'https://www.linkedin.com/in/an-nguyen', '27 tuổi', 'NGUYỄN VĂN AN từng làm tại Việt Nam', 'Package: npm', 'Stage: production', 'Node.js 5 năm'].join('\n');
  const masked = maskPersonal(text, 'Nguyễn Văn An');
  for (const secret of ['Nguyễn', 'NGUYỄN', 'an@ungvien', '0912', '20/05', 'Giới tính: Nam', 'Độc thân', 'Lê Lợi', 'linkedin', '27 tuổi']) assert.ok(!masked.includes(secret), secret);
  for (const kept of ['Việt Nam', 'Package: npm', 'Stage: production', 'Node.js 5 năm', 'Ngày sinh: [ẨN]']) assert.ok(masked.includes(kept), kept);
  assert.equal(maskPersonal('Tên (lạ) ở đây', 'Tên (lạ)'), '[ẨN] ở đây');
});

test('BR-AIE-02: email, SĐT sai định dạng để trống; SĐT đưa về đúng dạng REC yêu cầu', () => {
  assert.equal(validEmail(' an@x.vn '), 'an@x.vn');
  assert.equal(validEmail('an@x'), null);
  assert.equal(validPhone('0912.345.678'), '0912345678');
  assert.equal(validPhone('+84 912 345 678'), '0912345678');
  assert.equal(validPhone('12345'), null);
  assert.equal(validPhone(null), null);
  assert.deepEqual(findContacts('Mail a.b@c.vn, gọi 0912 345 678'), { email: 'a.b@c.vn', phone: '0912 345 678' });
  assert.equal(maskContacts('a.b@c.vn 0912345678 năm 2020-2021'), '[ẨN] [ẨN] năm 2020-2021');
});

test('AIE mục 9.1: chia đoạn theo mục, mỗi đoạn không quá 350 từ, không mất nội dung', () => {
  const long = Array.from({ length: 800 }, (_, i) => `từ${i}`).join(' ');
  const chunks = splitChunks(`KINH NGHIỆM\n\nCông ty A\nLàm API\n\nHỌC VẤN\nĐại học\n\n${long}`);
  assert.equal(chunks[0], 'KINH NGHIỆM\nCông ty A\nLàm API');
  assert.equal(chunks[1], 'HỌC VẤN\nĐại học');
  assert.ok(chunks.every((chunk) => chunk.split(/\s+/).length <= 350));
  assert.equal(chunks.slice(2).join(' '), long);
  assert.deepEqual(splitChunks('   \n\n'), []);
});

test('BR-AIE-04: trọng số đề xuất luôn tổng 100, mỗi tiêu chí ít nhất 1', () => {
  for (const weights of [[30, 30, 40], [1, 1, 1], [0, 0], [1000, 1, 1, 1, 1, 1, 1, 1, 1, 1], [33.3, 33.3, 33.4], [60, 60], [-5, 10]]) {
    const result = normalizeWeights(weights);
    assert.equal(result.reduce((sum, w) => sum + w, 0), 100, String(weights));
    assert.ok(result.every((w) => Number.isInteger(w) && w >= 1), String(result));
  }
  assert.deepEqual(normalizeWeights([30, 30, 40]), [30, 30, 40]);
});

test('BR-AIE-15: phân biệt máy chủ nội bộ và dịch vụ bên ngoài', () => {
  for (const url of ['http://localhost:11434/v1', 'http://127.0.0.1:8000/v1', 'http://10.0.0.5/v1', 'http://192.168.1.2/v1', 'http://172.20.0.3/v1', 'http://ollama:11434/v1', 'http://ai.local/v1', 'http://[::1]:8000/v1']) assert.ok(isLocalUrl(url), url);
  for (const url of ['https://api.openai.com/v1', 'https://8.8.8.8/v1', 'http://172.32.0.1/v1']) assert.ok(!isLocalUrl(url), url);
});

test('AIE mục 6.4: chuyển trạng thái lượt đánh giá', () => {
  assert.equal(evaluationMachine.next('QUEUED', 'START'), 'PROCESSING');
  assert.equal(evaluationMachine.next('PROCESSING', 'FINISH'), 'REVIEW');
  assert.equal(evaluationMachine.next('REVIEW', 'CONFIRM'), 'CONFIRMED');
  assert.equal(evaluationMachine.next('CONFIRMED', 'REOPEN'), 'REVIEW');
  assert.equal(evaluationMachine.next('FAILED', 'SUPERSEDE'), 'SUPERSEDED');
  assert.ok(!evaluationMachine.can('QUEUED', 'CONFIRM'));
  assert.ok(!evaluationMachine.can('SUPERSEDED', 'SUPERSEDE'));
  assert.ok(!evaluationMachine.can('CONFIRMED', 'CONFIRM'));
});

test('F06.1: điểm mạnh là tiêu chí đạt trọng số cao, điểm yếu là một phần, chưa đạt gồm cả không đủ thông tin', () => {
  const rows = [{ finalLevel: 'MEETS', weight: 10 }, { finalLevel: 'EXCEEDS', weight: 40 }, { finalLevel: 'PARTIAL', weight: 20 }, { finalLevel: 'UNKNOWN', weight: 15 }, { finalLevel: 'NOT_MET', weight: 15 }] as const;
  const { strengths, weaknesses, unmet } = explain([...rows]);
  assert.deepEqual(strengths.map((r) => r.weight), [40, 10]);
  assert.equal(weaknesses.length, 1);
  assert.equal(unmet.length, 2);
});

test('Nhận biết ngôn ngữ CV', () => {
  assert.equal(detectLanguage('Kinh nghiệm làm việc tại công ty phần mềm'), 'vi');
  assert.equal(detectLanguage('Worked as a backend engineer for five years'), 'en');
});

test('AIE-03: tiêu chí cần hỏi lại gồm Một phần, Không đáp ứng, Không đủ thông tin; bắt buộc trước, trọng số cao trước', () => {
  const r = (name: string, finalLevel: MatchLevel, kind: 'REQUIRED' | 'PREFERRED', weight: number) => ({ name, finalLevel, kind, weight });
  const picked = questionTargets([r('A', 'MEETS', 'REQUIRED', 40), r('B', 'UNKNOWN', 'PREFERRED', 30), r('C', 'PARTIAL', 'REQUIRED', 10), r('D', 'NOT_MET', 'REQUIRED', 20)], 2);
  assert.deepEqual(picked.map((p) => p.name), ['D', 'C']);
  assert.deepEqual(cleanQuestions([{ question: '  Câu 1? ', expected: ' Ý ' }, { question: 'câu 1?', expected: '' }, { question: '', expected: 'x' }, { question: 'Câu 2?', expected: '' }], 5), [
    { question: 'Câu 1?', expected: 'Ý' },
    { question: 'Câu 2?', expected: '' },
  ]);
});

test('AIE-05: tiêu chí lệch khi có từ 2 phiếu và chênh từ 2 điểm', () => {
  const card = (interviewer: string, scores: number[]) => ({ interviewer, items: ['A', 'B', 'C'].map((criterionName, i) => ({ criterionName, weight: [50, 30, 20][i], score: scores[i], note: null })) });
  const result = divergences([card('X', [5, 3, 1]), card('Y', [4, 5, 4])]);
  assert.deepEqual(result.map((d) => [d.criterionName, d.spread]), [['C', 3], ['B', 2]]);
  assert.deepEqual(divergences([card('X', [1, 1, 1])]), []);
});

test('AIE-04, AC-06.9: độ giống cosine, tỷ lệ phần trăm', () => {
  assert.equal(cosine([1, 0], [1, 0]), 1);
  assert.equal(cosine([1, 0], [0, 1]), 0);
  assert.equal(cosine([1, 0], [1, 0, 0]), null);
  assert.deepEqual(qualityStats([
    { aiLevel: 'UNKNOWN', finalLevel: 'MEETS' },
    { aiLevel: 'MEETS', finalLevel: 'MEETS' },
    { aiLevel: 'UNKNOWN', finalLevel: 'UNKNOWN' },
  ]), { total: 3, adjusted: 1, adjustedRate: 33.3, unknown: 2, unknownRate: 66.7 });
  assert.equal(percent(1, 0), 0);
});

test('AC-01.9, 01.11: văn bản đại diện hồ sơ và đầu vào tóm tắt không có thông tin liên hệ', () => {
  const profile = { fullName: 'A', email: 'a@x.vn', phone: '0900000000', experience: [{ title: 'Backend', description: 'API', skills: ['Node.js'] }], skills: ['SQL'], certificates: [{ name: 'AWS' }] };
  assert.deepEqual(Object.keys(withoutContacts(profile)).toSorted(), ['certificates', 'experience', 'skills']);
  assert.equal(profileText(profile), 'Backend. API. Node.js\nSQL\nAWS');
});
