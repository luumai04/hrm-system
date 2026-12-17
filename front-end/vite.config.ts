import path from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },
  // Bỏ qua file Playwright ghi ra khi chạy E2E, nếu không Vite tải lại trang liên tục.
  server: { proxy: { '/api': 'http://localhost:3000' }, watch: { ignored: ['**/e2e/results/**', '**/playwright-report/**'] } },
});
