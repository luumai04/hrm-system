import { expect, test, type Page } from '@playwright/test';
import { ACCOUNTS, login } from './helpers';

// Ở xa mọi địa điểm của công ty trong dữ liệu mẫu.
const FAR_AWAY = { latitude: 10.7769, longitude: 106.7009 };
// Vũ Hải Yến có Onsite đã duyệt đúng hôm nay (seed-demo).
const ONSITE_TODAY = 'yen.vu@future.vn';

test.use({ permissions: ['geolocation'], geolocation: FAR_AWAY });

const tab = (page: Page, name: string) => page.getByRole('tab', { name, exact: true });
const toast = (page: Page) => page.locator('[data-sonner-toast]');

test.describe('Màn Chấm công: 2 chế độ', () => {
  test('mặc định Văn phòng; chưa có đơn thì chế độ Công tác mời tạo đơn', async ({ page }) => {
    await login(page, ACCOUNTS.employee);
    await page.goto('/cham-cong');
    await expect(tab(page, 'Văn phòng')).toHaveAttribute('aria-selected', 'true');
    await tab(page, 'Công tác').click();
    await expect(page.getByText('Bạn chưa có đơn công tác được duyệt hôm nay.')).toBeVisible();
    await page.getByRole('link', { name: 'Tạo đơn công tác' }).click();
    await expect(page.getByRole('dialog').getByRole('heading', { name: 'Tạo đơn công tác' })).toBeVisible();
  });

  test('ngày có lịch công tác được duyệt thì mở sẵn chế độ Công tác; đường dẫn chấm công tác cũ chuyển về đây', async ({ page }) => {
    await login(page, ONSITE_TODAY);
    await page.goto('/onsite/cham-cong');
    await expect(page).toHaveURL(/\/cham-cong/);
    await expect(tab(page, 'Công tác')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('button', { name: 'Chấm vào' })).toBeVisible();
  });

  test('thanh dưới trên điện thoại có Chấm công, không còn mục công tác riêng', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await login(page, ACCOUNTS.employee);
    const bar = page.getByRole('navigation', { name: 'Lối tắt' });
    await expect(bar.getByRole('link', { name: 'Chấm công' })).toBeVisible();
    await expect(bar.getByRole('link', { name: 'Công tác' })).toHaveCount(0);
  });
});

test.describe('Hình thức làm việc', () => {
  test('HR đặt Từ xa thì người đó chấm Online ở đâu cũng được và không còn đơn Làm việc từ xa', async ({ page }) => {
    await login(page, ACCOUNTS.hr);
    await page.goto('/nhan-vien');
    await page.getByRole('cell', { name: 'Đinh Gia Bách' }).click();
    await page.getByRole('button', { name: 'Sửa hồ sơ' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Hình thức làm việc').click();
    await page.getByRole('option', { name: 'Từ xa', exact: true }).click();
    await dialog.getByRole('button', { name: 'Lưu' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByText('Từ xa', { exact: true })).toBeVisible();

    await page.context().clearCookies();
    await login(page, 'bach.dinh@future.vn');
    await page.goto('/cham-cong');
    await expect(tab(page, 'Online')).toHaveAttribute('aria-selected', 'true');
    await page.getByRole('button', { name: 'Chấm công', exact: true }).click();
    await expect(toast(page)).toContainText(/Chấm công thành công lúc .* tại Online/);

    await page.goto('/don-tu');
    await page.getByRole('button', { name: 'Tạo đơn từ' }).click();
    await page.getByRole('dialog').getByLabel('Loại đơn').click();
    await expect(page.getByRole('option', { name: 'Nghỉ phép năm' })).toBeVisible();
    await expect(page.getByRole('option', { name: 'Làm việc từ xa' })).toHaveCount(0);
  });

  test('loại đơn Làm việc từ xa có hai tùy chọn chấm công', async ({ page }) => {
    await login(page, ACCOUNTS.hr);
    await page.goto('/cau-hinh/loai-don');
    await page.getByRole('row').filter({ has: page.getByRole('cell', { name: 'Làm việc từ xa', exact: true }) }).click();
    await expect(page.getByLabel('Là đơn làm việc từ xa')).toBeChecked();
    await expect(page.getByLabel('Duyệt xong vẫn phải chấm công')).toBeChecked();
  });
});
