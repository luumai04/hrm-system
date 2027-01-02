import { expect, type Page } from '@playwright/test';

// Tài khoản của dữ liệu mẫu (back-end/src/seed-demo.ts), cùng mật khẩu.
export const PASSWORD = 'Demo@123';
export const ACCOUNTS = {
  board: 'tung.phan@future.vn',
  hr: 'ha.le@future.vn',
  manager: 'bao.tran@future.vn',
  employee: 'anh.nguyen@future.vn',
  // Nhân viên thứ hai để các project chạy trên cùng một database mà không giẫm lên lượt chấm của nhau.
  employee2: 'long.pham@future.vn',
} as const;

export async function login(page: Page, email: string) {
  await page.goto('/dang-nhap');
  await page.getByLabel('Email công ty').fill(email);
  await page.getByLabel('Mật khẩu').fill(PASSWORD);
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
  await expect(page).not.toHaveURL(/dang-nhap/);
}

// Ngày lễ trong tuần rơi vào khoảng các spec chọn ngày; nghỉ vào ngày lễ thì đơn không gửi được.
const HOLIDAYS = ['2027-01-01', '2027-02-05', '2027-02-08', '2027-02-09', '2027-04-16', '2027-04-30', '2027-09-02', '2027-09-03'];
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const isOff = (d: Date) => d.getDay() === 0 || d.getDay() === 6 || HOLIDAYS.includes(iso(d));
export const todayIsWorkday = () => !isOff(new Date());

// Ngày làm việc (T2–T6, không phải ngày lễ) cách hôm nay ít nhất `days` ngày, dạng YYYY-MM-DD, để đơn nghỉ không vướng hạn báo trước.
export function workday(days: number) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  while (isOff(d)) d.setDate(d.getDate() + 1);
  return iso(d);
}

// HR thêm loại đơn ở trang Loại đơn: chọn đơn gốc, mã, tên rồi vào thẳng trang chi tiết của loại mới.
export async function addRequestType(page: Page, base: string, code: string, name: string) {
  await page.goto('/cau-hinh/loai-don');
  await page.getByRole('button', { name: 'Thêm loại đơn' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('combobox', { name: /^Đơn gốc/ }).click();
  await page.getByRole('option', { name: base, exact: true }).click();
  await dialog.getByLabel(/^Mã/).fill(code);
  await dialog.getByLabel(/^Tên loại đơn/).fill(name);
  await dialog.getByRole('button', { name: 'Thêm', exact: true }).click();
  await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
}
