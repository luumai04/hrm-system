import { expect, test, type TestInfo } from '@playwright/test';
import { ACCOUNTS, login } from './helpers';

// Văn phòng Sao Mai trong dữ liệu mẫu: bán kính 150 m quanh tọa độ này.
const OFFICE = { latitude: 21.0306, longitude: 105.7839 };
const staff = (info: TestInfo) => (info.project.name === 'mobile' ? ACCOUNTS.employee2 : ACCOUNTS.employee);
const FAR_AWAY = { latitude: 10.7769, longitude: 106.7009 };

test.describe('Chấm công trên hệ thống', () => {
  test.use({ permissions: ['geolocation'], geolocation: OFFICE });

  test('nhân viên đứng tại văn phòng bấm Chấm công thì có thêm một lượt', async ({ page }, info) => {
    await login(page, staff(info));
    await page.goto('/cham-cong');
    const count = page.getByText(/^Lượt chấm hôm nay \(\d+\)$/);
    const before = Number((await count.innerText()).match(/\d+/)![0]);

    await page.getByRole('button', { name: 'Chấm công', exact: true }).click();

    await expect(page.locator('[data-sonner-toast]').getByText(/Chấm công thành công/)).toBeVisible();
    await expect(page.locator('[data-sonner-toast]')).toContainText('Văn phòng Sao Mai');
    await expect(count).toHaveText(`Lượt chấm hôm nay (${before + 1})`);

    // BR-ATT-08: bấm lại ngay thì chỉ tính một lượt.
    await page.getByRole('button', { name: 'Chấm công', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Chấm công', exact: true })).toBeEnabled();
    await expect(count).toHaveText(`Lượt chấm hôm nay (${before + 1})`);
  });
});

test.describe('Chấm công ngoài phạm vi', () => {
  test.use({ permissions: ['geolocation'], geolocation: FAR_AWAY });

  test('đứng quá xa văn phòng thì bị từ chối, không có thêm lượt', async ({ page }, info) => {
    await login(page, staff(info));
    await page.goto('/cham-cong');
    const count = page.getByText(/^Lượt chấm hôm nay \(\d+\)$/);
    const before = await count.innerText();

    await page.getByRole('button', { name: 'Chấm công', exact: true }).click();

    await expect(page.locator('[data-sonner-toast]').getByText(/Chấm công thành công/)).toHaveCount(0);
    await expect(page.locator('[data-sonner-toast]')).toContainText(/cách địa điểm Văn phòng Sao Mai \d+,\d km, vượt bán kính cho phép 150 m/);
    await expect(count).toHaveText(before);
  });
});

test.describe('Chấm công khi không cho định vị', () => {
  test('không cấp quyền vị trí thì không chấm được', async ({ page }, info) => {
    await login(page, staff(info));
    await page.goto('/cham-cong');
    const count = page.getByText(/^Lượt chấm hôm nay \(\d+\)$/);
    const before = await count.innerText();

    await page.getByRole('button', { name: 'Chấm công', exact: true }).click();

    await expect(page.locator('[data-sonner-toast]')).toContainText('Hãy cho phép trình duyệt truy cập vị trí');
    await expect(count).toHaveText(before);
  });
});
