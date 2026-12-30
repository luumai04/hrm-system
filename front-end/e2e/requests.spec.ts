import { expect, test, type Page } from '@playwright/test';
import { ACCOUNTS, addRequestType, login, workday } from './helpers';

// employee2 để không giẫm lên đơn của leave-approval.spec.
const toast = (page: Page, text: string) => expect(page.locator('[data-sonner-toast]').getByText(text)).toBeVisible();
const list = (page: Page) => page.getByLabel('Danh sách đơn');

async function openCreate(page: Page, type: string) {
  await page.goto('/don-tu');
  await page.getByRole('button', { name: 'Tạo đơn từ' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Loại đơn').click();
  await page.getByRole('option', { name: type, exact: true }).click();
  return dialog;
}

async function openMine(page: Page, title: string) {
  await page.goto('/don-tu?xem=cua-toi');
  await list(page).getByRole('button').filter({ hasText: title }).first().click();
}

test.describe('Đơn từ: hành vi của từng nhóm đơn', () => {
  test('đơn vắng mặt: gửi đơn nghỉ, xem quy trình duyệt, hủy có lý do', async ({ page }) => {
    await login(page, ACCOUNTS.employee2);
    const dialog = await openCreate(page, 'Nghỉ không lương');
    await dialog.getByLabel('Từ ngày').fill(workday(40));
    await dialog.getByLabel('Đến ngày').fill(workday(40));
    await dialog.getByLabel('Lý do').fill('Kiểm thử đơn vắng mặt');
    // Nghỉ một ngày thì chỉ chọn buổi đầu; vẫn tính thử số ngày nghỉ theo form HR dựng.
    await expect(dialog.getByRole('combobox', { name: /^Buổi cuối/ })).toHaveCount(0);
    await expect(dialog.getByText(/Số ngày nghỉ:/)).toBeVisible();
    await dialog.getByRole('button', { name: 'Gửi đơn' }).click();
    await toast(page, 'Đã gửi đơn, người duyệt sẽ nhận thông báo.');

    await openMine(page, 'Nghỉ không lương');
    await expect(page.getByRole('heading', { name: 'Quy trình duyệt' })).toBeVisible();
    await expect(page.getByRole('heading', { name: /Ngày tính phép/ })).toBeVisible();
    await page.getByRole('button', { name: 'Hủy đơn' }).click();
    await page.getByRole('dialog').getByLabel('Lý do').fill('Đổi kế hoạch');
    await page.getByRole('dialog').getByRole('button', { name: 'Hủy đơn' }).click();
    await toast(page, 'Đã hủy đơn.');
  });

  test('đơn vắng mặt: công tác gửi ở trang công tác bằng biểu mẫu Tạo đơn từ, sửa khi đang chờ, hiện trong Đơn từ rồi hủy', async ({ page }) => {
    await login(page, ACCOUNTS.employee2);
    await page.goto('/onsite');
    await page.getByRole('button', { name: 'Tạo yêu cầu' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('combobox', { name: /^Loại đơn/ })).toContainText('Công tác');
    await dialog.getByLabel(/^Tiêu đề/).fill('Kiểm thử công tác');
    await dialog.getByRole('combobox', { name: /^Địa điểm/ }).click();
    await page.getByRole('option').first().click();
    await dialog.getByLabel('Từ ngày', { exact: true }).fill(workday(30));
    await dialog.getByLabel('Đến ngày', { exact: true }).fill(workday(30));
    await dialog.getByLabel(/^Mục đích/).fill('Gặp khách hàng');
    await dialog.getByRole('button', { name: 'Gửi đơn' }).click();
    await toast(page, 'Đã gửi đơn công tác.');
    await expect(page.getByRole('cell', { name: 'Kiểm thử công tác' }).first()).toBeVisible();

    // Sửa yêu cầu đang chờ bằng form của đơn, giá trị cũ điền sẵn.
    await page.getByRole('row').filter({ hasText: 'Kiểm thử công tác' }).getByRole('button', { name: /^Thao tác/ }).click();
    await page.getByRole('menuitem', { name: 'Sửa' }).click();
    const edit = page.getByRole('dialog', { name: 'Sửa đơn công tác' });
    await expect(edit.getByLabel(/^Mục đích/)).toHaveValue('Gặp khách hàng');
    await edit.getByLabel(/^Tiêu đề/).fill('Kiểm thử công tác đã sửa');
    await edit.getByRole('button', { name: 'Lưu' }).click();
    await toast(page, 'Đã lưu yêu cầu.');
    await expect(page.getByRole('cell', { name: 'Kiểm thử công tác đã sửa' }).first()).toBeVisible();

    await openMine(page, 'Kiểm thử công tác đã sửa');
    await page.getByRole('button', { name: 'Hủy đơn' }).click();
    await page.getByRole('dialog').getByLabel('Lý do').fill('Đổi kế hoạch');
    await page.getByRole('dialog').getByRole('button', { name: 'Hủy đơn' }).click();
    await toast(page, 'Đã hủy đơn.');
  });

  test('đơn chấm công: làm thêm giờ gửi ở trang làm thêm giờ hiện trong Đơn từ và hủy không hỏi lý do', async ({ page }) => {
    await login(page, ACCOUNTS.employee2);
    await page.goto('/don-tu/ot');
    await page.getByRole('button', { name: 'Tạo đơn làm thêm giờ' }).click();
    const dialog = page.getByRole('dialog');
    // Trang OT mở form Tạo đơn từ với loại OT chọn sẵn.
    await expect(dialog.getByRole('combobox', { name: /^Loại đơn/ })).toContainText('Làm thêm giờ');
    await dialog.getByLabel(/^Ngày làm thêm/).fill(workday(5));
    await dialog.getByLabel(/^Giờ bắt đầu/).fill('18:00');
    await dialog.getByLabel(/^Giờ kết thúc/).fill('19:00');
    await dialog.getByLabel(/^Lý do/).fill('Kiểm thử đơn chấm công');
    await dialog.getByRole('button', { name: 'Gửi đơn' }).click();
    await toast(page, 'Đã gửi đơn, người duyệt sẽ nhận thông báo.');

    await openMine(page, 'Làm thêm giờ');
    await expect(page.getByText('18:00–19:00').first()).toBeVisible();
    await page.getByRole('button', { name: 'Hủy đơn' }).click();
    await toast(page, 'Đã hủy đơn.');
  });

  test('đơn chấm công: đi muộn, về sớm tạo bằng biểu mẫu, ô Ca chỉ có ca của ngày đã chọn', async ({ page }) => {
    await login(page, ACCOUNTS.employee2);
    const dialog = await openCreate(page, 'Đi muộn, về sớm');
    // Chưa chọn ngày thì chưa có ca để chọn; chọn ngày làm việc thì ô Ca có ca của ngày đó.
    await dialog.getByLabel(/^Ngày/).fill('');
    await expect(dialog.getByRole('combobox', { name: /^Ca/ })).toContainText('Chọn ngày trước');
    await dialog.getByLabel(/^Ngày/).fill(workday(4));
    await dialog.getByRole('combobox', { name: /^Ca/ }).click();
    await page.getByRole('option').first().click();
    await dialog.getByRole('combobox', { name: /^Đi muộn hay về sớm/ }).click();
    await page.getByRole('option', { name: 'Đi muộn', exact: true }).click();
    await dialog.getByLabel(/^Số phút/).fill('20');
    await dialog.getByLabel('Lý do').fill('Kiểm thử đi muộn');
    await dialog.getByRole('button', { name: 'Gửi đơn' }).click();
    await toast(page, 'Đã gửi đơn, người duyệt sẽ nhận thông báo.');

    await openMine(page, 'Đi muộn 20 phút');
    await expect(page.getByText('Kiểm thử đi muộn').first()).toBeVisible();
    await page.getByRole('button', { name: 'Hủy đơn' }).click();
    await toast(page, 'Đã hủy đơn.');
  });

  test('đơn chấm công: điều chỉnh công tạo từ Công của tôi, biểu mẫu điền sẵn theo ngày đang xem', async ({ page }) => {
    await login(page, ACCOUNTS.employee2);
    // Ngày làm việc gần nhất trước hôm nay.
    const day = new Date();
    do day.setDate(day.getDate() - 1);
    while (day.getDay() === 0 || day.getDay() === 6);
    await page.goto('/cham-cong/cua-toi');
    if (day.getMonth() !== new Date().getMonth()) await page.getByRole('button', { name: 'Tháng trước' }).click();
    await page.locator('div.grid-cols-7 button').nth(day.getDate() - 1).click();
    await page.getByRole('button', { name: 'Đề xuất điều chỉnh' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading', { name: 'Đề xuất điều chỉnh chấm công' })).toBeVisible();
    await expect(dialog.getByRole('combobox', { name: /^Loại đơn/ })).toContainText('Điều chỉnh chấm công');
    await expect(dialog.getByRole('combobox', { name: /^Ca/ })).not.toBeEmpty();
    await dialog.getByLabel(/^Lý do/).fill('Kiểm thử điều chỉnh từ công của tôi');
    await dialog.getByRole('button', { name: 'Gửi đơn' }).click();
    await toast(page, 'Đã gửi đơn, người duyệt sẽ nhận thông báo.');

    await openMine(page, 'Điều chỉnh chấm công');
    await expect(page.getByText('Kiểm thử điều chỉnh từ công của tôi').first()).toBeVisible();
    await page.getByRole('button', { name: 'Hủy đơn' }).click();
    await toast(page, 'Đã hủy đơn.');
  });

  test('đơn nhân sự: xin nghỉ việc gửi từ Đơn từ rồi hủy', async ({ page }) => {
    await login(page, ACCOUNTS.employee2);
    const dialog = await openCreate(page, 'Xin nghỉ việc');
    await dialog.getByLabel('Ngày nghỉ việc dự kiến').fill(workday(60));
    await dialog.getByLabel('Lý do').fill('Kiểm thử đơn nhân sự');
    await dialog.getByRole('button', { name: 'Gửi đơn' }).click();
    await toast(page, 'Đã gửi đơn, người duyệt sẽ nhận thông báo.');

    await openMine(page, 'Xin nghỉ việc');
    await expect(page.getByText(/Ngày nghỉ việc dự kiến \d/).first()).toBeVisible();
    await page.getByRole('button', { name: 'Hủy đơn' }).click();
    await page.getByRole('dialog').getByLabel('Lý do').fill('Ở lại');
    await page.getByRole('dialog').getByRole('button', { name: 'Hủy đơn' }).click();
    await toast(page, 'Đã hủy đơn.');
  });
});

test.describe('Đơn từ: màn hình', () => {
  test('Tạo đơn từ có làm thêm giờ và công tác tạo ngay trong hộp thoại; nhân viên không thấy ô chọn người của nhân viên dưới quyền', async ({ page }) => {
    await login(page, ACCOUNTS.employee2);
    const ot = await openCreate(page, 'Làm thêm giờ');
    await expect(page).toHaveURL(/\/don-tu$/);
    await expect(ot.getByLabel(/^Giờ bắt đầu/)).toBeVisible();
    // Nhân viên không phải người duyệt thì không thấy ô tạo cho Team.
    await expect(ot.getByText('Tạo cho nhân viên dưới quyền')).toHaveCount(0);

    const onsite = await openCreate(page, 'Công tác');
    await expect(page).toHaveURL(/\/don-tu$/);
    await expect(onsite.getByRole('combobox', { name: /^Địa điểm/ })).toBeVisible();
    await expect(onsite.getByText('Nhân viên tham gia')).toHaveCount(0);
  });

  test('danh sách chọn loại đơn nằm trọn trong màn hình và ô lọc ghi đúng là lọc theo nhóm', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await login(page, ACCOUNTS.employee2);
    await page.goto('/don-tu');
    await expect(page.getByText('Mọi nhóm đơn')).toBeVisible();
    await page.getByRole('button', { name: 'Tạo đơn từ' }).click();
    await page.getByRole('dialog').getByLabel('Loại đơn').click();
    const box = (await page.getByRole('listbox').boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(720);
  });

  test('HR mở Loại đơn ngay từ trang Đơn từ; một bảng gắn tag, thêm loại thì vào trang chi tiết, xóa được khi chưa có đơn', async ({ page }) => {
    await login(page, ACCOUNTS.hr);
    await page.goto('/don-tu');
    await page.getByRole('link', { name: 'Loại đơn' }).click();
    await expect(page).toHaveURL(/\/cau-hinh\/loai-don$/);

    const row = (name: string) => page.getByRole('row').filter({ has: page.getByRole('cell', { name, exact: true }) });
    await expect(row('Nghỉ phép năm').getByText('Đơn gốc', { exact: true })).toBeVisible();
    await expect(row('Nghỉ không lương').getByText('Theo đơn gốc: Nghỉ')).toBeVisible();

    // Loại gốc không ngừng, không xóa.
    await row('Nghỉ phép năm').click();
    await expect(page).toHaveURL(/\/cau-hinh\/loai-don\/nghi\/\d+$/);
    await expect(page.getByRole('heading', { name: 'Nghỉ phép năm', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Ngừng sử dụng' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Xóa' })).toHaveCount(0);

    await addRequestType(page, 'Làm thêm giờ', 'OTL', 'Làm thêm ngày lễ');
    await expect(page).toHaveURL(/\/cau-hinh\/loai-don\/don\/\d+$/);
    await expect(page.getByText('Theo đơn gốc: Làm thêm giờ')).toBeVisible();
    await page.getByRole('tab', { name: 'Quy trình duyệt' }).click();
    await expect(page.getByRole('tabpanel').getByText('Cấp 1', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Xóa', exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Xóa' }).click();
    await expect(page).toHaveURL(/\/cau-hinh\/loai-don$/);
    await expect(row('Làm thêm ngày lễ')).toHaveCount(0);

    await addRequestType(page, 'Nghỉ', 'NB', 'Nghỉ bù');
    await expect(page).toHaveURL(/\/cau-hinh\/loai-don\/nghi\/\d+$/);
    await expect(page.getByLabel('Có lương')).toBeChecked();
  });

  test('nhân viên không thấy lối vào Loại đơn', async ({ page }) => {
    await login(page, ACCOUNTS.employee2);
    await page.goto('/don-tu');
    await expect(page.getByRole('button', { name: 'Tạo đơn từ' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Loại đơn' })).toHaveCount(0);
  });
});

test.describe('Đơn từ: mở sẵn đơn và chuyển đơn sau khi xử lý', () => {
  test('quản lý mở Đơn từ thấy ngay đơn đầu tiên, không có nút Hủy đơn người khác; duyệt xong mở đơn kế tiếp', async ({ page }) => {
    await login(page, ACCOUNTS.manager);
    await page.goto('/don-tu?xem=can-duyet');
    const cards = list(page).getByRole('button').filter({ has: page.locator('.code') });
    await expect(cards.nth(1)).toBeVisible();
    const pane = page.locator('article');
    const first = (await cards.nth(0).locator('.code').innerText()).trim();
    const second = (await cards.nth(1).locator('.code').innerText()).trim();
    await expect(pane.locator('header .code')).toHaveText(first);
    await expect(pane.getByRole('button', { name: 'Hủy đơn' })).toHaveCount(0);
    await pane.getByRole('button', { name: 'Duyệt', exact: true }).click();
    await toast(page, 'Đã duyệt đơn.');
    await expect(pane.locator('header .code')).toHaveText(second);
  });
});
