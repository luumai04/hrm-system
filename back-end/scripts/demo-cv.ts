// Thử AIE với mô hình thật: tạo CV mẫu (PDF tiếng Việt) cho hồ sơ demo, thay file CV giả rồi xếp lượt chấm lại.
// Chạy khi server đang bật để worker xử lý: node scripts/demo-cv.ts [applicationId]
import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { GlobalFonts, PDFDocument } from '@napi-rs/canvas';
import { sql } from 'drizzle-orm';
import { createContainer } from '../src/container.ts';
import { SYSTEM } from '../src/shared/actor.ts';
import { db, openDb } from '../src/shared/db.ts';
import { loadSettings } from '../src/shared/settings.ts';

const applicationId = Number(process.argv[2] ?? 1);

const LINES: [string, number, boolean?][] = [
  ['ĐẶNG HOÀNG NAM', 22, true],
  ['Lập trình viên Backend · Hà Nội', 13],
  ['', 8],
  ['TÓM TẮT', 14, true],
  ['Hơn 3 năm phát triển hệ thống backend bằng Node.js và TypeScript, thiết kế REST API', 11],
  ['và tối ưu truy vấn PostgreSQL cho ứng dụng thương mại điện tử và quản lý kho.', 11],
  ['', 8],
  ['KINH NGHIỆM LÀM VIỆC', 14, true],
  ['07/2023 – nay: Lập trình viên Backend, công ty phần mềm bán lẻ (60 nhân viên)', 11, true],
  ['• Thiết kế và xây dựng 40+ REST API cho hệ thống đặt hàng bằng Express và TypeScript.', 11],
  ['• Tối ưu truy vấn PostgreSQL (index, EXPLAIN ANALYZE), giảm thời gian báo cáo từ 12 giây xuống 1,5 giây.', 11],
  ['• Viết migration, stored procedure; quản lý cơ sở dữ liệu khoảng 50 GB.', 11],
  ['• Viết tài liệu API bằng OpenAPI, review code cho 2 bạn mới vào.', 11],
  ['09/2022 – 06/2023: Thực tập sinh rồi Lập trình viên Junior, công ty outsourcing', 11, true],
  ['• Làm API quản lý kho bằng Node.js và MySQL; viết unit test với Jest.', 11],
  ['', 8],
  ['KỸ NĂNG', 14, true],
  ['Ngôn ngữ: TypeScript, JavaScript, SQL. Framework: Express, NestJS.', 11],
  ['Cơ sở dữ liệu: PostgreSQL (thành thạo), MySQL, Redis.', 11],
  ['Công cụ: Docker, Git, GitHub Actions, Postman.', 11],
  ['', 8],
  ['HỌC VẤN VÀ NGOẠI NGỮ', 14, true],
  ['Kỹ sư Công nghệ thông tin, Đại học Bách khoa Hà Nội, tốt nghiệp 2022, GPA 3.2/4.', 11],
  ['Tiếng Anh: TOEIC 750, đọc tài liệu kỹ thuật thường xuyên.', 11],
];

function buildPdf() {
  GlobalFonts.registerFromPath('C:/Windows/Fonts/arial.ttf', 'Arial');
  GlobalFonts.registerFromPath('C:/Windows/Fonts/arialbd.ttf', 'Arial Bold');
  const doc = new PDFDocument({ title: 'CV Đặng Hoàng Nam' });
  const ctx = doc.beginPage(595, 842);
  ctx.fillStyle = '#111';
  let y = 60;
  for (const [text, size, bold] of LINES) {
    ctx.font = `${size}px "${bold ? 'Arial Bold' : 'Arial'}"`;
    if (text) ctx.fillText(text, 50, y);
    y += size + 8;
  }
  doc.endPage();
  return doc.close();
}

await openDb(process.env.DATABASE_URL!);
await loadSettings();
const container = createContainer();

const pdf = buildPdf();
const path = `${randomUUID()}.pdf`;
writeFileSync(new URL(`../storage/${path}`, import.meta.url), pdf);
const updated = await db().execute(sql`
  UPDATE files SET path = ${path}, size = ${pdf.length}, storage = 'LOCAL'
  WHERE id = (SELECT file_id FROM rec_cvs WHERE application_id = ${applicationId} ORDER BY version DESC LIMIT 1)
  RETURNING id`);
console.log(`Đã ghi CV mẫu ${path} (${pdf.length} byte), cập nhật ${updated.rows?.length ?? updated.length} file.`);

const row = await container.modules.aie.services.pipeline.rerun(SYSTEM, applicationId);
console.log(`Đã xếp lượt đánh giá #${row.id} cho hồ sơ ${applicationId}; server đang chạy sẽ chấm trong vài giây.`);
process.exit(0);
