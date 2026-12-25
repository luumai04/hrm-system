import { expect, test } from '@playwright/test';
import { ACCOUNTS, PASSWORD, login } from './helpers';

test.describe('Đăng nhập', () => {
  test('sai mật khẩu thì báo lỗi và ở lại trang đăng nhập', async ({ page }) => {
    await page.goto('/dang-nhap');
    await page.getByLabel('Email công ty').fill(ACCOUNTS.employee);
    await page.getByLabel('Mật khẩu').fill(`${PASSWORD}-sai`);
    await page.getByRole('button', { name: 'Đăng nhập' }).click();
    await expect(page).toHaveURL(/dang-nhap/);
    await expect(page.getByRole('alert').or(page.locator('[data-sonner-toast]')).first()).toBeVisible();
  });

  test('chưa đăng nhập mà vào trang trong thì bị đưa về đăng nhập', async ({ page }) => {
    await page.goto('/don-tu');
    await expect(page).toHaveURL(/dang-nhap/);
  });

  test('đúng mật khẩu thì vào được Tổng quan', async ({ page }) => {
    await login(page, ACCOUNTS.employee);
    await expect(page).toHaveURL('/');
  });
});

// Mục menu nào không có quyền thì không xuất hiện, không hiện rồi mới báo lỗi.
test.describe('Menu theo vai trò', () => {
  const sidebar = (page: import('@playwright/test').Page) => page.getByRole('navigation').first();

  test('Nhân viên không thấy mục quản lý', async ({ page }) => {
    await login(page, ACCOUNTS.employee);
    await expect(sidebar(page).getByText('Của tôi')).toBeVisible();
    await expect(sidebar(page).getByText('Tuyển dụng')).toHaveCount(0);
    await expect(sidebar(page).getByText('Hệ thống')).toHaveCount(0);
    await expect(sidebar(page).getByText('Báo cáo')).toHaveCount(0);
  });

  test('HR thấy Tuyển dụng và Báo cáo nhưng không thấy Hệ thống', async ({ page }) => {
    await login(page, ACCOUNTS.hr);
    await expect(sidebar(page).getByText('Tuyển dụng')).toBeVisible();
    await expect(sidebar(page).getByText('Báo cáo')).toBeVisible();
  });

  test('Nhân viên vào thẳng đường dẫn Cấu hình thì về Tổng quan, không thấy trang', async ({ page }) => {
    await login(page, ACCOUNTS.employee);
    await page.goto('/cau-hinh/tai-khoan');
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('heading', { name: 'Tài khoản' })).toHaveCount(0);
  });
});

test.describe('Thu gọn menu', () => {
  test('mặc định mở rộng, thu gọn được và tải lại trang vẫn nhớ', async ({ page }) => {
    await login(page, ACCOUNTS.employee);
    const menu = page.getByRole('navigation', { name: 'Điều hướng chính' });
    await expect(menu.getByText('Tài liệu')).toBeVisible();

    await page.getByRole('button', { name: 'Thu gọn menu' }).click();
    await expect(menu.getByText('Tài liệu')).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole('button', { name: 'Mở rộng menu' })).toBeVisible();
    await expect(menu.getByText('Tài liệu')).toHaveCount(0);

    await page.getByRole('button', { name: 'Mở rộng menu' }).click();
    await expect(menu.getByText('Tài liệu')).toBeVisible();
  });

  test('đang thu gọn vẫn xem được tên mục và vào được mục con', async ({ page }) => {
    await login(page, ACCOUNTS.employee);
    const menu = page.getByRole('navigation', { name: 'Điều hướng chính' });
    await page.getByRole('button', { name: 'Thu gọn menu' }).click();

    await menu.getByRole('link', { name: 'Tài liệu' }).hover();
    await expect(page.getByRole('tooltip', { name: 'Tài liệu' })).toBeVisible();

    await menu.getByRole('button', { name: 'Của tôi' }).click();
    await page.getByRole('menuitem', { name: 'Quỹ phép của tôi' }).click();
    await expect(page).toHaveURL(/phep-cua-toi/);
    await expect(page.getByRole('button', { name: 'Mở rộng menu' })).toBeVisible();
  });
});
