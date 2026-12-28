// Luồng Tester (28/12/2026): lưu bộ tiêu chí do AI tách từ JD (aie-9) vào vị trí và chỉ để lại lượt chấm của các hồ sơ được chọn;
// các hồ sơ khác về "chưa phân tích" để không tốn lượt gọi AI. Chạy khi server đang TẮT:
// node scripts/tester-tieu-chi-ai.ts <jobId> <tiêu chí .json> <applicationId,applicationId,...>
import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import pg from 'pg';

process.env.BASE_URL = 'http://localhost:3100';
const { createApp } = await import('../src/app.ts');
const { createContainer } = await import('../src/container.ts');
const { openDb } = await import('../src/shared/db.ts');
const { loadSettings } = await import('../src/shared/settings.ts');
const { signIn, log } = await import('./tester-api.ts');

const jobId = Number(process.argv[2]);
const keep = process.argv[4].split(',').map(Number);
const criteria = JSON.parse(readFileSync(process.argv[3], 'utf8')).map(({ proposed: _, ...c }: any) => c);

await openDb(process.env.DATABASE_URL!);
await loadSettings();
// Không bật bộ hẹn giờ và worker AI, nên lượt vừa xếp chưa bị chấm.
const http = createServer(createApp(createContainer()));
await new Promise<void>((done) => http.listen(3100, done));
const hr = await signIn('ha.le@future.vn');
await hr.put(`/rec/jobs/${jobId}/criteria`, criteria);
log(`HR đã lưu ${criteria.length} tiêu chí`);

const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
const dropped = await db.query(`update aie_evaluations set status='SUPERSEDED' where job_id=$1 and status='QUEUED' and not (application_id = any($2))`, [jobId, keep]);
const left = await db.query(`select c.full_name, e.status from aie_evaluations e join rec_applications a on a.id=e.application_id join rec_candidates c on c.id=a.candidate_id where e.job_id=$1 and e.status<>'SUPERSEDED' order by e.id`, [jobId]);
log(`Bỏ ${dropped.rowCount} lượt chấm thừa, còn lại:`);
console.table(left.rows);
await db.end();
process.exit(0);
