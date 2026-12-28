// Luồng Tester, bước cuối: HR mở các màn kết quả để kiểm tra bằng mắt. Chạy: node e2e/luong-tester/4-xem-ket-qua.ts
import { chromium } from '@playwright/test';

const BASE = 'http://localhost:3000';
const SHOTS = '../docs/luong-tester/anh';
const pages = [['30-vi-tri', '/tuyen-dung/vi-tri/5'], ['31-xep-hang-ai', '/tuyen-dung/vi-tri/5?view=table'], ['32-nhan-vien-moi', '/nhan-vien/134']];

const browser = await chromium.launch();
for (const width of [1440, 390]) {
  const page = await (await browser.newContext({ viewport: { width, height: 900 } })).newPage();
  page.on('pageerror', (e) => console.log('Lỗi trang:', e.message));
  await page.goto(`${BASE}/dang-nhap`);
  await page.getByLabel('Email công ty').fill('ha.le@future.vn');
  await page.getByLabel('Mật khẩu').fill('Demo@123');
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
  await page.waitForURL((u) => !u.pathname.includes('dang-nhap'));
  for (const [name, path] of pages) {
    await page.goto(`${BASE}${path}`);
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${SHOTS}/${name}-${width}.png` });
  }
}
await browser.close();
