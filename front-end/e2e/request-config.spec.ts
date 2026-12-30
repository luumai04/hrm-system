import { expect, test, type Page } from '@playwright/test';
import { ACCOUNTS, addRequestType, login, workday } from './helpers';

// HR cấu hình đơn từ: quy trình rẽ nhánh và trường của loại đơn (chốt 18/12/2026).
const toast = (page: Page, text: string) => expect(page.locator('[data-sonner-toast]').getByText(text)).toBeVisible();
const noOverflow = async (page: Page) => expect(await page.evaluate(() => [...document.querySelectorAll('main, body, [role=dialog]')].every((e) => e.scrollWidth <= e.clientWidth + 1))).toBe(true);

test('HR sửa quy trình ngay trong loại nghỉ: cấp chỉ áp dụng khi nghỉ từ 3 ngày, cấp nhiều người duyệt lần lượt; mở lại vẫn còn', async ({ page }) => {
  await login(page, ACCOUNTS.hr);
  await addRequestType(page, 'Nghỉ', 'NDN', 'Nghỉ dài ngày');
  await page.getByRole('tab', { name: 'Quy trình duyệt' }).click();
  const dialog = page.getByRole('tabpanel');
  await dialog.getByRole('button', { name: 'Thêm cấp duyệt' }).click();
  const second = dialog.getByRole('listitem').filter({ hasText: 'Cấp 2' }).first();
  await second.getByRole('combobox', { name: 'Người duyệt' }).click();
  await page.getByRole('option', { name: 'Vai trò' }).click();
  await second.getByRole('combobox', { name: 'Chọn vai trò' }).click();
  await page.getByRole('option', { name: 'HR', exact: true }).click();
  await second.getByRole('combobox', { name: 'Luôn áp dụng' }).click();
  await page.getByRole('option', { name: 'Khi số ngày nghỉ từ' }).click();
  await second.getByLabel('Ngưỡng của cấp 2').fill('3');
  await second.getByRole('button', { name: 'Thêm người duyệt' }).click();
  await second.getByRole('combobox', { name: 'Cách duyệt' }).click();
  await page.getByRole('option', { name: 'Tất cả (lần lượt)' }).click();
  await expect(second.getByRole('button', { name: 'Duyệt sau' }).first()).toBeEnabled();
  await page.screenshot({ path: 'e2e/results/workflow-tab.png' });
  await page.setViewportSize({ width: 390, height: 844 });
  await noOverflow(page);
  await page.screenshot({ path: 'e2e/results/workflow-tab-390.png', fullPage: true });
  await second.getByRole('combobox', { name: 'Chọn vai trò' }).last().click();
  await page.getByRole('option', { name: 'Ban giám đốc', exact: true }).click();
  await dialog.getByRole('button', { name: 'Lưu', exact: true }).click();
  await toast(page, 'Đã lưu quy trình duyệt.');

  await page.reload();
  await page.getByRole('tab', { name: 'Quy trình duyệt' }).click();
  await expect(page.getByRole('tabpanel').getByLabel('Ngưỡng của cấp 2')).toHaveValue('3');
  await expect(page.getByRole('tabpanel').getByRole('combobox', { name: 'Cách duyệt' })).toHaveText('Tất cả (lần lượt)');
});

