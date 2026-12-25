import { expect, test } from '@playwright/test';
import { ACCOUNTS, login } from './helpers';

// Trang chi tiết có mũi tên quay lại: về trang trước, mở thẳng bằng đường link thì về danh sách gốc.
test.describe('Nút quay lại', () => {
  test('mở hồ sơ ứng viên từ danh sách, bấm quay lại thì về danh sách', async ({ page }) => {
    await login(page, ACCOUNTS.hr);
    await page.goto('/tuyen-dung/ung-vien');
    await page.getByText('Tạ Minh Khôi', { exact: true }).first().click();
    await expect(page.getByRole('heading', { name: 'Tạ Minh Khôi', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Quay lại', exact: true }).click();
    await expect(page).toHaveURL(/\/tuyen-dung\/ung-vien$/);
  });

  test('mở thẳng hồ sơ nhân viên bằng đường link, bấm quay lại thì về danh sách nhân viên', async ({ page }) => {
    await login(page, ACCOUNTS.hr);
    await page.goto('/nhan-vien/1');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.getByRole('button', { name: 'Quay lại', exact: true }).click();
    await expect(page).toHaveURL(/\/nhan-vien$/);
  });
});
