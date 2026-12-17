// Văn bản nội quy hư cấu để thử trợ lý AI trả lời theo Tài liệu công ty (AGT-03): node scripts/demo-rules.ts
// HR đăng qua đúng hàm nghiệp vụ, nên văn bản cũng tự lên Bảng tin như khi đăng trên màn hình.
import 'dotenv/config';
import { GlobalFonts, PDFDocument } from '@napi-rs/canvas';
import { createContainer } from '../src/container.ts';
import { openDb } from '../src/shared/db.ts';
import { loadSettings } from '../src/shared/settings.ts';
import { today } from '../src/shared/clock.ts';
import { loadActor } from '../src/modules/core/services/access.ts';
import * as accounts from '../src/modules/core/models/account.repo.ts';
import type { UploadedFile } from '../src/shared/files.ts';

const HR_USER_ID = 6;

GlobalFonts.registerFromPath('C:/Windows/Fonts/arial.ttf', 'Arial');
GlobalFonts.registerFromPath('C:/Windows/Fonts/arialbd.ttf', 'Arial Bold');

// '#' là tiêu đề chương, '##' là tiêu đề điều.
const RULES = [
  '# Chương I. QUY ĐỊNH CHUNG',
  '## Điều 1. Phạm vi áp dụng',
  'Nội quy này áp dụng cho toàn bộ người lao động làm việc theo hợp đồng lao động tại công ty, kể cả người đang thử việc và người làm bán thời gian, trừ khi điều khoản nói rõ khác.',
  '## Điều 2. Trách nhiệm thi hành',
  'Trưởng các phòng ban có trách nhiệm phổ biến nội quy tới nhân viên của mình. Phòng Nhân sự theo dõi việc thực hiện và giải đáp thắc mắc.',
  '# Chương II. THỜI GIỜ LÀM VIỆC VÀ CHẤM CÔNG',
  '## Điều 3. Thời giờ làm việc',
  'Công ty làm việc từ thứ Hai đến thứ Sáu. Giờ làm việc hành chính từ 08:30 đến 17:30, nghỉ trưa từ 12:00 đến 13:00. Thứ Bảy và Chủ nhật là ngày nghỉ hằng tuần.',
  '## Điều 4. Chấm công',
  'Người lao động chấm công vào và ra mỗi ca bằng ứng dụng của công ty, tại địa điểm làm việc được phép. Quên chấm công hoặc chấm sai thì gửi yêu cầu điều chỉnh chấm công chậm nhất 03 ngày làm việc kể từ ngày phát sinh, kèm lý do. Quá thời hạn này, ngày đó được tính theo dữ liệu chấm công thực tế.',
  '## Điều 5. Đi muộn, về sớm',
  'Đi muộn hoặc về sớm quá 05 phút được ghi nhận vào bảng công. Đi muộn quá 04 lần trong một tháng thì bị nhắc nhở bằng văn bản. Trường hợp có lý do chính đáng, người lao động gửi đơn đi muộn, về sớm trên hệ thống trước hoặc trong ngày phát sinh.',
  '# Chương III. NGHỈ PHÉP VÀ NGHỈ VIỆC RIÊNG',
  '## Điều 6. Nghỉ phép năm',
  'Người lao động làm đủ 12 tháng được nghỉ 12 ngày phép năm hưởng nguyên lương; cứ đủ 05 năm làm việc được cộng thêm 01 ngày. Người làm chưa đủ 12 tháng được nghỉ theo tỷ lệ số tháng làm việc. Đơn nghỉ phép năm gửi trước ít nhất 01 ngày làm việc; nghỉ từ 03 ngày trở lên gửi trước ít nhất 05 ngày làm việc.',
  '## Điều 7. Chuyển phép năm',
  'Số ngày phép năm chưa nghỉ hết được chuyển sang năm sau tối đa 05 ngày và phải dùng trước ngày 31/03 của năm sau. Quá thời hạn trên, số ngày chuyển sang không còn giá trị và không được thanh toán bằng tiền.',
  '## Điều 8. Nghỉ việc riêng có hưởng lương',
  'Người lao động được nghỉ việc riêng và hưởng nguyên lương trong các trường hợp: bản thân kết hôn nghỉ 03 ngày; con đẻ, con nuôi kết hôn nghỉ 01 ngày; cha đẻ, mẹ đẻ, cha nuôi, mẹ nuôi, cha mẹ vợ hoặc chồng, vợ hoặc chồng, con chết nghỉ 03 ngày. Người lao động nộp giấy tờ chứng minh cho phòng Nhân sự trong vòng 05 ngày sau khi đi làm lại.',
  '## Điều 9. Nghỉ ốm',
  'Nghỉ ốm phải báo cho quản lý trực tiếp trước giờ làm việc của ngày nghỉ và gửi đơn trên hệ thống. Nghỉ ốm từ 02 ngày liên tục trở lên phải có giấy xác nhận của cơ sở y tế.',
  '# Chương IV. LÀM THÊM GIỜ VÀ CÔNG TÁC',
  '## Điều 10. Làm thêm giờ',
  'Làm thêm giờ chỉ được tính khi có yêu cầu OT được quản lý duyệt. Số giờ làm thêm không quá 40 giờ trong một tháng và không quá 200 giờ trong một năm. Làm thêm vào ngày thường được trả 150%, ngày nghỉ hằng tuần 200%, ngày lễ 300% tiền lương giờ.',
  '## Điều 11. Đi công tác, làm việc tại khách hàng',
  'Người lao động đi công tác hoặc làm việc tại khách hàng (Onsite) phải đăng ký trên hệ thống trước khi đi. Công ty thanh toán chi phí đi lại, lưu trú theo quy chế tài chính; phụ cấp công tác 150.000 đồng mỗi ngày.',
  '# Chương V. TÀI SẢN VÀ BẢO MẬT',
  '## Điều 12. Bảo vệ tài sản và thông tin',
  'Người lao động có trách nhiệm giữ gìn máy tính, thiết bị được giao. Không mang tài liệu nội bộ, dữ liệu khách hàng ra ngoài công ty hoặc gửi lên dịch vụ bên ngoài khi chưa được trưởng phòng đồng ý.',
  '## Điều 13. Trang phục',
  'Từ thứ Hai đến thứ Năm mặc trang phục công sở lịch sự. Thứ Sáu được mặc trang phục tự do nhưng phải gọn gàng. Khi gặp khách hàng luôn mặc trang phục công sở.',
  '# Chương VI. KHEN THƯỞNG VÀ KỶ LUẬT',
  '## Điều 14. Khen thưởng',
  'Cuối năm công ty xét thưởng theo kết quả công việc. Nhân viên không đi muộn lần nào trong năm được thưởng chuyên cần 1.000.000 đồng.',
  '## Điều 15. Hình thức kỷ luật',
  'Các hình thức kỷ luật gồm khiển trách, kéo dài thời hạn nâng lương không quá 06 tháng, cách chức và sa thải. Tự ý bỏ việc 05 ngày cộng dồn trong 30 ngày mà không có lý do chính đáng có thể bị sa thải.',
];

