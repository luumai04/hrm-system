import path from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Dùng chung với back-end: @form là schema form đơn từ (chỉ phụ thuộc zod), @request-bases là bảng khai báo đơn gốc.
  resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src'), '@form': path.resolve(import.meta.dirname, '../back-end/src/shared/form/index.ts'), '@i18n/en': path.resolve(import.meta.dirname, '../back-end/src/shared/i18n/en/index.ts'), '@i18n': path.resolve(import.meta.dirname, '../back-end/src/shared/i18n/index.ts'), '@request-bases': path.resolve(import.meta.dirname, '../back-end/src/shared/request-bases.ts') } },
  test: { include: ['src/**/*.test.ts'] },
  // Bỏ qua file Playwright ghi ra khi chạy E2E, nếu không Vite tải lại trang liên tục.
  server: { fs: { allow: ['..'] }, proxy: { '/api': 'http://localhost:3000' }, watch: { ignored: ['**/e2e/results/**', '**/playwright-report/**'] } },
});
