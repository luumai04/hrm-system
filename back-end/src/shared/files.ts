import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { and, asc, eq, inArray } from 'drizzle-orm';
import type { Response } from 'express';
import multer from 'multer';
import { t } from './i18n/index.ts';
import type { Actor } from './actor.ts';
import type { ObjectStore } from './adapters/object-store.ts';
import { nowStr } from './clock.ts';
import { db, first } from './db.ts';
import { fail, forbidden, notFound } from './errors.ts';
import { files } from './schema.ts';

export type UploadedFile = Express.Multer.File;
export interface FileRule {
  types: string[];
  maxMb: number;
  maxFiles?: number;
}

const storageDir = () => resolve(process.env.STORAGE_DIR || 'storage');

// Loại file lưu lên S3 khi đã cấu hình (quyết định của chủ dự án: CV, hợp đồng, ảnh chấm công); loại khác ở ổ đĩa.
let objectStore: ObjectStore | null = null;
let objectTypes: string[] = [];
export function configureObjectStore(store: ObjectStore | null, ownerTypes: string[]) {
  objectStore = store;
  objectTypes = ownerTypes;
}
const usesObjectStore = (ownerType: string) => Boolean(objectStore) && objectTypes.includes(ownerType);
// Key gom theo loại và tháng để dễ đặt vòng đời lưu trữ trên bucket.
const objectKey = (ownerType: string, name: string) => `${ownerType}/${nowStr().slice(0, 7)}/${randomUUID()}${extname(name)}`;

export const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024 } });

export const ATTACHMENT: FileRule = { types: ['image/jpeg', 'image/png', 'application/pdf'], maxMb: 5, maxFiles: 3 };

export function checkFiles(list: (UploadedFile | undefined)[], rule: FileRule, message?: string) {
  if (rule.maxFiles && list.length > rule.maxFiles) fail('FILE', t('Tối đa {maxFiles} file.', { maxFiles: rule.maxFiles }));
  for (const file of list) {
    if (!file) return fail('FILE', 'Vui lòng chọn tệp.');
    if (!rule.types.includes(file.mimetype) || file.size > rule.maxMb * 1024 * 1024) {
      fail('FILE', message ?? t('Tệp phải đúng định dạng cho phép và không quá {maxMb} MB.', { maxMb: rule.maxMb }));
    }
  }
}

// multer giải mã tên file theo latin1, tên tiếng Việt cần chuyển lại utf8.
const originalName = (file: UploadedFile) => Buffer.from(file.originalname, 'latin1').toString('utf8');

export async function saveFile(actor: Pick<Actor, 'id'>, file: UploadedFile, ownerType: string, ownerId: number | null) {
  const remote = usesObjectStore(ownerType);
  let stored = `${randomUUID()}${extname(file.originalname)}`;
  if (remote) {
    stored = objectKey(ownerType, file.originalname);
    await objectStore!.put(stored, file.buffer, file.mimetype);
  } else {
    mkdirSync(storageDir(), { recursive: true });
    writeFileSync(join(storageDir(), stored), file.buffer);
  }
  const [row] = await db()
    .insert(files)
    .values({
      ownerType,
      ownerId,
      name: originalName(file),
      mime: file.mimetype,
      size: file.size,
      path: stored,
      storage: remote ? ('S3' as const) : ('LOCAL' as const),
      createdBy: actor.id,
      createdAt: nowStr(),
    })
    .returning({ id: files.id });
  return row.id;
}

export const filesOf = (ownerType: string, ownerId: number) =>
  db()
    .select({ id: files.id, name: files.name, mime: files.mime, size: files.size, createdAt: files.createdAt })
    .from(files)
    .where(and(eq(files.ownerType, ownerType), eq(files.ownerId, ownerId)))
    .orderBy(asc(files.id));

export async function deleteFile(id: number) {
  const row = await first(db().select({ path: files.path, storage: files.storage }).from(files).where(eq(files.id, id)));
  if (!row) return;
  if (row.storage === 'S3') await objectStore?.remove(row.path);
  else rmSync(join(storageDir(), row.path), { force: true });
  await db().delete(files).where(eq(files.id, id));
}

type FileRow = typeof files.$inferSelect;

async function contentOf(row: FileRow) {
  if (row.storage === 'S3') {
    if (!objectStore) notFound('Kho lưu trữ S3 chưa cấu hình nên tệp');
    return objectStore!.get(row.path);
  }
  const path = join(storageDir(), row.path);
  if (!existsSync(path)) notFound('File');
  return readFileSync(path);
}

// Nội dung đọc qua read() để nơi gọi không cần biết file ở ổ đĩa hay trên S3.
export const readStoredFile = async (id: number) => {
  const row = await first(db().select().from(files).where(eq(files.id, id)));
  return row ? { ...row, read: () => contentOf(row) } : undefined;
};

type FileGuard = (actor: Actor, ownerId: number, fileId: number) => boolean | Promise<boolean>;

// Module đăng ký ai được đọc file của mình; loại không đăng ký thì ai đăng nhập cũng đọc được.
const guards: Record<string, FileGuard> = {};
export const guardFiles = (ownerType: string, guard: FileGuard) => {
  guards[ownerType] = guard;
};

export async function sendFile(actor: Actor, id: number, res: Response) {
  const row = (await readStoredFile(id)) ?? notFound('File');
  const guard = guards[row.ownerType];
  if (guard && !(await guard(actor, row.ownerId ?? 0, row.id))) forbidden();
  const content = await row.read();
  res.setHeader('Content-Type', row.mime);
  res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(row.name)}`);
  res.send(content);
}

// Chuyển file cũ của các loại dùng S3 từ ổ đĩa lên bucket; giữ bản trên ổ đĩa để người quản trị tự xóa sau khi kiểm tra.
export async function moveToObjectStore() {
  if (!objectStore) throw new Error('Chưa cấu hình S3 trong .env (S3_BUCKET...).');
  const rows = await db().select().from(files).where(and(inArray(files.ownerType, objectTypes), eq(files.storage, 'LOCAL')));
  let moved = 0;
  const missing: number[] = [];
  for (const row of rows) {
    const path = join(storageDir(), row.path);
    if (!existsSync(path)) {
      missing.push(row.id);
      continue;
    }
    const key = objectKey(row.ownerType, row.name);
    await objectStore.put(key, readFileSync(path), row.mime);
    await db().update(files).set({ storage: 'S3', path: key }).where(eq(files.id, row.id));
    moved += 1;
  }
  return { moved, missing };
}
