// Đo phần tách JD thành tiêu chí (aie-9) bằng mô hình thật: AI tách JD của vị trí, chấm vài CV theo bộ vừa tách rồi so điểm với file đáp án.
// Chỉ đọc database, không lưu tiêu chí hay điểm. Chạy: node scripts/eval-jd.ts <tester|ba> [tệp tiêu chí .json để dùng lại] [--moi] [--chi-tach]
// Nhóm mặc định dùng để chỉnh lời nhắc; --moi chấm nhóm CV không dùng khi chỉnh.
import 'dotenv/config';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import ExcelJS from 'exceljs';
import pg from 'pg';
import { openDb } from '../src/shared/db.ts';
import { chatJson } from '../src/shared/adapters/llm.ts';
import { nowStr } from '../src/shared/clock.ts';
import { loadSettings } from '../src/shared/settings.ts';
import { cvCriteria, maskPersonal, matchUnits, numberLines, totalScore } from '../src/modules/aie/models/policy.ts';
// Nạp hai module để có khai báo cấu hình (số lần thử lại, bảng điểm, nhóm tiêu chí).
import '../src/modules/rec/index.ts';
import '../src/modules/aie/index.ts';
import { createModelService } from '../src/modules/aie/services/ai-model.service.ts';
import { createJdService } from '../src/modules/aie/services/jd.service.ts';
import { currentScoreMap } from '../src/modules/aie/services/model-call.ts';
import { decideCriterion, jdText } from '../src/modules/aie/models/scoring-rules.ts';
import { matchPrompt, matchSchema } from '../src/modules/aie/services/prompts.ts';

const SETS = {
  tester: { jobId: 5, file: '../docs/cv seed/Cham_diem_theo_policy (1).xlsx', names: ['Hoàng Thị Thanh Mai', 'Võ Thị Kim Ngân', 'Cao Xuân Phúc', 'Châu Mỹ Duyên', 'Dương Thế Vinh'], held: ['Trương Vĩnh Khang', 'Vũ Đình Trọng', 'Phùng Khánh Linh', 'Đỗ Minh Quân', 'Tô Ngọc Hiếu'] },
  ba: { jobId: 4, file: '../docs/cv seed/Dap_an_cham_10_CV_BA.xlsx', names: ['Nguyễn Minh Anh', 'Trần Quốc Bảo', 'Vũ Hoàng Nam', 'Đặng Ngọc Mai', 'Bùi Thanh Tùng'], held: ['Lê Thu Hà', 'Phạm Đức Long', 'Hoàng Gia Huy', 'Ngô Phương Linh', 'Đinh Khánh Vy'] },
} as const;
const setName = process.argv[2] as keyof typeof SETS;
const { jobId, file } = SETS[setName];
const names = process.argv.includes('--moi') ? SETS[setName].held : SETS[setName].names;
const PARTIAL = 50;

// Điểm đáp án tính với "Một phần" 50 điểm: file Tester ghi mức bằng chữ ở sheet Mức và điểm, file BA đã dùng 50.
async function answers() {
  const book = new ExcelJS.Workbook();
  await book.xlsx.readFile(file);
  const text = (v: ExcelJS.CellValue) => String(v && typeof v === 'object' && 'result' in v ? v.result : v ?? '').trim();
  const POINTS: Record<string, number> = { 'Vượt yêu cầu': 100, 'Đáp ứng': 80, 'Đáp ứng một phần': PARTIAL };
  const found = new Map<string, number>();
  if (setName === 'ba') book.getWorksheet('Đáp án')!.eachRow((row) => void (text(row.getCell(1).value).startsWith('CV') && found.set(text(row.getCell(2).value), Number(text(row.getCell(19).value)))));
  else {
    const weights = [18, 4, 14, 8, 11, 6, 6, 9, 10, 4, 3, 3];
    book.getWorksheet('Mức và điểm')!.eachRow((row, i) => void (i >= 5 && found.set(text(row.getCell(2).value), weights.reduce((sum, w, k) => sum + (POINTS[text(row.getCell(5 + k).value)] ?? 0) * w, 0) / 96)));
  }
  return found;
}

