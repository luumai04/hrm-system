import { expect, test, type Page } from '@playwright/test';
import { ACCOUNTS, login } from './helpers';

const noOverflow = async (page: Page) => expect(await page.evaluate(() => [...document.querySelectorAll('main, body, [role=dialog]')].every((e) => e.scrollWidth <= e.clientWidth + 1))).toBe(true);

async function openApplication(page: Page, name: string) {
  await login(page, ACCOUNTS.hr);
  await page.goto('/tuyen-dung/ung-vien');
  await page.getByText(name, { exact: true }).first().click();
  await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
}

test.describe('Hồ sơ ứng viên', () => {
  test('HR xếp thêm vòng trùng lịch: báo trùng, bấm Lưu lần nữa thì lưu và mở thư mời', async ({ page }) => {
    await openApplication(page, 'Tạ Minh Khôi');
    const row = await page.getByRole('row').filter({ hasText: 'Phỏng vấn kỹ thuật' }).first().innerText();
    const [day, month, year] = row.match(/\d{2}\/\d{2}\/\d{4}/)![0].split('/');
    const time = row.match(/\d{2}:\d{2}/)![0];
    await page.getByRole('button', { name: 'Tạo lịch phỏng vấn' }).click();
    const dialog = page.getByRole('dialog', { name: 'Tạo lịch phỏng vấn' });
    await dialog.getByLabel(/^Tên vòng/).fill('Phỏng vấn trưởng phòng và trao đổi văn hóa công ty');
    await dialog.getByLabel(/^Ngày giờ bắt đầu/).fill(`${day}/${month}/${year}`);
    await dialog.getByLabel('Giờ', { exact: true }).fill(time);
    await dialog.getByLabel('Địa điểm').fill('Phòng họp tầng 3');
    await dialog.getByText('Trần Quốc Bảo').click();
    await noOverflow(page);
    await dialog.getByRole('button', { name: 'Lưu' }).click();
    await expect(page.getByText(/đã có lịch phỏng vấn/)).toBeVisible();
    await dialog.getByRole('button', { name: 'Lưu' }).click();
    await page.getByRole('dialog', { name: /Thư mời phỏng vấn/ }).getByRole('button', { name: 'Gửi thư' }).click();
    await expect(page.getByText('Chưa cấu hình email gửi đi')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('table').getByText(/Đã gửi thư mời/).first()).toBeVisible();
    await expect(page.getByRole('row').filter({ hasText: 'Phỏng vấn trưởng phòng' }).first()).toBeVisible();
  });

  test('HR sửa thông tin, loại rồi mở lại hồ sơ', async ({ page }) => {
    await openApplication(page, 'Lý Gia Huy');
    const menu = page.getByRole('button', { name: 'Thao tác khác với hồ sơ' });
    await menu.click();
    await page.getByRole('menuitem', { name: 'Sửa thông tin' }).click();
    await page.getByLabel('Công ty hiện tại').fill('Công ty An Phát');
    await page.getByRole('button', { name: 'Lưu' }).click();
    await page.getByRole('tab', { name: 'Thông tin' }).click();
    await expect(page.getByText('Công ty An Phát')).toBeVisible();

    await page.getByRole('button', { name: 'Không trúng tuyển', exact: true }).click();
    const reject = page.getByRole('dialog', { name: 'Đánh dấu không trúng tuyển' });
    await reject.getByRole('combobox', { name: /^Lý do/ }).click();
    await page.getByRole('option', { name: 'Đã tuyển đủ' }).click();
    await reject.getByRole('button', { name: 'Không trúng tuyển' }).click();
    await expect(page.getByRole('button', { name: 'Gửi email từ chối' })).toBeVisible();

    await menu.click();
    await page.getByRole('menuitem', { name: 'Mở lại hồ sơ' }).click();
    const reopen = page.getByRole('dialog', { name: 'Mở lại hồ sơ' });
    await reopen.getByLabel(/^Lý do/).fill('Loại nhầm');
    await reopen.getByRole('button', { name: 'Xác nhận' }).click();
    await expect(page.getByRole('button', { name: 'Chuyển sang Phỏng vấn' })).toBeVisible();
  });

  test('màn hồ sơ vừa điện thoại 390px', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await login(page, ACCOUNTS.hr);
    await page.goto('/tuyen-dung/ung-vien');
    await page.getByText('Tạ Minh Khôi', { exact: true }).first().click();
    await expect(page.getByText('Vòng phỏng vấn', { exact: true })).toBeVisible();
    await noOverflow(page);
  });

  test('bảng Vòng phỏng vấn hiện đủ nút thao tác ở màn hình 1440px', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    for (const name of ['Vương Thùy Dung', 'Tạ Minh Khôi']) {
      await page.context().clearCookies();
      await openApplication(page, name);
      const table = page.getByRole('table').filter({ hasText: 'Phỏng vấn kỹ thuật' }).first();
      await expect(table).toBeVisible();
      expect(await table.evaluate((t) => t.scrollWidth <= t.parentElement!.clientWidth + 1)).toBe(true);
    }
  });
});
