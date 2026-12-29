import { expect, test } from '@playwright/test';
import { ACCOUNTS, PASSWORD, login, workday } from './helpers';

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

// Luồng chính khi cả hai người dùng tiếng Anh: gửi đơn, duyệt, thông báo; tên người và lý do giữ nguyên chữ đã nhập.
test('gửi và duyệt đơn nghỉ phép bằng tiếng Anh', async ({ browser }) => {
  test.setTimeout(60_000);
  const day = workday(37);
  const shown = day.split('-').reverse().join('/');
  const open = async (email: string) => {
    const page = await (await browser.newContext()).newPage();
    await login(page, email);
    expect((await page.request.put('/api/auth/language', { data: { language: 'en' } })).ok()).toBe(true);
    return page;
  };
  const employee = await open(ACCOUNTS.employee2);
  const manager = await open(ACCOUNTS.manager);
  try {
    await employee.goto('/don-tu');
    await employee.getByRole('button', { name: /New request/ }).click();
    const dialog = employee.getByRole('dialog');
    await dialog.getByLabel('Request type').click();
    await employee.getByRole('option', { name: 'Annual leave' }).click();
    await dialog.getByLabel('From date').fill(day);
    await dialog.getByLabel('To date').fill(day);
    await dialog.getByLabel('Reason').fill('Việc gia đình, kiểm thử tiếng Anh');
    await dialog.getByRole('button', { name: 'Send request' }).click();
    await expect(employee.locator('[data-sonner-toast]').first()).toBeVisible();

    await manager.goto('/don-tu?xem=can-duyet');
    await manager.getByText(new RegExp(`Phạm.*Long, ${shown}`)).click();
    await expect(manager.getByText('Việc gia đình, kiểm thử tiếng Anh').first()).toBeVisible();
    await manager.getByRole('button', { name: 'Approve', exact: true }).click();
    await expect(manager.locator('[data-sonner-toast]').first()).toBeVisible();

    await employee.goto('/don-tu?xem=cua-toi');
    await employee.getByText(new RegExp(`Phạm.*Long, ${shown}`)).click();
    await expect(employee.getByText('Approved').first()).toBeVisible();
  } finally {
    // Các spec khác dùng chung tài khoản và database, nên trả lại tiếng Việt.
    for (const page of [employee, manager]) await page.request.put('/api/auth/language', { data: { language: 'vi' } });
  }
});

