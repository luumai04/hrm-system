import { z } from 'zod';
import { controller, idParam, parse } from '../../../shared/http.ts';
import type { DeviceService } from '../services/device.service.ts';

const MAX_PUNCHES = 1000;
const nameSchema = z.object({ name: z.string().trim().min(1, 'Vui lòng đặt tên thiết bị.').max(100) });
const punchesSchema = z.object({
  punches: z
    .array(z.object({ employeeCode: z.string().min(1).max(30), time: z.string().min(16).max(25), deviceCode: z.string().max(50).nullish() }))
    .min(1, 'Không có lượt chấm nào.')
    .max(MAX_PUNCHES, `Mỗi lần gửi tối đa ${MAX_PUNCHES} lượt chấm.`),
});

// Admin quản lý khóa API; máy chấm công / phần mềm bên thứ 3 gửi lượt chấm bằng khóa (không có phiên đăng nhập).
export function createDeviceController({ devices }: { devices: DeviceService }) {
  return controller({
    async listKeys(_req, res) {
      res.json(await devices.listKeys());
    },
    async createKey(req, res) {
      res.status(201).json(await devices.createKey(req.user, parse(nameSchema, req.body).name));
    },
    async revokeKey(req, res) {
      res.json(await devices.revokeKey(req.user, idParam(req)));
    },
    async receivePunches(req, res) {
      const header = req.get('authorization') ?? '';
      const key = header.startsWith('Bearer ') ? header.slice(7).trim() : req.get('x-api-key');
      res.json(await devices.receive(key, parse(punchesSchema, req.body).punches));
    },
  });
}

export type DeviceController = ReturnType<typeof createDeviceController>;
