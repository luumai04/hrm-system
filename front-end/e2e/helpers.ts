import { expect, type Page } from '@playwright/test';

// Tài khoản của dữ liệu mẫu (back-end/src/seed-demo.ts), cùng mật khẩu.
export const PASSWORD = 'Demo@123';
export const ACCOUNTS = {
  board: 'tung.phan@saomai.vn',
  hr: 'ha.le@saomai.vn',
  manager: 'bao.tran@saomai.vn',
  employee: 'anh.nguyen@saomai.vn',
  // Nhân viên thứ hai để các project chạy trên cùng một database mà không giẫm lên lượt chấm của nhau.
  employee2: 'long.pham@saomai.vn',
} as const;

export async function login(page: Page, email: string) {
  await page.goto('/dang-nhap');
  await page.getByLabel('Email công ty').fill(email);
  await page.getByLabel('Mật khẩu').fill(PASSWORD);
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
  await expect(page).not.toHaveURL(/dang-nhap/);
}

// Ngày làm việc (T2–T6) cách hôm nay ít nhất `days` ngày, dạng YYYY-MM-DD, để đơn nghỉ không vướng hạn báo trước.
export function workday(days: number) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
