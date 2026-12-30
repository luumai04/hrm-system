import { z } from 'zod';
import { controller, idParam, pageOf, parse, queryOf } from '../../../shared/http.ts';
import { employeeIdOf } from '../../core/index.ts';
import type { PunchService } from '../services/punch.service.ts';
import type { TimesheetService } from '../services/timesheet.service.ts';
import { rangeFrom } from './range.ts';

// Chấm công gửi dạng multipart để kèm ảnh, nên tọa độ đến dưới dạng chuỗi.
const NO_POSITION = 'Không nhận được vị trí của thiết bị.';
const degrees = (limit: number) => z.coerce.number(NO_POSITION).min(-limit, NO_POSITION).max(limit, NO_POSITION);
const positionSchema = z.object({ lat: degrees(90), lng: degrees(180), accuracy: z.coerce.number(NO_POSITION).min(0, NO_POSITION) });

// Lượt chấm: chấm trên hệ thống, xem lượt chấm, chấm công hôm nay, nhập file.
export function createPunchController({ punchService, timesheet }: { punchService: PunchService; timesheet: TimesheetService }) {
  return controller({
    async punch(req, res) {
      res.status(201).json(await punchService.webPunch(req.user, req.ip ?? null, parse(positionSchema, req.body), req.file));
    },
    async list(req, res) {
      const q = queryOf(req);
      res.json(await punchService.list(req.user, { ...rangeFrom(q), ...pageOf(q, 50), employeeId: Number(q.employeeId) || undefined, departmentId: Number(q.departmentId) || undefined }));
    },
    async myToday(req, res) {
      employeeIdOf(req.user);
      res.json(await timesheet.myToday(req.user));
    },
    async todaySummary(req, res) {
      res.json(await timesheet.todaySummary(req.user));
    },

    async listImports(_req, res) {
      res.json(await punchService.listImports());
    },
    async previewImport(req, res) {
      res.status(201).json(await punchService.previewImport(req.user, req.file));
    },
    async confirmImport(req, res) {
      res.json(await punchService.confirmImport(req.user, idParam(req)));
    },
  });
}

export type PunchController = ReturnType<typeof createPunchController>;
