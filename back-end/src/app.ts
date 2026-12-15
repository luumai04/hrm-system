import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import cookieParser from 'cookie-parser';
import express, { type RequestHandler } from 'express';
import type { Container } from './container.ts';
import { session } from './modules/core/index.ts';
import { errorHandler, notFoundApi } from './shared/http.ts';

const frontEndDist = fileURLToPath(new URL('../../front-end/dist', import.meta.url));

// frontEnd: khi phát triển là Vite chạy trong Express (dev-ui.ts); bỏ trống thì phục vụ bản build trong front-end/dist.
export function createApp({ modules }: Container, frontEnd?: RequestHandler) {
  const app = express();
  app.use(express.json({ limit: '2mb' }));
  app.use(cookieParser());

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.use('/api', session);
  app.use('/api/auth', modules.core.authRouter);
  // REC-06: trang ứng viên trả lời thư mời nhận việc, không đăng nhập.
  app.use('/api/public', modules.rec.publicRouter);
  // Máy chấm công / phần mềm bên thứ 3 đẩy lượt chấm bằng khóa API.
  app.use('/api/device', modules.att.deviceRouter);
  app.use('/api', modules.att.router);
  app.use('/api', modules.lvo.router);
  app.use('/api', modules.rec.router);
  app.use('/api', modules.aie.router);
  app.use('/api', modules.home.router);
  app.use('/api', modules.agt.router);
  app.use('/api', modules.core.router);
  app.use('/api', notFoundApi);

  // Monolith: chỉ một process, một cổng; Express phục vụ luôn giao diện.
  if (frontEnd) {
    app.use(frontEnd);
  } else if (existsSync(frontEndDist)) {
    app.use(express.static(frontEndDist));
    app.get('/{*path}', (_req, res) => {
      res.sendFile('index.html', { root: frontEndDist });
    });
  }

  app.use(errorHandler);
  return app;
}
