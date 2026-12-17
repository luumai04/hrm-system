import { defineConfig, devices } from '@playwright/test';

const PORT = 3100;

// Chạy: npm run e2e (cần cài trình duyệt một lần: npx playwright install chromium).
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 30_000,
  expect: { timeout: 8_000 },
  reporter: [['list'], ['html', { open: 'never' }]],
  outputDir: 'e2e/results',
  use: {
    baseURL: `http://localhost:${PORT}`,
    locale: 'vi-VN',
    timezoneId: 'Asia/Ho_Chi_Minh',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  // Chấm công là việc nhân viên làm trên điện thoại nên chạy thêm ở màn hình 390px.
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', testMatch: /punch\.spec\.ts/, use: { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } } },
  ],
  webServer: {
    command: 'node e2e/start-server.mjs',
    url: `http://localhost:${PORT}/api/health`,
    timeout: 180_000,
    // E2E_REUSE=1 dùng lại server đang chạy ở cổng 3100 cho nhanh khi sửa test; dữ liệu đã bị test trước thay đổi nên chạy chính thức thì để mặc định.
    reuseExistingServer: Boolean(process.env.E2E_REUSE),
    stdout: 'ignore',
    stderr: 'pipe',
  },
});
