import { expect, test } from '@playwright/test';
import { ACCOUNTS, login, todayIsWorkday } from './helpers';

test.describe('Tổng quan theo vai trò', () => {
  test('HR: số Đi muộn trên biểu đồ khớp danh sách ai vắng; lối tắt Thêm nhân viên mở thẳng biểu mẫu', async ({ page }) => {
    await login(page, ACCOUNTS.hr);
    await expect(page.getByRole('region', { name: 'Số liệu nhân sự' }).getByRole('link')).toHaveCount(4);
    const panel = page.locator('section', { has: page.getByRole('heading', { name: 'Tình hình chấm công' }) });
    const late = Number(await panel.locator('dl > div').filter({ hasText: 'Đi muộn' }).locator('dd').innerText());
    // Cuối tuần và ngày lễ không ai có ca nên không có người đi muộn.
    if (todayIsWorkday()) {
      expect(late).toBeGreaterThan(0);
      await expect(page.getByText(`Đi muộn · ${late}`)).toBeVisible();
    } else expect(late).toBe(0);
    await expect(page.getByRole('heading', { name: /^Bảng tin/ })).toBeVisible();
    await page.getByRole('link', { name: 'Thêm nhân viên' }).click();
    await expect(page.getByRole('dialog', { name: 'Thêm nhân viên' })).toBeVisible();
  });

  test('HR: bấm Đơn chờ duyệt ở dải số liệu thì sang Đơn từ, lọc sẵn đơn chờ duyệt', async ({ page }) => {
    await login(page, ACCOUNTS.hr);
    await page.getByRole('region', { name: 'Số liệu nhân sự' }).getByRole('link', { name: /Đơn chờ duyệt/ }).click();
    await expect(page.getByRole('tab', { name: 'Tất cả' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('combobox').filter({ hasText: 'Chờ duyệt' })).toBeVisible();
  });

  test('Trưởng phòng chỉ được báo có đơn chờ duyệt, bấm vào thì sang Đơn từ để duyệt', async ({ page }) => {
    await login(page, ACCOUNTS.manager);
    const notice = page.getByRole('link', { name: /\d+ đơn đang chờ bạn duyệt/ });
    await expect(notice).toBeVisible();
    await expect(page.getByRole('button', { name: 'Duyệt', exact: true })).toHaveCount(0);
    await notice.click();
    await expect(page).toHaveURL(/don-tu\?xem=can-duyet/);
  });

  test('Nhân viên thấy khung chấm công, không thấy biểu đồ của quản lý', async ({ page }) => {
    await login(page, ACCOUNTS.employee);
    await expect(page.getByText('Chấm công hôm nay')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Tình hình chấm công' })).toHaveCount(0);
    await expect(page.getByText('Giờ có mặt mỗi ngày, 14 ngày gần nhất')).toBeVisible();
    const upcoming = page.locator('section', { has: page.getByRole('heading', { name: 'Lịch 7 ngày tới' }) });
    await expect(upcoming.getByRole('listitem')).toHaveCount(7);
    const mine = page.locator('section', { has: page.getByRole('heading', { name: 'Đơn của tôi' }) });
    await mine.getByRole('listitem').first().getByRole('link').click();
    await expect(page).toHaveURL(/don-tu\?xem=cua-toi&don=/);
  });
});
