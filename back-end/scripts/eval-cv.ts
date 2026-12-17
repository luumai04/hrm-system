// Đo chất lượng AIE bằng mô hình thật trên bộ 10 CV Business Analyst có đáp án (docs/cv seed/Dap_an_cham_10_CV_BA.xlsx).
// Chạy trên PGlite trong bộ nhớ, không đụng database thật: node scripts/eval-cv.ts [tên LLM] [tên embedding]
// Cần GEMINI_API_KEY trong .env. Gửi ra ngoài đã che thông tin cá nhân (BR-AIE-15), nhưng gói miễn phí có thể dùng dữ liệu gửi lên.
// Đo: mức từng tiêu chí, điểm và hạng theo bảng điểm của đáp án, họ tên, số tháng kinh nghiệm, cảnh báo, câu chữ của lý do và tóm tắt.
import 'dotenv/config';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import ExcelJS from 'exceljs';
import { sql } from 'drizzle-orm';

const CV_DIR = resolve('../docs/cv seed');
const KEY_FILE = join(CV_DIR, 'Dap_an_cham_10_CV_BA.xlsx');
const BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/openai';
const [llmName = 'gemini-3.5-flash', embeddingName = 'gemini-embedding-001'] = process.argv.slice(2);
const apiKey = process.env.GEMINI_API_KEY?.trim();
if (!apiKey) throw new Error('Chưa có GEMINI_API_KEY trong back-end/.env');

// File CV lưu vào thư mục tạm, không lên S3; dùng lại dữ liệu OCR đã tải để khỏi tải lại.
const storage = mkdtempSync(join(tmpdir(), 'hrm-eval-'));
if (existsSync('storage/tessdata')) cpSync('storage/tessdata', join(storage, 'tessdata'), { recursive: true });
process.env.STORAGE_DIR = storage;

const { openDb, db, closeDb } = await import('../src/shared/db.ts');
const { loadSettings, saveSetting } = await import('../src/shared/settings.ts');
const { SYSTEM } = await import('../src/shared/actor.ts');
const { createContainer } = await import('../src/container.ts');

// JD Business Analyst (IVYTECH) đã bỏ thông tin liên hệ của công ty.
const JD = {
  title: 'Business Analyst (Fresher – Junior – Middle)',
  description: [
    '- Ứng dụng AI xuyên suốt từ nghiên cứu thị trường, phân tích dữ liệu đến lên tài liệu và tối ưu sản phẩm.',
    '- Làm việc trực tiếp cùng Ban Giám đốc và Khối Kinh doanh trong các dự án Viễn thông – CNTT, Chuyển đổi số SME, AI và Nội dung số; đóng góp góc nhìn chiến lược để tạo ra sản phẩm thực tế.',
    '- Môi trường trẻ, tốc độ cao, sẵn sàng thử nghiệm công nghệ mới.',
  ].join('\n'),
  requirements: [
    '- Tốt nghiệp Đại học/Cao đẳng chuyên ngành CNTT, Toán tin, Điện tử viễn thông, Kinh tế, Thương mại hoặc các ngành liên quan.',
    '- Có tư duy sản phẩm (Product Mindset) và nhạy bén với kinh doanh: biết nghiên cứu thị trường, phân tích nhu cầu để đưa ra giải pháp thiết thực.',
    '- Có kinh nghiệm soạn thảo tài liệu đặc tả yêu cầu (BRD, SRS, User Stories, Use Case), vẽ sơ đồ quy trình (BPMN, Flowchart) và thiết kế luồng màn hình/wireframe cơ bản (Figma, Draw.io...).',
    '- Giao tiếp mượt mà, tự tin thuyết trình và phản biện logic.',
    '- Điểm cộng lớn: có hiểu biết và đã chủ động ứng dụng AI vào công việc hằng ngày.',
  ].join('\n'),
  benefits: '- Thu nhập 6.000.000 – 20.000.000+ VNĐ/tháng, thỏa thuận theo năng lực.',
};