test('HR thêm trường cho loại đơn; nhân viên điền, người duyệt xem được nội dung và tệp', async ({ browser }) => {
  test.setTimeout(90_000);
  const hr = await browser.newPage();
  await login(hr, ACCOUNTS.hr);
  await addRequestType(hr, 'Đổi ca', 'DCDA', 'Đổi ca dự án');
  await hr.getByRole('tab', { name: 'Biểu mẫu' }).click();
  const tab = hr.getByRole('tabpanel');

  // Ba trường của đơn đã gắn với tính năng nên không bỏ được; HR thêm Mã dự án, Người bàn giao, Biên bản.
  await expect(tab.getByRole('button', { name: 'Bỏ trường Các ngày đổi' })).toBeDisabled();
  const addField = async (kind: string, name: string) => {
    await tab.getByRole('button', { name: 'Thêm trường' }).click();
    await hr.getByRole('menuitem', { name: kind, exact: true }).click();
    await tab.getByLabel('Tên trường').fill(name);
  };
  await addField('Chữ ngắn', 'Mã dự án nội bộ');
  await tab.getByLabel('Bắt buộc điền').click();
  await addField('Chọn một nhân viên', 'Người bàn giao công việc');
  await addField('Tệp đính kèm', 'Biên bản');
  const preview = tab.getByRole('region', { name: 'Xem trước' });
  await expect(preview.getByText('Mã dự án nội bộ')).toBeVisible();
  await expect(preview.getByText('Người bàn giao công việc')).toBeVisible();
  await hr.screenshot({ path: 'e2e/results/fields-editor.png' });
  await hr.setViewportSize({ width: 390, height: 844 });
  await noOverflow(hr);
  await hr.screenshot({ path: 'e2e/results/fields-editor-390.png' });
  await hr.setViewportSize({ width: 1440, height: 900 });
  await tab.getByRole('button', { name: 'Lưu' }).click();
  await toast(hr, 'Đã lưu phiên bản biểu mẫu mới.');
  await expect(tab.getByText('Đang sử dụng').first()).toBeVisible();

  // Loại mới đã mang sẵn quy trình của loại gốc Đổi ca.
  await hr.getByRole('tab', { name: 'Quy trình duyệt' }).click();
  await expect(hr.getByRole('tabpanel').getByText('Cấp 1', { exact: true })).toBeVisible();

  const employee = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await login(employee, ACCOUNTS.employee);
  await employee.goto('/don-tu');
  await employee.getByRole('button', { name: 'Tạo đơn từ' }).click();
  const form = employee.getByRole('dialog');
  await form.getByRole('combobox', { name: 'Loại đơn' }).click();
  await employee.getByRole('option', { name: 'Đổi ca dự án' }).click();
  await form.getByLabel(/^Các ngày đổi/).fill(workday(20));
  await form.getByRole('combobox', { name: 'Mẫu ca trong ngày mới' }).click();
  await employee.getByRole('option').first().click();
  await form.getByLabel('Lý do').fill('Theo lịch dự án');
  await form.getByRole('button', { name: 'Gửi đơn' }).click();
  await toast(employee, 'Mã dự án nội bộ');
  await form.getByLabel('Mã dự án nội bộ').fill('DA-07');
  await form.getByRole('combobox', { name: 'Người bàn giao công việc' }).click();
  await employee.getByRole('option').nth(1).click();
  await form.getByLabel('Biên bản').setInputFiles({ name: 'bien-ban.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') });
  await noOverflow(employee);
  await employee.screenshot({ path: 'e2e/results/fields-form-390.png' });
  await form.getByRole('button', { name: 'Gửi đơn' }).click();
  await toast(employee, 'Đã gửi đơn');

  const manager = await browser.newPage();
  await login(manager, ACCOUNTS.manager);
  await manager.goto('/don-tu?xem=can-duyet');
  await manager.getByText('Đổi ca dự án').or(manager.getByText(/Mã dự án nội bộ: DA-07/)).first().click();
  await expect(manager.getByText('Thông tin trong đơn')).toBeVisible();
  await expect(manager.getByText('DA-07').last()).toBeVisible();
  await expect(manager.getByRole('link', { name: 'bien-ban.pdf' })).toBeVisible();
  await manager.screenshot({ path: 'e2e/results/fields-detail.png' });
});

test('Đề xuất mua thiết bị từ 20 triệu: quản lý duyệt rồi tới Ban giám đốc', async ({ browser }) => {
  test.setTimeout(60_000);
  const employee = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await login(employee, ACCOUNTS.employee);
  await employee.goto('/don-tu');
  await employee.getByRole('button', { name: 'Tạo đơn từ' }).click();
  const form = employee.getByRole('dialog');
  await form.getByRole('combobox', { name: 'Loại đơn' }).click();
  await employee.getByRole('option', { name: 'Mua thiết bị' }).click();
  await form.getByLabel('Tiêu đề').fill('Mua laptop cho lập trình viên mới');
  await form.getByLabel('Nội dung').fill('Máy hiện có không đủ cấu hình.');
  await form.getByLabel('Số tiền dự kiến (đ)').fill('25000000');
  await form.getByLabel('Tài liệu kèm theo').setInputFiles({ name: 'bao-gia.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') });
  await noOverflow(employee);
  await employee.screenshot({ path: 'e2e/results/proposal-form-390.png' });
  await form.getByRole('button', { name: 'Gửi đơn' }).click();
  await toast(employee, 'Đã gửi đơn');

  const approve = async (email: string, shot: string) => {
    const page = await browser.newPage();
    await login(page, email);
    await page.goto('/don-tu?xem=can-duyet');
    await page.getByRole('button').filter({ hasText: 'Mua thiết bị' }).first().click();
    await expect(page.getByText('25.000.000 đ')).toBeVisible();
    await expect(page.getByRole('link', { name: 'bao-gia.pdf' })).toBeVisible();
    await page.screenshot({ path: `e2e/results/${shot}.png` });
    await page.getByRole('button', { name: 'Duyệt', exact: true }).click();
    await toast(page, 'Đã duyệt đơn.');
  };
  await approve(ACCOUNTS.manager, 'proposal-manager');
  await approve(ACCOUNTS.board, 'proposal-board');

  await employee.goto('/don-tu?xem=cua-toi');
  await employee.getByRole('button').filter({ hasText: 'Mua thiết bị' }).first().click();
  await expect(employee.getByRole('definition').filter({ hasText: 'Mua laptop cho lập trình viên mới' })).toBeVisible();
  await noOverflow(employee);
  await employee.screenshot({ path: 'e2e/results/proposal-done-390.png' });
});

