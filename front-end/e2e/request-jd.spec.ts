import { expect, test, type Browser } from '@playwright/test';
import { ACCOUNTS, login, workday } from './helpers';

// Mỗi người dùng một phiên đăng nhập riêng.
async function signIn(browser: Browser, email: string) {
  const page = await (await browser.newContext()).newPage();
  await login(page, email);
  return page;
}

// Nhu cầu tuyển dụng có JD (chốt 22/12/2026): Trưởng phòng tạo kèm JD nháp, HR lập tiêu chí, người tạo xác nhận, rồi duyệt.
test('Yêu cầu tuyển dụng đi hết luồng: Trưởng phòng tạo, HR lập tiêu chí, người tạo xác nhận, Ban giám đốc duyệt', async ({ browser }) => {
  test.setTimeout(180_000);
  let page = await signIn(browser, ACCOUNTS.manager);
  await page.goto('/tuyen-dung/vi-tri');
  await page.getByRole('button', { name: 'Tạo yêu cầu tuyển dụng' }).click();
  const create = page.getByRole('dialog');
  await create.getByRole('combobox', { name: /^Phòng ban/ }).click();
  await page.getByRole('option', { name: 'Kỹ thuật', exact: true }).click();
  await create.getByRole('combobox', { name: /^Chức danh/ }).click();
  await page.getByRole('option', { name: 'Kiểm thử viên', exact: true }).click();
  await create.getByLabel(/^Hạn cần người/).fill(workday(30));
  await create.getByLabel(/^Yêu cầu tóm tắt/).fill('Cần 1 kiểm thử viên cho dự án mới');
  await create.getByLabel(/^Mô tả công việc/).fill('Viết và chạy kịch bản kiểm thử tự động.');
  await create.getByLabel(/^Yêu cầu ứng viên/).fill('Biết kiểm thử API, có kinh nghiệm 1 năm.');
  await create.getByLabel(/^Quyền lợi/).fill('Thưởng dự án, bảo hiểm đầy đủ.');
  await create.getByRole('button', { name: 'Gửi' }).click();
  await expect(page.getByRole('row', { name: /Kiểm thử viên.*Chờ HR soạn JD/ })).toBeVisible();

  // HR lập tiêu chí rồi gửi người tạo xác nhận; AI chưa cấu hình thì báo rõ, không chặn việc soạn tay.
  page = await signIn(browser, ACCOUNTS.hr);
  await page.goto('/tuyen-dung/vi-tri');
  await page.getByRole('row', { name: /Kiểm thử viên.*Chờ HR soạn JD/ }).click();
  const detail = page.getByRole('dialog');
  await detail.getByRole('button', { name: 'Làm rõ bằng AI' }).click();
  await expect(page.getByText(/Chưa dùng được AI/)).toBeVisible();
  await expect(detail.getByRole('button', { name: 'Gửi người tạo xác nhận' })).toBeEnabled();
  await detail.getByRole('button', { name: 'Gửi người tạo xác nhận' }).click();
  await expect(page.getByText('Tổng trọng số hiện là 0%, phải bằng 100%.').or(page.getByText('Bộ tiêu chí gồm 1 đến 20 tiêu chí.'))).toBeVisible();

  await detail.getByRole('button', { name: 'Thêm tiêu chí' }).click();
  await detail.getByLabel('Tên tiêu chí').fill('Kiểm thử API');
  await detail.getByRole('combobox', { name: 'Nhóm' }).click();
  await page.getByRole('option', { name: 'Kỹ năng chuyên môn' }).click();
  await detail.getByLabel('Mức yêu cầu').fill('Tối thiểu 1 năm');
  await detail.getByLabel('Trọng số').fill('100');
  await detail.getByRole('button', { name: 'Lưu tiêu chí' }).click();
  await expect(page.getByText('Đã lưu tiêu chí.')).toBeVisible();
  await detail.getByRole('button', { name: 'Gửi người tạo xác nhận' }).click();
  await expect(page.getByRole('row', { name: /Kiểm thử viên.*Chờ người tạo xác nhận/ })).toBeVisible();

  // Người tạo xác nhận: nhu cầu sang Chờ duyệt, chưa phải Đã duyệt.
  page = await signIn(browser, ACCOUNTS.manager);
  await page.goto('/tuyen-dung/vi-tri');
  await page.getByRole('row', { name: /Kiểm thử viên.*Chờ người tạo xác nhận/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Xác nhận', exact: true }).click();
  const waiting = page.getByRole('row', { name: /Kiểm thử viên/ });
  await expect(waiting).not.toContainText('xác nhận');
  await expect(waiting).toContainText('Chờ duyệt');

  // Ban giám đốc duyệt theo quy trình mặc định (HR hoặc Ban giám đốc).
  page = await signIn(browser, ACCOUNTS.board);
  await page.goto('/tuyen-dung/vi-tri');
  await page.getByRole('row', { name: /Kiểm thử viên.*Chờ duyệt/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Duyệt', exact: true }).click();
  await expect(page.getByText('Đã duyệt yêu cầu tuyển dụng.')).toBeVisible();
});

// AI làm rõ JD chỉ là gợi ý (chốt 23/12/2026): HR tick từng dòng, phần không tick giữ bản nháp, rồi vẫn sửa tay trước khi lưu.
// Máy e2e không cấu hình AI nên trả lời của API làm rõ được giả lập; phần AI thật đã thử bằng back-end/scripts/try-jd.ts.
test('HR chọn từng dòng AI gợi ý, sửa tay rồi lưu JD', async ({ browser }) => {
  test.setTimeout(120_000);
  const summary = `Cần kiểm thử viên cho AI gợi ý JD ${Date.now()}`;
  let page = await signIn(browser, ACCOUNTS.manager);
  await page.goto('/tuyen-dung/vi-tri');
  await page.getByRole('button', { name: 'Tạo yêu cầu tuyển dụng' }).click();
  const create = page.getByRole('dialog');
  await create.getByRole('combobox', { name: /^Phòng ban/ }).click();
  await page.getByRole('option', { name: 'Kỹ thuật', exact: true }).click();
  await create.getByRole('combobox', { name: /^Chức danh/ }).click();
  await page.getByRole('option', { name: 'Kiểm thử viên', exact: true }).click();
  await create.getByLabel(/^Hạn cần người/).fill(workday(30));
  await create.getByLabel(/^Yêu cầu tóm tắt/).fill(summary);
  await create.getByLabel(/^Mô tả công việc/).fill('Kiểm thử phần mềm.');
  await create.getByLabel(/^Yêu cầu ứng viên/).fill('Giỏi tiếng Anh. Có kinh nghiệm.');
  await create.getByLabel(/^Quyền lợi/).fill('Thưởng dự án.');
  await create.getByRole('button', { name: 'Gửi' }).click();
  await expect(page.getByRole('row', { name: new RegExp(summary) })).toBeVisible();

  page = await signIn(browser, ACCOUNTS.hr);
  await page.route('**/rec/requests/*/clarify-jd', (route) =>
    route.fulfill({
      json: {
        description: '- Viết và chạy kịch bản kiểm thử phần mềm\n- Báo lỗi cho lập trình viên',
        requirements: '- Giỏi tiếng Anh\n- Có kinh nghiệm kiểm thử',
        benefits: '',
        issues: ['"Giỏi tiếng Anh" ở mức nào?'],
      },
    }),
  );
  await page.goto('/tuyen-dung/vi-tri');
  await page.getByRole('row', { name: new RegExp(summary) }).click();
  const detail = page.getByRole('dialog');
  await detail.getByRole('button', { name: 'Làm rõ bằng AI' }).click();
  await expect(detail.getByText('"Giỏi tiếng Anh" ở mức nào?')).toBeVisible();
  await expect(detail.getByText('(giống bản nháp)')).toHaveCount(1);
  await detail.getByRole('checkbox', { name: '- Báo lỗi cho lập trình viên' }).click();
  await detail.getByRole('checkbox', { name: '- Giỏi tiếng Anh' }).click();
  await detail.getByRole('checkbox', { name: '- Có kinh nghiệm kiểm thử' }).click();
  await detail.getByRole('button', { name: 'Dùng các dòng đã chọn' }).click();

  const description = detail.getByRole('textbox', { name: 'Mô tả công việc', exact: true });
  const requirements = detail.getByRole('textbox', { name: 'Yêu cầu ứng viên', exact: true });
  await expect(description).toHaveValue('- Viết và chạy kịch bản kiểm thử phần mềm');
  await expect(requirements).toHaveValue('Giỏi tiếng Anh. Có kinh nghiệm.');
  await expect(detail.getByRole('textbox', { name: 'Quyền lợi', exact: true })).toHaveValue('Thưởng dự án.');
  await requirements.fill('- Tiếng Anh đọc hiểu tài liệu\n- Tối thiểu 1 năm kiểm thử phần mềm');
  await detail.getByRole('button', { name: 'Lưu JD' }).click();
  await expect(page.getByText('Đã lưu JD.')).toBeVisible();
});