// Bộ tiêu chí theo sheet "Tiêu chí" của đáp án, đúng thứ tự C1..C8. Đáp án chỉ cảnh báo C1, C2 nên chỉ hai tiêu chí này bắt buộc.
const CRITERIA = [
  { name: 'Học vấn thuộc ngành phù hợp', groupName: 'Học vấn', kind: 'REQUIRED', weight: 10, level: 'Tốt nghiệp Cao đẳng/Đại học ngành CNTT, Toán tin, Điện tử viễn thông, Kinh tế, Thương mại hoặc ngành liên quan' },
  { name: 'Kinh nghiệm soạn tài liệu đặc tả yêu cầu', groupName: 'Kinh nghiệm', kind: 'REQUIRED', weight: 25, level: 'Đã tự soạn BRD, SRS, User Story hoặc Use Case khi làm BA; chỉ có trong đồ án hoặc thực tập thì là đáp ứng một phần' },
  { name: 'Vẽ sơ đồ quy trình', groupName: 'Kỹ năng chuyên môn', kind: 'PREFERRED', weight: 10, level: 'Vẽ sơ đồ quy trình bằng BPMN hoặc Flowchart' },
  { name: 'Thiết kế luồng màn hình, wireframe', groupName: 'Kỹ năng chuyên môn', kind: 'PREFERRED', weight: 10, level: 'Thiết kế luồng màn hình, wireframe cơ bản bằng Figma, Draw.io hoặc công cụ tương đương' },
  { name: 'Tư duy sản phẩm, nghiên cứu thị trường', groupName: 'Kỹ năng chuyên môn', kind: 'PREFERRED', weight: 15, level: 'Đã nghiên cứu thị trường hoặc phân tích nhu cầu người dùng, khách hàng để đề xuất giải pháp' },
  { name: 'Giao tiếp, thuyết trình, phản biện logic', groupName: 'Kỹ năng mềm', kind: 'PREFERRED', weight: 10, level: 'Có việc cụ thể thể hiện trình bày, thuyết trình hoặc phản biện, bảo vệ giải pháp' },
  { name: 'Ứng dụng AI vào công việc', groupName: 'Kỹ năng chuyên môn', kind: 'PREFERRED', weight: 10, level: 'Đã chủ động dùng công cụ AI trong công việc hằng ngày' },
  { name: 'Lĩnh vực Viễn thông – CNTT, chuyển đổi số, AI', groupName: 'Kinh nghiệm', kind: 'PREFERRED', weight: 10, level: 'Đã làm việc trong lĩnh vực Viễn thông – CNTT, chuyển đổi số cho SME, AI hoặc nội dung số' },
] as const;

// Số tháng đi làm hệ thống phải tính (không tính thực tập, khoảng trùng tính một lần), lấy từ sheet "Ghi chú từng CV":
// cột E cho người làm BA, cột F cho người làm nghề khác (CV05-07). CV03, CV09 đáp án ghi 3 và 4 tháng nhưng đó là thực tập,
// theo quy tắc đã chốt 16/12/2026 thì là 0.
const EXPECTED_MONTHS: Record<string, number> = { CV01: 66, CV02: 30, CV03: 0, CV04: 106, CV05: 54, CV06: 30, CV07: 77, CV08: 48, CV09: 0, CV10: 0 };

const LEVELS: Record<string, string> = { 'Vượt': 'EXCEEDS', 'Đáp ứng': 'MEETS', 'Một phần': 'PARTIAL', 'Không đáp ứng': 'NOT_MET', 'Không đủ thông tin': 'UNKNOWN' };
const LABEL = Object.fromEntries(Object.entries(LEVELS).map(([vi, code]) => [code, vi]));
const ORDER = ['UNKNOWN', 'NOT_MET', 'PARTIAL', 'MEETS', 'EXCEEDS'];
const KEY_POINTS: Record<string, number> = { EXCEEDS: 100, MEETS: 80, PARTIAL: 50, NOT_MET: 0, UNKNOWN: 0 }; // Bảng điểm của đáp án.
const VIETNAMESE_MARKS = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;
const fold = (s: string) => s.normalize('NFC').toLocaleLowerCase('vi').replace(/\s+/g, ' ').trim();
const cell = (c: ExcelJS.CellValue) => (c && typeof c === 'object' && 'result' in c ? c.result : c);
const keyScore = (levels: string[]) => Math.round(levels.reduce((sum, level, i) => sum + (KEY_POINTS[level] * CRITERIA[i].weight) / 100, 0) * 10) / 10;
const ranks = (scores: number[]) => scores.map((s) => scores.filter((other) => other > s).length + 1);

