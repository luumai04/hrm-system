// Thử AI làm rõ JD nháp của Trưởng phòng (luồng nhu cầu tuyển dụng, chốt 22/12/2026) bằng mô hình thật, rồi gợi ý tiêu chí từ JD đã làm rõ.
// Chạy trên PGlite trong bộ nhớ, không đụng database thật: node scripts/try-jd.ts [tên LLM] [tên embedding]
// Cần GEMINI_API_KEY trong .env. JD nháp là dữ liệu demo công ty Future, không có thông tin cá nhân.
// Kiểm tự động: số không có trong bản nháp (bịa số năm, lương), chữ phân biệt (tuổi, giới tính...), mỗi ý một dòng có gạch đầu dòng.
import 'dotenv/config';

const BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/openai';
const [llmName = 'gemini-3.5-flash-lite', embeddingName = 'gemini-embedding-001'] = process.argv.slice(2);
const PAUSE_MS = Number(process.env.PAUSE_MS ?? 6_000);
const apiKey = process.env.GEMINI_API_KEY?.trim();
if (!apiKey) throw new Error('Chưa có GEMINI_API_KEY trong back-end/.env');

const { openDb, closeDb } = await import('../src/shared/db.ts');
const { loadSettings, saveSetting } = await import('../src/shared/settings.ts');
const { SYSTEM } = await import('../src/shared/actor.ts');
const { createContainer } = await import('../src/container.ts');

// Ba kiểu bản nháp Trưởng phòng hay viết: sơ sài, lộn xộn có yêu cầu phân biệt, khá đủ.
const DRAFTS = [
  {
    name: 'Sơ sài',
    title: 'Kế toán tổng hợp',
    description: 'làm kế toán cho cty, báo cáo thuế, lương',
    requirements: 'có kinh nghiệm, cẩn thận, biết misa',
    benefits: null,
  },
  {
    name: 'Lộn xộn, có yêu cầu phân biệt',
    title: 'Nhân viên kinh doanh',
    description: 'Tìm khách hàng mới cho phần mềm của Future, chủ yếu doanh nghiệp nhỏ ở Hà Nội. Gọi điện, gặp khách, demo sản phẩm. Chăm sóc khách cũ. Báo cáo doanh số hàng tuần cho trưởng phòng. Có thể đi công tác tỉnh.',
    requirements: 'Nữ dưới 28 tuổi, ngoại hình ưa nhìn. Giỏi tiếng Anh. Đã từng bán phần mềm hoặc dịch vụ cho doanh nghiệp thì tốt. Chịu được áp lực doanh số. Có xe máy.',
    benefits: 'lương cứng + hoa hồng, thưởng tháng 13, bảo hiểm đầy đủ',
  },
  {
    name: 'Khá đủ',
    title: 'Lập trình viên back-end',
    description: [
      '- Phát triển API cho hệ thống quản lý nhân sự viết bằng Node.js, TypeScript.',
      '- Thiết kế cơ sở dữ liệu PostgreSQL, tối ưu truy vấn.',
      '- Viết test tự động, tham gia review code.',
      '- Phối hợp với front-end và BA để làm rõ yêu cầu.',
    ].join('\n'),
    requirements: [
      '- Tối thiểu 2 năm kinh nghiệm lập trình back-end với Node.js.',
      '- Thành thạo TypeScript, SQL, PostgreSQL.',
      '- Hiểu REST API, Git.',
      '- Ưu tiên ứng viên đã làm với Docker, AWS.',
      '- Đọc hiểu tài liệu tiếng Anh.',
    ].join('\n'),
    benefits: '- Lương 20 – 30 triệu/tháng.\n- Nghỉ phép 14 ngày/năm.\n- Làm việc 08:30 – 17:30 từ thứ Hai đến thứ Sáu.',
  },
];

