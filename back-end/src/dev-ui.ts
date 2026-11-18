import { existsSync } from 'node:fs';
import type { Server } from 'node:http';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { RequestHandler } from 'express';

const frontEnd = fileURLToPath(new URL('../../front-end/', import.meta.url));

// Chỉ dùng khi phát triển (npm run dev): Vite chạy ngay trong Express nên giao diện và API chung một cổng,
// vẫn tự tải lại khi sửa file ở front-end. Production không dùng, Express phục vụ bản build trong front-end/dist.
export async function createDevUi(httpServer: Server): Promise<RequestHandler> {
  const entry = new URL('node_modules/vite/dist/node/index.js', pathToFileURL(frontEnd));
  if (!existsSync(fileURLToPath(entry))) {
    throw new Error('Chưa cài front-end. Chạy "npm install" trong thư mục front-end rồi chạy lại.');
  }
  const { createServer } = (await import(entry.href)) as {
    createServer(options: object): Promise<{ middlewares: RequestHandler }>;
  };
  // HMR đi qua chính http server này nên không cần mở thêm cổng.
  const vite = await createServer({
    root: frontEnd,
    appType: 'spa',
    server: { middlewareMode: true, hmr: { server: httpServer } },
  });
  return vite.middlewares;
}