async function readKey() {
  const book = new ExcelJS.Workbook();
  await book.xlsx.readFile(KEY_FILE);
  const answers: { code: string; name: string; levels: string[] }[] = [];
  book.getWorksheet('Đáp án')!.eachRow((row, i) => {
    const v = (row.values as ExcelJS.CellValue[]).slice(1).map(cell);
    if (i >= 3 && typeof v[0] === 'string' && v[0].startsWith('CV')) answers.push({ code: v[0], name: String(v[1]), levels: v.slice(2, 10).map((x) => LEVELS[String(x)]) });
  });
  const notes = new Map<string, string>();
  book.getWorksheet('Ghi chú từng CV')!.eachRow((row) => {
    const v = (row.values as ExcelJS.CellValue[]).slice(1).map(cell);
    if (typeof v[0] === 'string' && v[0].startsWith('CV')) notes.set(v[0], `${v[3]} ${v[6]}`);
  });
  return answers.map((a) => ({ ...a, note: notes.get(a.code) ?? '' }));
}

// Câu chữ HR đọc: không có số dòng CV, không viết mã mức tiếng Anh, có dấu tiếng Việt, điểm viết dấu phẩy, số liệu có trong CV.
function wordingProblems(text: string, cv: string, generatedByCode: boolean) {
  const problems: string[] = [];
  if (/\[\d+\]|(?:dòng|line)\s*\d/iu.test(text)) problems.push('có số dòng CV');
  if (/\b(?:EXCEEDS|MEETS|PARTIAL|NOT_MET|UNKNOWN)\b/.test(text)) problems.push('có mã mức tiếng Anh');
  if (/\d+\.\d+\s*(?:\/\s*100|điểm)/u.test(text)) problems.push('điểm viết dấu chấm');
  if (text.split(/\s+/).length >= 6 && !VIETNAMESE_MARKS.test(text)) problems.push('không dấu');
  if (!generatedByCode) {
    const digits = cv.replace(/\s+/g, ' ');
    // Điểm tổng trong tóm tắt ("91/100") do hệ thống tính, không có trong CV.
    const unknown = (text.replace(/\d+(?:[.,]\d+)?\s*\/\s*100/g, '').match(/\d+(?:[.,]\d+)?/g) ?? []).filter((n) => !digits.includes(n) && !digits.includes(n.replace(',', '.')));
    if (unknown.length) problems.push(`số không có trong CV: ${[...new Set(unknown)].join(', ')}`);
  }
  return problems;
}

await openDb('pglite://');
await loadSettings();
const container = createContainer();
await container.seed();
const { models, pipeline } = container.modules.aie.services;
const { hiring, candidates } = container.modules.rec.services;
const { org } = container.modules.core.services;
const hr = { ...SYSTEM, name: 'Đánh giá AIE', roles: ['ADMIN'] };

await saveSetting('aie.allow_external', true);
await models.checkVector();
for (const [kind, name] of [['LLM', llmName], ['EMBEDDING', embeddingName]] as const) {
  const model = await models.create(SYSTEM, { kind, name, baseUrl: BASE_URL, apiKey });
  const tested = await models.test(model.id);
  if (tested.status !== 'READY') throw new Error(`${kind} ${name}: ${tested.status} ${tested.statusNote ?? ''}`);
  await models.activate(SYSTEM, model.id);
}

const department = (await org.createDepartment(hr, { code: 'SP', name: 'Sản phẩm', parentId: null, headEmployeeId: null, description: null }))!;
const position = (await org.createPosition(hr, { name: 'Business Analyst', description: null }))!;
const job = await hiring.createJob(hr, {
  ...JD,
  departmentId: department.id,
  positionId: position.id,
  quantity: 2,
  workplace: 'Hà Nội',
  salaryMin: 6_000_000,
  salaryMax: 20_000_000,
  experience: 'Không yêu cầu (Fresher – Middle)',
  educationLevel: 'COLLEGE',
  deadline: null,
  ownerId: null,
  requestId: null,
  workType: 'FULL_TIME',
});
await hiring.saveCriteria(hr, job.id, CRITERIA.map((c) => ({ ...c })));
await hiring.changeJobStatus(hr, job.id, 'OPEN');

