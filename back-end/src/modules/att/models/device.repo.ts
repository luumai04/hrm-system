import { desc, eq } from 'drizzle-orm';
import { nowStr } from '../../../shared/clock.ts';
import { db, first } from '../../../shared/db.ts';
import { attDeviceKeys } from './schema.ts';

// Không bao giờ trả mã băm ra ngoài.
const PUBLIC = {
  id: attDeviceKeys.id,
  name: attDeviceKeys.name,
  prefix: attDeviceKeys.prefix,
  status: attDeviceKeys.status,
  createdBy: attDeviceKeys.createdBy,
  createdAt: attDeviceKeys.createdAt,
  lastUsedAt: attDeviceKeys.lastUsedAt,
  revokedAt: attDeviceKeys.revokedAt,
};

export const listKeys = () => db().select(PUBLIC).from(attDeviceKeys).orderBy(desc(attDeviceKeys.id));
export const findKey = (id: number) => first(db().select(PUBLIC).from(attDeviceKeys).where(eq(attDeviceKeys.id, id)));
export const findByHash = (keyHash: string) => first(db().select().from(attDeviceKeys).where(eq(attDeviceKeys.keyHash, keyHash)));

export async function insertKey(values: { name: string; prefix: string; keyHash: string; createdBy: string }) {
  const [row] = await db().insert(attDeviceKeys).values({ ...values, createdAt: nowStr() }).returning({ id: attDeviceKeys.id });
  return row.id;
}

export const revoke = (id: number) => db().update(attDeviceKeys).set({ status: 'REVOKED', revokedAt: nowStr() }).where(eq(attDeviceKeys.id, id));
export const touch = (id: number) => db().update(attDeviceKeys).set({ lastUsedAt: nowStr() }).where(eq(attDeviceKeys.id, id));
