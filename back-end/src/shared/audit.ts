import type { Actor } from './actor.ts';
import { nowStr } from './clock.ts';
import { db } from './db.ts';
import { auditLogs } from './schema.ts';

type AuditActor = Pick<Actor, 'id' | 'name' | 'ip'>;

export async function audit(
  actor: AuditActor,
  action: string,
  objectType: string,
  objectId?: number | string | null,
  oldValue?: unknown,
  newValue?: unknown,
) {
  await db()
    .insert(auditLogs)
    .values({
      at: nowStr(),
      actorId: actor.id,
      actorName: actor.name,
      ip: actor.ip,
      action,
      objectType,
      objectId: objectId === undefined || objectId === null ? null : String(objectId),
      oldValue: oldValue ?? null,
      newValue: newValue ?? null,
    });
}
