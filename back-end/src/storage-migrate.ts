import 'dotenv/config';
import { S3_FILE_TYPES } from './container.ts';
import { createS3Store } from './shared/adapters/object-store.ts';
import { closeDb, openDb } from './shared/db.ts';
import { configureObjectStore, moveToObjectStore } from './shared/files.ts';

// Chuyển CV, hợp đồng, ảnh chấm công đã lưu trên ổ đĩa lên S3 sau khi cấu hình .env. Chạy lại an toàn: file đã lên S3 thì bỏ qua.
await openDb(process.env.DATABASE_URL || 'pglite://data/pglite');
configureObjectStore(createS3Store(process.env), S3_FILE_TYPES);
const { moved, missing } = await moveToObjectStore();
console.log(`Đã chuyển ${moved} file lên S3. Bản trên ổ đĩa (STORAGE_DIR) vẫn giữ, xóa tay sau khi kiểm tra.`);
if (missing.length) console.log(`Không tìm thấy trên ổ đĩa ${missing.length} file (id: ${missing.join(', ')}).`);
await closeDb();
