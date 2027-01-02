// Đăng các file PDF/Word trong một thư mục lên Tài liệu công ty bằng tài khoản HR: node scripts/upload-docs.ts <thư mục> [--version]
// Tên file (bỏ đuôi) là tên văn bản; văn bản trùng tên đã có thì bỏ qua. Đi qua đúng hàm nghiệp vụ nên cũng tự lên Bảng tin.
import 'dotenv/config';
import { readdirSync, readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { createContainer } from '../src/container.ts';
import { openDb } from '../src/shared/db.ts';
import { loadSettings } from '../src/shared/settings.ts';
import { today } from '../src/shared/clock.ts';
import { loadActor } from '../src/modules/core/services/access.ts';
import * as accounts from '../src/modules/core/models/account.repo.ts';
import type { UploadedFile } from '../src/shared/files.ts';

const HR_USER_ID = 6;
const MIME: Record<string, string> = { '.pdf': 'application/pdf', '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' };
// Văn bản hư cấu của scripts/demo-rules.ts: ngừng áp dụng để trợ lý không lẫn với văn bản thật.
const DEMO_TITLE = 'Nội quy lao động';
// --version: văn bản trùng tên thì thêm phiên bản mới, hiệu lực hôm nay.
const NEW_VERSION = process.argv.includes('--version');
const VERSION_NOTE = 'Cập nhật cho khớp cách hệ thống tính công, phép, làm thêm giờ và lưu dữ liệu chấm công.';

const dir = process.argv[2];
if (!dir) throw new Error('Thiếu thư mục chứa tài liệu.');

await openDb(process.env.DATABASE_URL!);
await loadSettings();
const { documents } = createContainer().modules.core.services;
const hr = await loadActor((await accounts.findUser(HR_USER_ID))!);
const existing = await documents.list(hr, { category: null, q: null });

for (const name of readdirSync(dir).filter((n) => MIME[extname(n).toLowerCase()])) {
  const title = name.slice(0, -extname(name).length).normalize('NFC');
  const buffer = readFileSync(join(dir, name));
  const file = { originalname: name, mimetype: MIME[extname(name).toLowerCase()], size: buffer.length, buffer } as UploadedFile;
  const same = existing.find((d) => d.title === title && d.status === 'ACTIVE');
  if (same && NEW_VERSION) {
    const updated = await documents.addVersion(hr, same.id, { effectiveDate: today(), note: VERSION_NOTE }, file);
    console.log(`Thêm phiên bản ${updated.versionCount} cho #${same.id}: ${title}`);
    continue;
  }
  if (same) {
    console.log(`Bỏ qua (đã có): ${title}`);
    continue;
  }
  const category = title.startsWith('Nội quy') ? 'Nội quy lao động' : 'Quy định';
  const doc = await documents.create(hr, { title, category, number: null, description: null, effectiveDate: today(), note: null }, file);
  console.log(`Đã đăng #${doc.id}: ${title} (${category})`);
}

const demo = existing.find((d) => d.title === DEMO_TITLE && d.status === 'ACTIVE');
if (demo) {
  await documents.setStatus(hr, demo.id, 'INACTIVE');
  console.log(`Ngừng áp dụng văn bản thử: ${DEMO_TITLE}`);
}
process.exit(0);
