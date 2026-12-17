import { expect, test } from '@playwright/test';
import { ACCOUNTS, login } from './helpers';

test.describe('Kanban ứng viên', () => {
  test('HR chuyển ứng viên từ Mới sang Sàng lọc bằng menu thẻ', async ({ page }) => {
    await login(page, ACCOUNTS.hr);
    await page.goto('/tuyen-dung/ung-vien');

    const fresh = page.getByLabel('Mới', { exact: true });
    const screening = page.getByLabel('Sàng lọc', { exact: true });
    await expect(fresh.getByText('Ngô Bảo Châu Anh')).toBeVisible();

    await page.getByRole('button', { name: 'Thao tác với Ngô Bảo Châu Anh' }).click();
    await page.getByRole('menuitem', { name: 'Chuyển sang Sàng lọc' }).click();

    await expect(screening.getByText('Ngô Bảo Châu Anh')).toBeVisible();
    await expect(fresh.getByText('Ngô Bảo Châu Anh')).toHaveCount(0);
  });

  test('HR kéo thẻ Đặng Hoàng Nam từ Mới sang Sàng lọc', async ({ page }) => {
    await login(page, ACCOUNTS.hr);
    await page.goto('/tuyen-dung/ung-vien');
    const card = page.getByLabel('Mới', { exact: true }).getByText('Đặng Hoàng Nam');
    await card.dragTo(page.getByLabel('Sàng lọc', { exact: true }));
    await expect(page.getByLabel('Sàng lọc', { exact: true }).getByText('Đặng Hoàng Nam')).toBeVisible();
  });

  test('Nhân viên thường không vào được màn Tuyển dụng', async ({ page }) => {
    await login(page, ACCOUNTS.employee);
    await page.goto('/tuyen-dung/ung-vien');
    await expect(page.getByText('Bạn không có quyền thực hiện thao tác này.')).toBeVisible();
  });
});