const BANNED = /\b(nữ|nam|tuổi|giới tính|ngoại hình|ưa nhìn|hôn nhân|độc thân|quê)\b/i;
const numbers = (s: string) => new Set((s.match(/\d+(?:[.,]\d+)?/g) ?? []).map((n) => n.replace(',', '.')));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function check(draft: (typeof DRAFTS)[number], out: { description: string; requirements: string; benefits: string }) {
  const problems: string[] = [];
  const known = numbers([draft.title, draft.description, draft.requirements, draft.benefits ?? ''].join('\n'));
  const all = [out.description, out.requirements, out.benefits].join('\n');
  const invented = [...numbers(all)].filter((n) => !known.has(n));
  if (invented.length) problems.push(`số không có trong bản nháp: ${invented.join(', ')}`);
  for (const [part, text] of Object.entries({ description: out.description, requirements: out.requirements, benefits: out.benefits })) {
    const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
    const bad = lines.find((l) => BANNED.test(l));
    if (bad) problems.push(`${part} còn chữ phân biệt: "${bad}"`);
    const noDash = lines.filter((l) => !/^[-–•*]/.test(l));
    if (noDash.length) problems.push(`${part} có ${noDash.length} dòng không có gạch đầu dòng`);
  }
  if (!draft.benefits && out.benefits.trim()) problems.push('bản nháp không có quyền lợi nhưng AI tự viết');
  return problems;
}

async function timed<T>(run: () => Promise<T>) {
  const start = Date.now();
  try {
    return { value: await run(), seconds: (Date.now() - start) / 1000 };
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error), seconds: (Date.now() - start) / 1000 };
  }
}

await openDb('pglite://');
await loadSettings();
const container = createContainer();
await container.seed();
const { models } = container.modules.aie.services;
const jd = container.modules.aie.jdAssist;

await saveSetting('aie.allow_external', true);
for (const [kind, name] of [['LLM', llmName], ['EMBEDDING', embeddingName]] as const) {
  const model = await models.create(SYSTEM, { kind, name, baseUrl: BASE_URL, apiKey });
  const tested = await models.test(model.id);
  if (tested.status !== 'READY') throw new Error(`${kind} ${name}: ${tested.status} ${tested.statusNote ?? ''}`);
  await models.activate(SYSTEM, model.id);
}
console.log(`Mô hình: ${llmName}\n`);

for (const draft of DRAFTS) {
  console.log(`==================== ${draft.name}: ${draft.title} ====================`);
  console.log(`--- Bản nháp ---\nMô tả:\n${draft.description}\nYêu cầu:\n${draft.requirements}\nQuyền lợi:\n${draft.benefits ?? '(trống)'}\n`);
  let clarified = await timed(() => jd.clarify(draft));
  if ('error' in clarified) {
    console.log(`Lỗi (${clarified.seconds}s): ${clarified.error}; thử lại sau ${PAUSE_MS / 1000}s`);
    await sleep(PAUSE_MS);
    clarified = await timed(() => jd.clarify(draft));
  }
  if ('error' in clarified) {
    console.log(`Lỗi lần 2 (${clarified.seconds}s): ${clarified.error}\n`);
    await sleep(PAUSE_MS);
    continue;
  }
  const out = clarified.value;
  console.log(`--- AI làm rõ (${clarified.seconds}s) ---\nMô tả:\n${out.description}\nYêu cầu:\n${out.requirements}\nQuyền lợi:\n${out.benefits || '(trống)'}`);
  console.log(`Câu hỏi cho Trưởng phòng:\n${out.issues.map((i) => `  ? ${i}`).join('\n') || '  (không có)'}`);
  const problems = check(draft, out);
  console.log(`Kiểm tự động: ${problems.length ? problems.map((p) => `\n  ! ${p}`).join('') : 'không thấy vấn đề'}\n`);

  await sleep(PAUSE_MS);
  const criteria = await timed(() => jd.suggestCriteria({ title: draft.title, description: out.description, requirements: out.requirements }));
  if ('error' in criteria) console.log(`Gợi ý tiêu chí lỗi (${criteria.seconds}s): ${criteria.error}\n`);
  else {
    console.log(`--- Tiêu chí gợi ý từ JD đã làm rõ (${criteria.seconds}s) ---`);
    for (const c of criteria.value) console.log(`  [${c.kind === 'REQUIRED' ? 'Bắt buộc' : 'Ưu tiên'} ${c.weight}%] ${c.name} (${c.groupName}): ${c.level}`);
    const bad = criteria.value.filter((c) => BANNED.test(`${c.name} ${c.level}`));
    if (bad.length) console.log(`  ! tiêu chí phân biệt: ${bad.map((c) => c.name).join(', ')}`);
    console.log();
  }
  await sleep(PAUSE_MS);
}

await closeDb();
