// Luồng Tester phần 4b, trên giao diện: ứng viên mở link trong thư mời nhận việc (không đăng nhập) và bấm Nhận việc.
// Link lấy từ docs/luong-tester/offer-links.json do back-end/scripts/tester-offer.ts ghi. Chạy: node e2e/luong-tester/3-nhan-viec.ts
import { chromium, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const BASE = 'http://localhost:3000';
const SHOTS = '../docs/luong-tester/anh';
const links: { fullName: string; link: string }[] = JSON.parse(readFileSync('../docs/luong-tester/offer-links.json', 'utf8'));

const browser = await chromium.launch();
try {
  for (const [i, { fullName, link }] of links.entries()) {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
    page.setDefaultTimeout(30_000);
    await page.goto(new URL(new URL(link, BASE).pathname, BASE).href);
    await expect(page.getByRole('button', { name: 'Nhận việc' })).toBeVisible();
    if (i === 0) await page.screenshot({ path: `${SHOTS}/20-ung-vien-xem-offer.png`, fullPage: true });
    await page.getByRole('button', { name: 'Nhận việc' }).click();
    await expect(page.getByRole('button', { name: 'Nhận việc' })).toBeHidden();
    if (i === 0) await page.screenshot({ path: `${SHOTS}/21-ung-vien-da-nhan-viec.png`, fullPage: true });
    console.log(`${fullName} đã nhận việc`);
    await page.context().close();
  }
} finally {
  await browser.close();
}
