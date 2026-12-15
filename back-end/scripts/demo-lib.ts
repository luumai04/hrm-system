// Phần chung của các bộ dữ liệu thử AIE: vẽ CV hư cấu ra PDF, tạo vị trí từ JD, để AI gợi ý tiêu chí, thêm hồ sơ.
// Chạy khi server đang bật để worker chấm.
import 'dotenv/config';
import { GlobalFonts, PDFDocument } from '@napi-rs/canvas';
import { sql } from 'drizzle-orm';
import { createContainer } from '../src/container.ts';
import { db, openDb } from '../src/shared/db.ts';
import { loadSettings } from '../src/shared/settings.ts';
import { loadActor } from '../src/modules/core/services/access.ts';
import * as accounts from '../src/modules/core/models/account.repo.ts';
import * as org from '../src/modules/core/models/org.repo.ts';
import type { UploadedFile } from '../src/shared/files.ts';
import type { JobInput } from '../src/modules/rec/models/rec.repo.ts';

const HR_USER_ID = 6;

// '#' dòng dưới tên (vị trí, liên hệ), '##' tiêu đề mục, '*' dòng đậm.
export type DemoCv = { name: string; email: string; lines: string[] };

export interface DemoJob {
  position: string;
  job: Pick<JobInput, 'title' | 'description' | 'requirements' | 'benefits' | 'departmentId' | 'quantity' | 'workplace' | 'salaryMin' | 'salaryMax' | 'experience' | 'educationLevel'>;
  cvs: DemoCv[];
}

GlobalFonts.registerFromPath('C:/Windows/Fonts/arial.ttf', 'Arial');
GlobalFonts.registerFromPath('C:/Windows/Fonts/arialbd.ttf', 'Arial Bold');

function cvPdf(cv: DemoCv) {
  const doc = new PDFDocument({ title: `CV ${cv.name}` });
  const ctx = doc.beginPage(595, 842);
  ctx.fillStyle = '#111';
  let y = 60;
  const draw = (text: string, size: number, bold: boolean) => {
    ctx.font = `${size}px "${bold ? 'Arial Bold' : 'Arial'}"`;
    ctx.fillText(text, 50, y);
    y += size + 8;
  };
  draw(cv.name.toUpperCase(), 22, true);
  for (const line of cv.lines) {
    if (line.startsWith('##')) {
      y += 8;
      draw(line.slice(2), 14, true);
    } else if (line.startsWith('#')) draw(line.slice(1), 13, false);
    else if (line.startsWith('*')) draw(line.slice(1), 11, true);
    else draw(line, 11, false);
  }
  doc.endPage();
  return doc.close();
}

const asUpload = (name: string, buffer: Buffer) => ({ originalname: name, mimetype: 'application/pdf', size: buffer.length, buffer }) as UploadedFile;

export async function runDemo({ position, job: jd, cvs }: DemoJob) {
  await openDb(process.env.DATABASE_URL!);
  await loadSettings();
  const container = createContainer();
  const { hiring, candidates } = container.modules.rec.services;
  const { pipeline, models } = container.modules.aie.services;
  await models.checkVector();
  const hr = await loadActor((await accounts.findUser(HR_USER_ID))!);

  const positionId = (await org.listPositions()).find((p) => p.name === position)?.id ?? (await org.insertPosition({ name: position, description: null }));
  // Chạy lại thì dùng lại vị trí nháp đã tạo ở lần trước.
  const [draft] = (await db().execute(sql`SELECT id, title FROM rec_jobs WHERE title = ${jd.title} AND status = 'DRAFT' ORDER BY id DESC LIMIT 1`)).rows as { id: number; title: string }[];
  const job = draft ?? (await hiring.createJob(hr, { ...jd, positionId, deadline: null, ownerId: hr.employeeId, requestId: null, workType: 'FULL_TIME' }));
  console.log(`Vị trí #${job.id} ${job.title}`);

  // AIE F02.1: mô hình gợi ý tiêu chí từ JD, giữ nguyên gợi ý để thấy AI hiểu JD thế nào.
  const suggested = await pipeline.suggestCriteria(job.id);
  console.log('Tiêu chí AI gợi ý:');
  for (const c of suggested) console.log(`  - [${c.kind}] ${c.name} (${c.groupName}) ${c.weight}%: ${c.level}`);
  await hiring.saveCriteria(hr, job.id, suggested);
  await hiring.changeJobStatus(hr, job.id, 'OPEN');

  for (const cv of cvs) {
    const application = await candidates.create(hr, job.id, { fullName: cv.name, email: cv.email, phone: null, source: 'Trang tuyển dụng', referrerId: null, consent: true, note: 'Dữ liệu thử AIE (CV hư cấu)' }, asUpload(`${cv.email.split('@')[0]}.pdf`, cvPdf(cv)), true);
    console.log(`Thêm hồ sơ #${application.id} ${cv.name}`);
  }
  console.log('Xong. Server đang chạy sẽ chấm lần lượt các hồ sơ.');
  process.exit(0);
}