test('HR dựng biểu mẫu cho loại đề xuất mới; nhân viên điền; người duyệt thấy trường thêm', async ({ browser }) => {
  test.setTimeout(90_000);
  const hr = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await login(hr, ACCOUNTS.hr);
  await addRequestType(hr, 'Đề xuất', 'DXDA', 'Đề xuất dự án');
  await hr.getByRole('tab', { name: 'Biểu mẫu' }).click();
  const tab = hr.getByRole('tabpanel');

  // Form mặc định có Tiêu đề, Nội dung đã gắn với tính năng nên không bỏ được.
  await expect(tab.getByRole('listitem', { name: 'Tiêu đề' })).toBeVisible();
  await expect(tab.getByRole('button', { name: 'Bỏ trường Tiêu đề' })).toBeDisabled();
  await tab.getByRole('button', { name: 'Thêm trường' }).click();
  await hr.getByRole('menuitem', { name: 'Chữ ngắn' }).click();
  await tab.getByLabel('Tên trường').fill('Mã dự án');
  await tab.getByLabel('Bắt buộc điền').click();
  await hr.screenshot({ path: 'e2e/results/proposal-designer.png' });
  await hr.setViewportSize({ width: 390, height: 844 });
  await noOverflow(hr);
  await hr.screenshot({ path: 'e2e/results/proposal-designer-390.png' });
  await expect(tab.getByRole('region', { name: 'Xem trước' }).getByText('Mã dự án')).toBeVisible();
  await tab.getByRole('button', { name: 'Lưu' }).click();
  await toast(hr, 'Đã lưu phiên bản biểu mẫu mới.');

  const employee = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await login(employee, ACCOUNTS.employee);
  await employee.goto('/don-tu');
  await employee.getByRole('button', { name: 'Tạo đơn từ' }).click();
  const form = employee.getByRole('dialog');
  await form.getByRole('combobox', { name: 'Loại đơn' }).click();
  await employee.getByRole('option', { name: 'Đề xuất dự án' }).click();
  await form.getByLabel('Tiêu đề').fill('Dự án cổng khách hàng');
  await form.getByLabel('Nội dung').fill('Xin triển khai trong quý 1.');
  // Thiếu trường bắt buộc thì báo đúng tên trường.
  await form.getByRole('button', { name: 'Gửi đơn' }).click();
  await expect(form.getByText(/Mã dự án/).first()).toBeVisible();
  await form.getByLabel('Mã dự án').fill('PRJ-2027-01');
  await noOverflow(employee);
  await employee.screenshot({ path: 'e2e/results/proposal-custom-390.png' });
  await form.getByRole('button', { name: 'Gửi đơn' }).click();
  await toast(employee, 'Đã gửi đơn');

  const manager = await browser.newPage();
  await login(manager, ACCOUNTS.manager);
  await manager.goto('/don-tu?xem=can-duyet');
  await manager.getByRole('button').filter({ hasText: 'Đề xuất dự án' }).first().click();
  await expect(manager.getByText('PRJ-2027-01')).toBeVisible();
  await expect(manager.getByText('Dự án cổng khách hàng').first()).toBeVisible();
});

test('Loại nghỉ có tab biểu mẫu như loại đơn: trường gắn với tính ngày nghỉ không bỏ được', async ({ page }) => {
  await login(page, ACCOUNTS.hr);
  await page.goto('/cau-hinh/loai-don');
  await page.getByRole('row').filter({ hasText: 'Nghỉ không lương' }).click();
  await page.getByRole('tab', { name: 'Biểu mẫu' }).click();
  const tab = page.getByRole('tabpanel');
  await expect(tab.getByRole('button', { name: 'Bỏ trường Thời gian nghỉ' })).toBeDisabled();
  await expect(tab.getByRole('button', { name: 'Thêm trường' })).toBeVisible();
  await expect(tab.getByText('Lịch sử phiên bản')).toBeVisible();
});
