import { sql } from 'drizzle-orm';
import { db } from './db.ts';
import { sequences } from './schema.ts';

// Số tăng dần không cấp lại, dùng cho mã nhân viên và mã đơn.
export async function nextSeq(name: string) {
  const [row] = await db()
    .insert(sequences)
    .values({ name, value: 1 })
    .onConflictDoUpdate({ target: sequences.name, set: { value: sql`${sequences.value} + 1` } })
    .returning({ value: sequences.value });
  return row.value;
}

export const requestCode = async (prefix: string) => `${prefix}${String(await nextSeq(`code.${prefix}`)).padStart(6, '0')}`;
