import { createHash, randomBytes } from 'node:crypto';
import type { Actor } from '../../../shared/actor.ts';
import { audit } from '../../../shared/audit.ts';
import { fail, notFound } from '../../../shared/errors.ts';
import * as repo from '../models/device.repo.ts';
import type { PunchService } from './punch.service.ts';

const hash = (key: string) => createHash('sha256').update(key).digest('hex');

export type DeviceService = ReturnType<typeof createDeviceService>;

// Chế độ máy chấm công (chủ dự án chốt 18/11/2026): ngoài File Import, máy hoặc phần mềm bên thứ 3 đẩy lượt chấm qua API bằng khóa do Admin tạo.
export function createDeviceService({ punchService }: { punchService: PunchService }) {
  async function createKey(actor: Actor, name: string) {
    const key = `hrm_${randomBytes(24).toString('base64url')}`;
    const id = await repo.insertKey({ name, prefix: key.slice(0, 10), keyHash: hash(key), createdBy: actor.name });
    await audit(actor, 'Tạo khóa API thiết bị chấm công', 'att.device', id, null, { name });
    // Khóa chỉ trả về một lần; database chỉ giữ mã băm.
    return { key, device: await repo.findKey(id) };
  }

  async function revokeKey(actor: Actor, id: number) {
    const row = (await repo.findKey(id)) ?? notFound('Khóa API');
    if (row.status === 'REVOKED') fail('VALIDATION', 'Khóa này đã bị thu hồi.');
    await repo.revoke(id);
    await audit(actor, 'Thu hồi khóa API thiết bị chấm công', 'att.device', id, row.status, { status: 'REVOKED' });
    return repo.findKey(id);
  }

  async function receive(key: string | undefined, punches: { employeeCode: string; time: string; deviceCode?: string | null }[]) {
    const row = key ? await repo.findByHash(hash(key)) : undefined;
    if (!row || row.status !== 'ACTIVE') fail('UNAUTHENTICATED', 'Khóa API không đúng hoặc đã bị thu hồi.', 401);
    await repo.touch(row.id);
    return punchService.receiveFromDevice(row.name, punches);
  }

  return { listKeys: repo.listKeys, createKey, revokeKey, receive };
}
