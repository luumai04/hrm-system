// Dựng môi trường riêng cho E2E: database PGlite mới tinh trong thư mục tạm, nạp dữ liệu mẫu rồi chạy giao diện + API chung một cổng.
// Ghi đè .env bằng giá trị rỗng để test không bao giờ chạm S3, SMTP hay database dev.
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const backEnd = fileURLToPath(new URL('../../back-end/', import.meta.url));
const dataDir = join(backEnd, 'data', 'e2e');
rmSync(dataDir, { recursive: true, force: true });
mkdirSync(dataDir, { recursive: true });

const env = {
  ...process.env,
  PORT: '3100',
  DATABASE_URL: `pglite://${join(dataDir, 'pglite')}`,
  STORAGE_DIR: join(dataDir, 'storage'),
  S3_BUCKET: '',
  S3_ENDPOINT: '',
  SMTP_HOST: '',
};

const seed = spawnSync(process.execPath, ['src/seed-demo.ts'], { cwd: backEnd, env, stdio: 'inherit' });
if (seed.status !== 0) process.exit(seed.status ?? 1);

const server = spawn(process.execPath, ['src/server.ts', '--ui'], { cwd: backEnd, env, stdio: 'inherit' });
server.on('exit', (code) => process.exit(code ?? 0));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.kill());
