// Luồng Tester phần 1, chạy trên giao diện với AI thật (database hrm, server ở cổng 3000):
// Trưởng phòng KTCL tạo nhu cầu kèm JD nháp → HR làm rõ JD và gợi ý tiêu chí bằng AI → Trưởng phòng xác nhận → Ban giám đốc duyệt → HR mở vị trí.
// Chạy: node e2e/luong-tester/1-nhu-cau.ts (ở thư mục front-end). Ảnh lưu ở docs/luong-tester/anh.
import { chromium, expect, type Browser, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const BASE = 'http://localhost:3000';
const SHOTS = '../docs/luong-tester/anh';
const PASSWORD = 'Demo@123';
const HEAD = 'nam.doan@future.vn'; // Đoàn Tuấn Nam, Trưởng phòng Kiểm thử chất lượng
const HR = 'ha.le@future.vn';
const BOARD = 'tung.phan@future.vn';
const SUMMARY = 'Cần 3 kiểm thử viên (Manual, từ 4 năm) cho các sản phẩm ví điện tử và tích điểm khách hàng';
const AI_WAIT = 240_000;

const DRAFT = {
  description: [
    'Phân tích yêu cầu nghiệp vụ, chủ động phát hiện các tình huống ngoại lệ, rủi ro và đề xuất làm rõ yêu cầu.',
    'Xây dựng Test Plan, Test Strategy và thiết kế Test Case đảm bảo độ bao phủ cao, bao gồm Negative Case và Edge Case.',
    'Thực hiện kiểm thử Functional, Integration, System, Regression, UAT, Usability và Compatibility.',
    'Quản lý, phân loại, theo dõi và xác minh lỗi; phân tích nguyên nhân gốc rễ và đề xuất giải pháp cải tiến.',
    'Phối hợp cùng PO, BA, Developer và các đơn vị liên quan trong suốt vòng đời phát triển phần mềm.',
    'Theo dõi chất lượng sản phẩm sau release, chủ động nhận diện và cảnh báo rủi ro vận hành.',
    'Lập kế hoạch, ước lượng effort, quản lý tiến độ kiểm thử và đề xuất cải tiến quy trình, công cụ.',
    'Hỗ trợ review tài liệu kiểm thử, hướng dẫn và mentoring các thành viên trong nhóm.',
  ].join('\n'),
  requirements: [
    'Tốt nghiệp Cao đẳng/Đại học chuyên ngành CNTT, Hệ thống thông tin hoặc các ngành liên quan.',
    'Có tối thiểu 4 năm kinh nghiệm kiểm thử phần mềm, đặc biệt là Manual Testing.',
    'Nắm vững SDLC, STLC và các mô hình Agile/Scrum, Waterfall.',
    'Thành thạo kỹ thuật thiết kế Test Case: Equivalence Partitioning, Boundary Value Analysis, Decision Table, State Transition.',
    'Có kinh nghiệm thực hiện đa dạng các loại kiểm thử: Functional, Integration, System, Regression, UAT, Usability, Compatibility.',
    'Có khả năng phân tích tài liệu BRD, SRS, User Story; xây dựng Test Plan, Test Strategy, Test Report và estimate effort.',
    'Thành thạo các công cụ quản lý lỗi và test case như Jira, TestRail.',
    'Có kiến thức về kiểm thử API (Postman/Bruno), SQL, đọc log và sử dụng DevTools để phân tích lỗi.',
    'Tư duy logic, phản biện tốt, chủ động giải quyết vấn đề và phân tích nguyên nhân gốc rễ.',
    'Có kỹ năng lập kế hoạch, quản lý thời gian, giao tiếp và phối hợp đa phòng ban hiệu quả.',
    'Có khả năng làm việc độc lập, làm việc nhóm và thích ứng với môi trường có áp lực.',
    'Có kinh nghiệm trong lĩnh vực Ngân hàng, Fintech, Loyalty, Gamification hoặc ứng dụng di động quy mô lớn.',
    'Ưu tiên: sở hữu chứng chỉ ISTQB Foundation Level trở lên.',
    'Ưu tiên: có kinh nghiệm mentoring, hướng dẫn thành viên mới.',
  ].join('\n'),
  benefits: [
    'Thu nhập 14–18 tháng lương/năm (gross), tương xứng năng lực và kinh nghiệm.',
    'Bảo hiểm sức khỏe sau khi ký hợp đồng chính thức, BHXH theo quy định.',
    'Làm việc thứ 2 đến thứ 6, 08:30–17:30 tại Văn phòng Future, Hà Nội.',
    'Thưởng các dịp lễ 30/4, 2/9, Tết Dương lịch, Tết Âm lịch và theo chính sách công ty.',
    'Phụ cấp ăn trưa và gửi xe hằng tháng.',
    'Teambuilding hàng quý, du lịch công ty hằng năm.',
  ].join('\n'),
};

mkdirSync(SHOTS, { recursive: true });
let n = 0;
const shot = (page: Page, name: string) => page.screenshot({ path: `${SHOTS}/${String(++n).padStart(2, '0')}-${name}.png`, fullPage: true });

async function signIn(browser: Browser, email: string) {
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  await page.goto(`${BASE}/dang-nhap`);
  await page.getByLabel('Email công ty').fill(email);
  await page.getByLabel('Mật khẩu').fill(PASSWORD);
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
  await expect(page).not.toHaveURL(/dang-nhap/);
  await page.goto(`${BASE}/tuyen-dung/vi-tri`);
  // Chờ bảng nhu cầu tải xong rồi mới đếm dòng.
  await page.getByRole("row", { name: new RegExp(SUMMARY.slice(0, 19)) }).first().waitFor({ timeout: 15_000 }).catch(() => {});
  return page;
}
const row = (page: Page) => page.getByRole('row', { name: new RegExp(SUMMARY.slice(0, 19)) });
const step = (text: string) => console.log(`[${new Date().toLocaleTimeString('vi-VN')}] ${text}`);

const browser = await chromium.launch();
try {
  // 1. Trưởng phòng tạo nhu cầu kèm JD nháp.
  let page = await signIn(browser, HEAD);
  if (!(await row(page).count())) {
    step('Trưởng phòng KTCL tạo yêu cầu tuyển dụng');
    await page.getByRole('button', { name: 'Tạo yêu cầu tuyển dụng' }).click();
    const create = page.getByRole('dialog');
    await create.getByRole('combobox', { name: /^Phòng ban/ }).click();
    await page.getByRole('option', { name: 'Kiểm thử chất lượng', exact: true }).click();
    await create.getByRole('combobox', { name: /^Chức danh/ }).click();
    await page.getByRole('option', { name: 'Kiểm thử viên', exact: true }).click();
    await create.getByLabel(/^Số lượng/).fill('3');
    await create.getByLabel(/^Hạn cần người/).fill('2027-02-26');
    await create.getByLabel(/^Yêu cầu tóm tắt/).fill(SUMMARY);
    await create.getByLabel(/^Mô tả công việc/).fill(DRAFT.description);
    await create.getByLabel(/^Yêu cầu ứng viên/).fill(DRAFT.requirements);
    await create.getByLabel(/^Quyền lợi/).fill(DRAFT.benefits);
    await shot(page, 'truong-phong-tao-nhu-cau');
    await create.getByRole('button', { name: 'Gửi' }).click();
    await expect(row(page)).toContainText('Chờ HR soạn JD');
    await shot(page, 'nhu-cau-cho-hr');
  }

  // 2. HR làm rõ JD bằng AI, dùng các dòng AI viết lại, rồi gợi ý tiêu chí từ JD đã lưu.
  page = await signIn(browser, HR);
  if (await row(page).filter({ hasText: 'Chờ HR soạn JD' }).count()) {
    await row(page).click();
    const detail = page.getByRole('dialog');
    step('HR bấm Làm rõ bằng AI');
    await detail.getByRole('button', { name: 'Làm rõ bằng AI' }).click();
    await expect(detail.getByText('Bản AI làm rõ (chưa lưu)')).toBeVisible({ timeout: AI_WAIT });
    await shot(page, 'ai-lam-ro-jd');
    console.log('Câu hỏi AI nêu:', await detail.locator('ul.list-disc li').allInnerTexts());
    await detail.getByRole('button', { name: 'Dùng các dòng đã chọn' }).click();
    await detail.getByRole('button', { name: 'Lưu JD' }).click();
    await expect(page.getByText('Đã lưu JD.')).toBeVisible();

    step('HR bấm Gợi ý từ JD');
    await detail.getByRole('button', { name: 'Gợi ý từ JD' }).click();
    const suggest = page.getByRole('dialog', { name: 'Gợi ý tiêu chí từ JD' });
    await expect(suggest).toBeVisible({ timeout: AI_WAIT });
    await shot(page, 'ai-goi-y-tieu-chi');
    console.log('Tiêu chí AI gợi ý:\n' + (await suggest.locator('li').allInnerTexts()).map((t) => '  - ' + t.replace(/\s+/g, ' ')).join('\n'));
    await suggest.getByRole('button', { name: 'Thêm vào bộ tiêu chí' }).click();
    const total = await detail.getByRole('heading', { name: /Tiêu chí và trọng số/ }).innerText();
    console.log(total);
    if (!/tổng 100%/.test(total)) throw new Error(`Tổng trọng số AI gợi ý không bằng 100% (${total}); dừng để chỉnh tay.`);
    await detail.getByRole('button', { name: 'Lưu tiêu chí' }).click();
    await expect(page.getByText('Đã lưu tiêu chí.')).toBeVisible();
    await shot(page, 'hr-luu-jd-tieu-chi');
    await detail.getByRole('button', { name: 'Gửi người tạo xác nhận' }).click();
    await expect(row(page)).toContainText('Chờ người tạo xác nhận');
  }

  // 3. Trưởng phòng xác nhận JD và tiêu chí.
  page = await signIn(browser, HEAD);
  if (await row(page).filter({ hasText: 'Chờ người tạo xác nhận' }).count()) {
    step('Trưởng phòng xác nhận');
    await row(page).click();
    await shot(page, 'truong-phong-xac-nhan');
    await page.getByRole('dialog').getByRole('button', { name: 'Xác nhận', exact: true }).click();
    await expect(row(page)).toContainText('Chờ duyệt');
  }

  // 4. Ban giám đốc duyệt.
  page = await signIn(browser, BOARD);
  if (await row(page).filter({ hasText: 'Chờ duyệt' }).count()) {
    step('Ban giám đốc duyệt');
    await row(page).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Duyệt', exact: true }).click();
    await expect(page.getByText('Đã duyệt yêu cầu tuyển dụng.')).toBeVisible();
  }

  // 5. HR mở vị trí từ nhu cầu rồi Mở tuyển.
  page = await signIn(browser, HR);
  const waiting = row(page).getByRole('button', { name: 'Mở vị trí' });
  if (await waiting.count()) {
    step('HR mở vị trí');
    await waiting.click();
    const form = page.getByRole('dialog', { name: 'Mở vị trí tuyển dụng' });
    await form.getByLabel(/^Tiêu đề/).fill('Kiểm thử viên phần mềm (Manual Tester)');
    await form.getByRole('combobox', { name: /^Người phụ trách/ }).click();
    await page.getByRole('option', { name: /Lê Thu Hà/ }).click();
    await form.getByLabel(/^Hạn nhận hồ sơ/).fill('2027-01-29');
    await form.getByLabel(/^Nơi làm việc/).fill('Văn phòng Future, Hà Nội');
    await form.getByLabel(/^Mức lương từ/).fill('18000000');
    await form.getByLabel(/^Mức lương đến/).fill('28000000');
    await form.getByLabel(/^Kinh nghiệm yêu cầu/).fill('Tối thiểu 4 năm');
    await form.getByRole('combobox', { name: /^Trình độ tối thiểu/ }).click();
    await page.getByRole('option', { name: 'Cao đẳng', exact: true }).click();
    await shot(page, 'hr-mo-vi-tri');
    await form.getByRole('button', { name: /Lưu|Tạo|Mở/ }).last().click();
    await expect(page).toHaveURL(/tuyen-dung\/vi-tri\/\d+/);
    await page.getByRole('button', { name: 'Mở tuyển' }).first().click();
    await expect(page.getByRole('button', { name: 'Thêm ứng viên' })).toBeVisible();
    await shot(page, 'vi-tri-dang-tuyen');
    console.log('Vị trí:', page.url());
  }
  step('Xong phần 1');
} catch (e) {
  await browser.contexts().at(-1)?.pages()[0]?.screenshot({ path: `${SHOTS}/loi.png`, fullPage: true });
  throw e;
} finally {
  await browser.close();
}
