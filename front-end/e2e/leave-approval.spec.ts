import { expect, test } from '@playwright/test';
import { ACCOUNTS, login, workday } from './helpers';

const vnDate = (iso: string) => iso.split('-').reverse().join('/');

// Hai phiên đăng nhập trên server test một kết nối (PGlite) nên cần hạn dài hơn mặc định.
test('nhân viên gửi đơn nghỉ phép, quản lý duyệt, nhân viên thấy đơn đã duyệt', async ({ browser }) => {
  test.setTimeout(60_000);
  // Ngày nghỉ riêng của test này để tìm đúng đơn giữa các đơn có sẵn trong dữ liệu mẫu.
  // 30 ngày sau có thể sang năm mới: danh sách Đơn từ vẫn phải hiện đơn nghỉ xin trước.
  const day = workday(30);

  const employee = await (await browser.newContext()).newPage();
  await login(employee, ACCOUNTS.employee);
  await employee.goto('/don-tu');
  await employee.getByRole('button', { name: /Tạo đơn từ/ }).click();

  const dialog = employee.getByRole('dialog');
  await dialog.getByLabel('Loại đơn').click();
  await employee.getByRole('option', { name: 'Nghỉ phép năm' }).click();
  await dialog.getByLabel('Từ ngày').fill(day);
  await dialog.getByLabel('Đến ngày').fill(day);
  await dialog.getByLabel('Lý do').fill('Việc gia đình, kiểm thử E2E');
  await expect(dialog.getByText(/Số ngày nghỉ:/)).toBeVisible();
  await dialog.getByRole('button', { name: 'Gửi đơn' }).click();
  await expect(employee.locator('[data-sonner-toast]').getByText('Đã gửi đơn')).toBeVisible();

  const manager = await (await browser.newContext()).newPage();
  await login(manager, ACCOUNTS.manager);
  await manager.goto('/don-tu?xem=can-duyet');
  await manager.getByText(new RegExp(`Nguyễn Minh Anh, ${vnDate(day)}`)).click();
  await manager.getByRole('button', { name: 'Duyệt', exact: true }).click();
  await expect(manager.locator('[data-sonner-toast]').first()).toBeVisible();

  await employee.goto('/don-tu?xem=cua-toi');
  await employee.getByText(new RegExp(`Nguyễn Minh Anh, ${vnDate(day)}`)).click();
  await expect(employee.getByText("Đã duyệt").first()).toBeVisible();
});

test('quản lý từ chối đơn thì phải nhập lý do', async ({ page }) => {
  await login(page, ACCOUNTS.manager);
  await page.goto('/don-tu?xem=can-duyet');
  await page.getByText(/Cao Nhật Minh, \d{2}\/\d{2}\/\d{4}/).click();
  await page.getByRole('button', { name: 'Từ chối', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Từ chối đơn' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Từ chối', exact: true }).click();
  // Chưa nhập lý do thì hộp thoại vẫn mở.
  await expect(dialog).toBeVisible();
});
