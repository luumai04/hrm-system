import { AsyncLocalStorage } from 'node:async_hooks';
import { fileURLToPath } from 'node:url';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';

export type Database = PgDatabase<PgQueryResultHKT>;

const migrationsFolder = fileURLToPath(new URL('../../drizzle', import.meta.url));
const currentTx = new AsyncLocalStorage<{ database: Database; committed: (() => void)[] }>();

let root: Database;
let closeClient: () => Promise<unknown>;

// Adapter: nghiệp vụ chỉ thấy Drizzle, không biết đang chạy trên server PostgreSQL hay PGlite.
// "pglite://thư-mục" (bỏ trống là trong bộ nhớ) dùng cho test và khi máy chưa cài PostgreSQL.
export async function openDb(url: string) {
  if (url.startsWith('pglite://')) {
    const { PGlite } = await import('@electric-sql/pglite');
    const { vector } = await import('@electric-sql/pglite-pgvector');
    const { drizzle } = await import('drizzle-orm/pglite');
    const { migrate } = await import('drizzle-orm/pglite/migrator');
    const client = new PGlite({ dataDir: url.slice('pglite://'.length) || undefined, extensions: { vector } });
    const database = drizzle(client);
    await migrate(database, { migrationsFolder });
    root = database;
    closeClient = () => client.close();
    return;
  }
  const { Pool } = await import('pg');
  const { drizzle } = await import('drizzle-orm/node-postgres');
  const { migrate } = await import('drizzle-orm/node-postgres/migrator');
  const pool = new Pool({ connectionString: url });
  const database = drizzle(pool);
  await migrate(database, { migrationsFolder });
  root = database;
  closeClient = () => pool.end();
}

export const closeDb = () => closeClient();

// Repo luôn gọi db(): đang trong tx() thì tự chạy trên transaction đó.
export const db = (): Database => currentTx.getStore()?.database ?? root;

// Lồng nhau dùng chung một transaction, lỗi ở đâu cũng rollback toàn bộ.
export async function tx<T>(fn: () => Promise<T>): Promise<T> {
  if (currentTx.getStore()) return fn();
  const committed: (() => void)[] = [];
  const result = await root.transaction((transaction) => currentTx.run({ database: transaction as unknown as Database, committed }, fn));
  for (const run of committed) run();
  return result;
}

// Việc không rollback được (gửi email) chờ transaction đang chạy commit xong mới làm; ngoài transaction thì làm ngay.
export function afterCommit(run: () => void) {
  const store = currentTx.getStore();
  if (store) store.committed.push(run);
  else run();
}

export const first = async <T>(query: PromiseLike<T[]>): Promise<T | undefined> => (await query)[0];
