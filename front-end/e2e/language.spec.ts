import { expect, test } from '@playwright/test';
import { ACCOUNTS, PASSWORD, login } from './helpers';

// Tài khoản mặc định tiếng Việt; đổi ở menu người dùng thì được nhớ theo tài khoản, không theo trình duyệt.
test('đổi sang tiếng Anh ở menu người dùng rồi đổi lại', async ({ page }) => {
  await login(page, ACCOUNTS.employee2);
  const menu = page.getByRole('navigation').first();
  await expect(menu.getByText('Đơn từ')).toBeVisible();
  await page.getByRole('button', { name: /^Tài khoản/ }).click();
  await page.getByRole('menuitem', { name: 'English' }).click();
  await expect(menu.getByText('Requests')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');

  await page.getByRole('button', { name: /^Account/ }).click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await expect(page.getByRole('heading', { name: 'Đăng nhập' })).toBeVisible();
  await page.getByLabel('Email công ty').fill(ACCOUNTS.employee2);
  await page.getByLabel('Mật khẩu').fill(PASSWORD);
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
  await expect(menu.getByText('Requests')).toBeVisible();

  await page.getByRole('button', { name: /^Account/ }).click();
  await page.getByRole('menuitem', { name: 'Tiếng Việt' }).click();
  await expect(menu.getByText('Đơn từ')).toBeVisible();
});

test('trang đăng nhập đổi được ngôn ngữ, lỗi cũng theo ngôn ngữ đó; vào hệ thống thì theo tài khoản', async ({ page }) => {
  await page.goto('/dang-nhap');
  await page.getByRole('button', { name: 'English' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await page.getByLabel('Work email').fill(ACCOUNTS.employee);
  await page.getByLabel('Password').fill('sai');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText('Incorrect email or password.')).toBeVisible();
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('navigation').first().getByText('Đơn từ')).toBeVisible();
});
