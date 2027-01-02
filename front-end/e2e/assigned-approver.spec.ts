import { expect, test } from '@playwright/test';
import { ACCOUNTS, login, workday } from './helpers';

// Người duyệt không quản lý người gửi (chốt 02/01/2027): thấy đơn để duyệt và xem lại được sau khi duyệt.
test('người được chỉ định trong quy trình duyệt đơn nghỉ của người ngoài phạm vi, duyệt xong vẫn xem lại được', async ({ browser }) => {
  test.setTimeout(90_000);
  const day = workday(20);

  const approver = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  await login(approver, ACCOUNTS.employee2);
  const approverId = (await (await approver.request.get('/api/auth/me')).json()).employeeId as number;

  const hr = await (await browser.newContext()).newPage();
  await login(hr, ACCOUNTS.hr);
  const types = (await (await hr.request.get('/api/lvo/types')).json()) as { id: number; code: string }[];
  const typeId = types.find((t) => t.code === 'KL')!.id;
  const path = `/api/lvo/types/${typeId}/workflow`;
  const saved = await hr.request.put(path, { data: { levels: [{ mode: 'ANY', approvers: [{ kind: 'EMPLOYEE', employeeId: approverId }] }] } });
  expect(saved.ok()).toBe(true);

  const employee = await (await browser.newContext()).newPage();
  await login(employee, ACCOUNTS.employee);
  await employee.goto('/don-tu');
  await employee.getByRole('button', { name: /Tạo đơn từ/ }).click();
  const dialog = employee.getByRole('dialog');
  await dialog.getByLabel('Loại đơn').click();
  await expect(employee.getByRole('option', { name: 'Nghỉ thai sản' })).toBeVisible();
  await employee.getByRole('option', { name: 'Nghỉ không lương' }).click();
  await dialog.getByLabel('Từ ngày').fill(day);
  await dialog.getByLabel('Đến ngày').fill(day);
  await dialog.getByLabel('Lý do').fill('Về quê có việc');
  await dialog.getByRole('button', { name: 'Gửi đơn' }).click();
  await expect(employee.locator('[data-sonner-toast]').getByText('Đã gửi đơn')).toBeVisible();

  const row = new RegExp(`Nguyễn Minh Anh, ${day.split('-').reverse().join('/')}`);
  await approver.goto('/don-tu?xem=can-duyet');
  await approver.getByText(row).click();
  await expect(approver.getByText('Về quê có việc')).toBeVisible();
  await approver.screenshot({ path: 'e2e/results/assigned-approver.png' });
  await approver.getByRole('button', { name: 'Duyệt', exact: true }).click();
  await expect(approver.locator('[data-sonner-toast]').getByText('Đã duyệt đơn.')).toBeVisible();

  await approver.setViewportSize({ width: 390, height: 844 });
  await approver.goto('/don-tu?xem=tat-ca');
  await approver.getByText(row).click();
  await expect(approver.getByText('Về quê có việc')).toBeVisible();
  await approver.screenshot({ path: 'e2e/results/assigned-approver-390.png' });
});
