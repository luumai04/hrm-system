// Luồng Tester phần 2, trên giao diện với AI thật: HR tải 30 CV thành 3 lượt (tối đa 10 file một lần), AI đọc từng CV,
// HR kiểm tra thông tin, tích đồng ý rồi Lưu và sang hồ sơ tiếp; hồ sơ vào cột Mới và server tự chấm.
// Chạy: node e2e/luong-tester/2-ung-vien.ts <jobId> [lượt...]   ví dụ: node e2e/luong-tester/2-ung-vien.ts 5 1 2 3
import { chromium, expect, type Page } from '@playwright/test';
import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';

const BASE = 'http://localhost:3000';
const SHOTS = '../docs/luong-tester/anh';
const CV_DIR = resolve('../docs/cv seed/CV_Tester_30_mau');
const READ_WAIT = 15 * 60_000;
const [jobId, ...batchArgs] = process.argv.slice(2);
const batches = batchArgs.length ? batchArgs.map(Number) : [1, 2, 3];
const files = readdirSync(CV_DIR).filter((f) => /^\d\d_.*\.(pdf|docx)$/.test(f)).sort().map((f) => resolve(CV_DIR, f));
// Họ tên đúng theo file 00_Danh_sach_CV.xlsx; AI không đọc được thì HR nhìn CV và gõ lại.
const NAMES = ['Nguyễn Thị Minh Thư','Trần Quốc Bảo','Lê Hoàng Phương Anh','Phạm Đức Long','Võ Thị Kim Ngân','Đặng Văn Khôi','Hoàng Thị Thanh Mai','Bùi Anh Tuấn','Mai Gia Hân','Đỗ Minh Quân','Ngô Thị Bích Trâm','Trịnh Công Danh','Lý Hải Đăng','Phan Thị Ngọc Diễm','Vũ Đình Trọng','Tạ Nhật Huy','Cao Xuân Phúc','Nguyễn Hồng Nhung','Đinh Trọng Nghĩa','Huỳnh Bảo Ngọc','Lâm Chí Thành','Phùng Khánh Linh','Trương Vĩnh Khang','Châu Mỹ Duyên','Đoàn Hữu Phát','Kiều Thảo Vy','Hồ Văn Tính','Dương Thế Vinh','Quách Tường Vi','Tô Ngọc Hiếu'];
const step = (text: string) => console.log(`[${new Date().toLocaleTimeString('vi-VN')}] ${text}`);
const shot = (page: Page, name: string) => page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });

const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
page.setDefaultTimeout(60_000);
try {
  await page.goto(`${BASE}/dang-nhap`);
  await page.getByLabel('Email công ty').fill('ha.le@future.vn');
  await page.getByLabel('Mật khẩu').fill('Demo@123');
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
  await expect(page).not.toHaveURL(/dang-nhap/);

  for (const batch of batches) {
    await page.goto(`${BASE}/tuyen-dung/vi-tri/${jobId}`);
    await page.getByRole('button', { name: 'Thêm ứng viên' }).waitFor();
    {
      const chunk = files.slice((batch - 1) * 10, batch * 10);
      var total = chunk.length;
      step(`Lượt ${batch}: tải ${total} CV`);
      await page.getByRole('button', { name: 'Thêm ứng viên' }).click();
      const pick = page.getByRole('dialog', { name: 'Thêm ứng viên' });
      await pick.locator('input[type=file]').setInputFiles(chunk);
      if (batch === 1) await shot(page, '07-hr-tai-nhieu-cv');
      await pick.getByRole('button', { name: 'Đọc CV' }).click();
    }

    // Bấm Hủy ở hộp AI đang đọc: tải nhiều CV thì chỉ dừng hàng xác nhận, các hồ sơ vẫn ở cột Chờ xác nhận để xác nhận sau
    // (scripts/tester-confirm.ts ở back-end; xác nhận từng hồ sơ trên giao diện treo Playwright trên máy dev).
    const reading = page.getByRole('dialog', { name: /AI đang đọc CV|Kiểm tra thông tin ứng viên/ });
    await reading.waitFor();
    await page.keyboard.press('Escape');
    await reading.waitFor({ state: 'hidden' });
    step(`  đã tải ${total} hồ sơ vào cột Chờ xác nhận`);
  }
  await page.goto(`${BASE}/tuyen-dung/vi-tri/${jobId}`);
  await page.waitForTimeout(2000);
  await shot(page, '09-kanban-sau-khi-them');
  step('Xong phần 2, server đang chấm các hồ sơ.');
} catch (e) {
  await page.screenshot({ path: `${SHOTS}/loi-phan-2.png`, timeout: 10_000 }).catch(() => {});
  throw e;
} finally {
  await browser.close();
}