await openDb(process.env.DATABASE_URL!);
await loadSettings();
const models = createModelService();
await models.checkVector();
const state = await models.usable();
if (state.problem !== null) throw new Error(state.problem);
const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
const job = (await db.query('select * from rec_jobs where id=$1', [jobId])).rows[0];
const analysis = (await db.query('select data from aie_job_analyses where job_id=$1', [jobId])).rows[0]?.data ?? { technologies: [], domains: [], keywords: [] };
const cvs = (await db.query(`select distinct on (a.id) a.id, c.full_name, d.text, d.profile from rec_applications a join rec_candidates c on c.id=a.candidate_id join aie_documents d on d.application_id=a.id where a.job_id=$1 and c.full_name = any($2) order by a.id, d.id desc`, [jobId, [...names]])).rows;
await db.end();

const saved = process.argv[3];
const criteria = saved && existsSync(saved) ? JSON.parse(readFileSync(saved, 'utf8')) : await createJdService({ models }).suggestCriteria(job);
if (saved) writeFileSync(saved, JSON.stringify(criteria, null, 1));
console.log(`== ${job.title} (${state.llm.name}): ${criteria.length} tiêu chí`);
for (const c of criteria) console.log(`${String(c.weight).padStart(3)}% ${c.kind === 'REQUIRED' ? 'BB' : 'ƯT'}${c.interviewOnly ? ' PV' : ''} ${c.name} [${c.proposed.join(',')}]\n     ${c.level}`);

// Mô hình thỉnh thoảng treo (thử 28/12/2026): bỏ lượt quá 75 giây rồi gọi lại, tối đa 4 lần.
async function ask(unit: any[], text: string, experience: any) {
  for (let n = 1; ; n += 1) {
    try {
      return await chatJson(state.llm!, matchPrompt(unit, text, experience, analysis), matchSchema, AbortSignal.timeout(75_000));
    } catch (error) {
      if (n >= 4) throw error;
      await new Promise((done) => setTimeout(done, 3000 * n));
    }
  }
}

if (process.argv.includes('--chi-tach')) process.exit(0);
const key = await answers();
const scored = cvCriteria(criteria) as typeof criteria;
const units = matchUnits(scored) as (typeof criteria)[];
const LETTER = { EXCEEDS: 'V', MEETS: 'Đ', PARTIAL: 'P', NOT_MET: 'K', UNKNOWN: '?' };
const map = currentScoreMap();
const rows = await Promise.all(cvs.map(async (cv) => {
  const lines = numberLines(maskPersonal(cv.text, [cv.profile.fullName, cv.full_name]));
  const levels = new Map<string, { level: keyof typeof LETTER; reason: string }>();
  await Promise.all(units.map(async (unit) => {
    const reply = await ask(unit, lines.text, cv.profile.experience);
    unit.forEach((c: any, i: number) => {
      const d = reply.criteria.find((x) => x.number === i + 1);
      if (!d) return void levels.set(c.name, { level: 'UNKNOWN', reason: 'Mô hình bỏ sót' });
      levels.set(c.name, decideCriterion(c, d, { lines: lines.lines, experience: cv.profile.experience, month: nowStr().slice(0, 7), jd: jdText(job) }));
    });
  }));
  return { name: cv.full_name as string, levels, score: totalScore(scored.map((c: any) => ({ ...c, level: levels.get(c.name)!.level })), map) };
}));
rows.sort((a, b) => (key.get(b.name) ?? 0) - (key.get(a.name) ?? 0));
console.log('\nỨng viên | đáp án | AI | lệch | từng tiêu chí (V vượt, Đ đáp ứng, P một phần, K không, ? thiếu thông tin)');
for (const r of rows) console.log(`${r.name} | ${key.get(r.name)?.toFixed(1)} | ${r.score} | ${(r.score - (key.get(r.name) ?? 0)).toFixed(1)} | ${scored.map((c: any) => LETTER[r.levels.get(c.name)!.level]).join(' ')}`);
console.log(`Lệch trung bình ${(rows.reduce((s, r) => s + Math.abs(r.score - (key.get(r.name) ?? 0)), 0) / rows.length).toFixed(1)}`);
if (process.env.REASONS) for (const r of rows) for (const c of scored) console.log(`${r.name} | ${c.name} | ${LETTER[r.levels.get(c.name)!.level]} | ${r.levels.get(c.name)!.reason}`);
process.exitCode = 0;
setTimeout(() => process.exit(0), 200);
