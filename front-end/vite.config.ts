import path from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // @form: schema form đơn từ dùng chung với back-end (chỉ phụ thuộc zod).
  resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src'), '@form': path.resolve(import.meta.dirname, '../back-end/src/shared/form/index.ts') } },
  test: { include: ['src/**/*.test.ts'] },
  // Bỏ qua file Playwright ghi ra khi chạy E2E, nếu không Vite tải lại trang liên tục.
  server: { fs: { allow: ['..'] }, proxy: { '/api': 'http://localhost:3000' }, watch: { ignored: ['**/e2e/results/**', '**/playwright-report/**'] } },
});