test('HR dùng tiếng Anh mở được các trang chính, không trang nào tràn ngang', async ({ page }) => {
  test.setTimeout(90_000);
  await login(page, ACCOUNTS.hr);
  await page.request.put('/api/auth/language', { data: { language: 'en' } });
  try {
    for (const [path, heading] of [
      ['/nhan-vien', 'Employees'],
      ['/cham-cong/bang-cong', 'Timesheet'],
      ['/don-tu', 'Requests'],
      ['/tuyen-dung/ung-vien', 'Candidates'],
      ['/bao-cao/nhan-su', 'Workforce'],
      ['/cau-hinh/loai-don', 'Request types'],
    ]) {
      for (const width of [1440, 390]) {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(path);
        await expect(page.getByRole('heading', { name: new RegExp(heading) }).first()).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${path} ở ${width}px`).toBeLessThanOrEqual(0);
      }
    }
  } finally {
    await page.request.put('/api/auth/language', { data: { language: 'vi' } });
  }
});

// Chốt 29/12/2026: ngôn ngữ thư do HR chọn từng thư; tài khoản HR và trưởng phòng vẫn dùng tiếng Việt.
test('HR gửi thư mời nhận việc tiếng Anh, ứng viên mở đường dẫn thấy trang tiếng Anh', async ({ browser }) => {
  test.setTimeout(90_000);
  const open = async (email?: string) => {
    const page = await (await browser.newContext({ locale: 'vi-VN' })).newPage();
    if (email) await login(page, email);
    return page;
  };
  const hr = await open(ACCOUNTS.hr);
  await hr.goto('/tuyen-dung/ung-vien');
  await hr.getByText('Vương Thùy Dung', { exact: true }).first().click();
  await hr.getByRole('button', { name: 'Soạn thư mời nhận việc' }).click();
  const form = hr.getByRole('dialog', { name: 'Thư mời nhận việc' });
  await form.getByLabel(/^Lương chính thức/).fill('20000000');
  await form.getByLabel(/^Lương thử việc/).fill('17000000');
  await form.getByRole('combobox', { name: /^Ngôn ngữ thư/ }).click();
  await hr.getByRole('option', { name: 'English' }).click();
  await form.getByRole('button', { name: 'Xem thư' }).click();
  const letter = hr.getByRole('dialog', { name: 'Xem thư và gửi duyệt' });
  await expect(letter.getByLabel(/^Nội dung/)).toHaveValue(/Dear Vương Thùy Dung[\s\S]*20,000,000 VND/);
  await letter.getByRole('button', { name: 'Gửi duyệt' }).click();
  await expect(hr.getByText('Chờ duyệt').first()).toBeVisible();

  const manager = await open(ACCOUNTS.manager);
  await manager.goto(new URL(hr.url()).pathname);
  await manager.getByRole('button', { name: 'Duyệt', exact: true }).click();
  await expect(manager.getByText('Đã duyệt, chờ gửi')).toBeVisible();

  await hr.reload();
  await hr.getByRole('button', { name: 'Gửi cho ứng viên' }).click();
  const link = await hr.getByLabel('Đường dẫn phản hồi').inputValue();

  const candidate = await open();
  await candidate.setViewportSize({ width: 390, height: 844 });
  // APP_URL của máy chạy test có thể là cổng khác.
  const { pathname, search } = new URL(link, hr.url());
  await candidate.goto(pathname + search);
  await expect(candidate.getByRole('heading', { name: 'Offer letter' })).toBeVisible();
  await expect(candidate.getByText('Probation', { exact: true })).toBeVisible();
  await expect(candidate.getByText(/^\d{1,2} [A-Z][a-z]+ \d{4}$/)).toHaveCount(2);
  await expect(candidate.getByRole('button', { name: 'Accept offer' })).toBeVisible();
  expect(await candidate.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await candidate.screenshot({ path: 'e2e/results/thu-moi-tieng-anh.png' });
  await candidate.getByRole('button', { name: 'Decline' }).click();
  await expect(candidate.getByText(/You have declined this offer/)).toBeVisible();
  for (const page of [hr, manager, candidate]) await page.context().close();
});

test('Đổi ngôn ngữ trong hộp thư mời phỏng vấn thì thư dựng lại từ mẫu của ngôn ngữ đó', async ({ page }) => {
  await login(page, ACCOUNTS.hr);
  await page.goto('/tuyen-dung/ung-vien');
  await page.getByText('Tạ Minh Khôi', { exact: true }).first().click();
  await page.getByRole('button', { name: /^Gửi (lại )?thư mời/ }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Thư mời phỏng vấn' });
  const body = dialog.getByLabel(/^Nội dung/);
  await expect(body).toHaveValue(/^Chào Tạ Minh Khôi/);
  for (const [language, start] of [['English', /^Dear Tạ Minh Khôi/], ['Tiếng Việt', /^Chào Tạ Minh Khôi/]] as const) {
    await dialog.getByRole('combobox', { name: /^Ngôn ngữ thư/ }).click();
    await page.getByRole('option', { name: language }).click();
    await expect(body).toHaveValue(start);
  }
  // Chữ HR sửa không bị thư mẫu đè lại.
  await body.fill('Nội dung HR tự sửa');
  await dialog.getByLabel(/^Tiêu đề/).fill('Tiêu đề HR tự sửa');
  await expect(body).toHaveValue('Nội dung HR tự sửa');
});