function rulesPdf(title: string) {
  const doc = new PDFDocument({ title });
  const width = 595;
  const height = 842;
  let ctx = doc.beginPage(width, height);
  let y = 60;
  const write = (text: string, size: number, bold: boolean, gapAfter: number) => {
    ctx.font = `${size}px "${bold ? 'Arial Bold' : 'Arial'}"`;
    const words = text.split(' ');
    let line = '';
    const lines: string[] = [];
    for (const word of words) {
      const next = line ? `${line} ${word}` : word;
      if (ctx.measureText(next).width > width - 120 && line) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    if (line) lines.push(line);
    for (const l of lines) {
      if (y > height - 60) {
        doc.endPage();
        ctx = doc.beginPage(width, height);
        ctx.font = `${size}px "${bold ? 'Arial Bold' : 'Arial'}"`;
        y = 60;
      }
      ctx.fillStyle = '#111';
      ctx.fillText(l, 60, y);
      y += size + 6;
    }
    y += gapAfter;
  };
  write(title.toUpperCase(), 18, true, 14);
  for (const item of RULES) {
    if (item.startsWith('## ')) write(item.slice(3), 12, true, 2);
    else if (item.startsWith('# ')) write(item.slice(2), 14, true, 6);
    else write(item, 11, false, 8);
  }
  doc.endPage();
  return Buffer.from(doc.close());
}

await openDb(process.env.DATABASE_URL!);
await loadSettings();
const container = createContainer();
const hr = await loadActor((await accounts.findUser(HR_USER_ID))!);
const title = 'Nội quy lao động';
const buffer = rulesPdf(title);
const file = { originalname: 'noi-quy-lao-dong.pdf', mimetype: 'application/pdf', size: buffer.length, buffer } as UploadedFile;
const doc = await container.modules.core.services.documents.create(
  hr,
  { title, category: 'Nội quy lao động', number: '01/2026/NQ-SM', description: 'Văn bản hư cấu để thử Trợ lý AI.', effectiveDate: today(), note: null },
  file,
);
console.log(`Đã đăng văn bản #${doc.id}: ${doc.title}`);
process.exit(0);