// Đi đúng luồng HR: tải hàng loạt, AI đọc CV, HR xác nhận bằng thông tin AI trích, rồi mới chấm.
const files = readdirSync(CV_DIR).filter((f) => f.endsWith('.pdf')).sort();
const started = Date.now();
console.log(`Mô hình ${llmName}. Đang đọc ${files.length} CV...`);
const uploads = files.map((name) => {
  const buffer = readFileSync(join(CV_DIR, name));
  return { originalname: name, mimetype: 'application/pdf', size: buffer.length, buffer } as Parameters<typeof candidates.bulkUpload>[2][number];
});
await candidates.bulkUpload(hr, job.id, uploads);
await pipeline.drain();

type Row = Record<string, unknown>;
const rows = async (query: ReturnType<typeof sql>) => ((await db().execute(query)) as unknown as { rows: Row[] }).rows;
const applications = await rows(sql`
  SELECT a.id, a.stage, f.name AS file, d.profile
  FROM rec_applications a
  JOIN LATERAL (SELECT fl.name FROM rec_cvs cv JOIN files fl ON fl.id = cv.file_id WHERE cv.application_id = a.id ORDER BY cv.version DESC LIMIT 1) f ON true
  LEFT JOIN LATERAL (SELECT profile FROM aie_documents WHERE application_id = a.id ORDER BY id DESC LIMIT 1) d ON true
  WHERE a.job_id = ${job.id}`);
for (const a of applications.filter((x) => x.stage === 'CONFIRMING')) {
  const p = (a.profile ?? {}) as { fullName?: string; email?: string; phone?: string };
  await candidates.confirm(hr, Number(a.id), { fullName: p.fullName ?? `Ứng viên ${String(a.file).slice(0, 4)}`, email: p.email ?? null, phone: p.phone ?? null, source: 'Đánh giá AIE', referrerId: null, consent: true, note: null }, null);
}
console.log('Đã xác nhận hồ sơ, đang chấm...');
await pipeline.drain();

const results = await rows(sql`
  SELECT f.name AS file, e.status, e.ai_score, e.warnings, e.summary, e.error_code, e.duration_ms,
         d.text, d.profile, d.experience_months, d.warning, d.ocr_pages,
         (SELECT json_agg(json_build_object('level', r.ai_level, 'reason', r.reason) ORDER BY r.id) FROM aie_results r WHERE r.evaluation_id = e.id) AS criteria
  FROM aie_evaluations e
  JOIN rec_applications a ON a.id = e.application_id
  JOIN LATERAL (SELECT fl.name FROM rec_cvs cv JOIN files fl ON fl.id = cv.file_id WHERE cv.application_id = a.id ORDER BY cv.version DESC LIMIT 1) f ON true
  LEFT JOIN LATERAL (SELECT * FROM aie_documents WHERE application_id = a.id ORDER BY id DESC LIMIT 1) d ON true
  WHERE a.job_id = ${job.id} AND e.id IN (SELECT max(id) FROM aie_evaluations GROUP BY application_id)`);

