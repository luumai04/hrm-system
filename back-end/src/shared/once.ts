import { nowStr } from './clock.ts';
import { db } from './db.ts';
import { alertLog } from './schema.ts';

// Trả true ở lần đầu gặp khóa; dùng để một cảnh báo chỉ gửi một lần dù job chạy mỗi ngày.
export async function firstTime(key: string) {
  const rows = await db().insert(alertLog).values({ key, at: nowStr() }).onConflictDoNothing().returning({ key: alertLog.key });
  return rows.length > 0;
}