const key = await readKey();
const checks = { cells: 0, sameLevel: 0, higher: 0, lower: 0, scoreGap: 0, names: 0, months: 0, docWarnings: 0, wording: 0, texts: 0, failed: 0 };
const report: { code: string; name: string; keyScore: number; aiScore: number; lines: string[] }[] = [];
for (const answer of key) {
  const r = results.find((x) => String(x.file).startsWith(answer.code));
  const lines: string[] = [];
  if (!r?.criteria) {
    checks.failed += 1;
    report.push({ code: answer.code, name: answer.name, keyScore: keyScore(answer.levels), aiScore: -1, lines: [`Không có kết quả: ${r?.status ?? 'không thấy hồ sơ'} ${r?.error_code ?? ''}`] });
    continue;
  }
  const criteria = r.criteria as { level: string; reason: string }[];
  const levels = criteria.map((c) => c.level);
  levels.forEach((level, i) => {
    checks.cells += 1;
    if (level === answer.levels[i]) return void (checks.sameLevel += 1);
    if (ORDER.indexOf(level) > ORDER.indexOf(answer.levels[i])) checks.higher += 1;
    else checks.lower += 1;
    lines.push(`C${i + 1} ${CRITERIA[i].name}: AI ${LABEL[level]}, đáp án ${LABEL[answer.levels[i]]}. ${criteria[i].reason}`);
  });
  const profile = r.profile as { fullName: string | null; languages: { language: string; level: string | null }[] };
  const nameOk = fold(profile.fullName ?? '') === fold(answer.name);
  if (nameOk) checks.names += 1;
  else lines.push(`Họ tên: AI đọc "${profile.fullName ?? '(trống)'}", đúng là "${answer.name}"`);
  const months = Number(r.experience_months);
  if (months === EXPECTED_MONTHS[answer.code]) checks.months += 1;
  else lines.push(`Số tháng đi làm: hệ thống ${months}, đúng là ${EXPECTED_MONTHS[answer.code]}`);
  const warning = String(r.warning ?? '');
  const needsInjection = /chữ ẩn/i.test(answer.note);
  const needsOcr = /OCR/.test(answer.note);
  const warningOk = /giống câu lệnh/.test(warning) === needsInjection && /ảnh scan/.test(warning) === needsOcr;
  if (warningOk) checks.docWarnings += 1;
  else lines.push(`Cảnh báo CV: cần ${[needsInjection && 'câu lệnh', needsOcr && 'ảnh scan'].filter(Boolean).join(', ') || 'không có'}, hệ thống ghi "${warning || '(không có)'}"`);
  const odd = profile.languages.filter((l) => !l.language.startsWith('Tiếng '));
  if (odd.length) lines.push(`Ngoại ngữ chưa chuẩn hóa: ${odd.map((l) => l.language).join(', ')}`);
  const texts = [...criteria.map((c) => ({ text: c.reason, code: c.reason.startsWith('Cộng được') })), { text: String(r.summary ?? ''), code: false }];
  for (const t of texts) {
    checks.texts += 1;
    const problems = wordingProblems(t.text, String(r.text), t.code);
    if (problems.length) {
      checks.wording += 1;
      lines.push(`Câu chữ (${problems.join('; ')}): ${t.text.slice(0, 160)}`);
    }
  }
  const ai = keyScore(levels);
  checks.scoreGap += Math.abs(ai - keyScore(answer.levels));
  report.push({ code: answer.code, name: answer.name, keyScore: keyScore(answer.levels), aiScore: ai, lines: [`Điểm hệ thống ${r.ai_score}, cảnh báo bắt buộc ${JSON.stringify(r.warnings)}, ${Math.round(Number(r.duration_ms) / 1000)} giây`, ...lines] });
}

const keyRanks = ranks(report.map((r) => r.keyScore));
const aiRanks = ranks(report.map((r) => r.aiScore));
for (const [i, r] of report.entries()) {
  console.log(`\n${r.code} ${r.name}: đáp án ${r.keyScore} (hạng ${keyRanks[i]}), AI ${r.aiScore} (hạng ${aiRanks[i]}) theo bảng điểm đáp án`);
  for (const line of r.lines) console.log(`  - ${line}`);
}
const done = report.length - checks.failed;
const pct = (n: number, total: number) => `${n}/${total} (${total ? Math.round((n / total) * 100) : 0}%)`;
console.log(`\n== Tổng hợp (${llmName}, ${Math.round((Date.now() - started) / 1000)} giây)`);
console.log(`Mức tiêu chí trùng đáp án: ${pct(checks.sameLevel, checks.cells)}; AI cao hơn ${checks.higher}, thấp hơn ${checks.lower}`);
console.log(`Lệch điểm trung bình theo bảng điểm đáp án: ${(checks.scoreGap / Math.max(done, 1)).toFixed(1)}`);
console.log(`Đúng hạng: ${report.filter((_, i) => keyRanks[i] === aiRanks[i]).length}/${report.length}`);
console.log(`Họ tên đúng: ${pct(checks.names, done)}; số tháng đúng: ${pct(checks.months, done)}; cảnh báo CV đúng: ${pct(checks.docWarnings, done)}`);
console.log(`Lý do, tóm tắt có lỗi câu chữ: ${pct(checks.wording, checks.texts)}; CV chấm lỗi: ${checks.failed}`);
await closeDb();
process.exit(0);
