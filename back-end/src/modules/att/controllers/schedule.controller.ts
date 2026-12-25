import { z } from 'zod';
import { controller, dateStr, id, optionalId, parse, queryOf, reason } from '../../../shared/http.ts';
import type { ScheduleService } from '../services/schedule.service.ts';
import { rangeFrom } from './range.ts';

const cellSchema = z.object({ employeeId: id, date: dateStr, dayTemplateId: optionalId, shiftIds: z.array(id).optional() });

const bulkSchema = z.object({
  scheduleTemplateId: optionalId,
  dayTemplateId: optionalId,
  weekdays: z.array(z.number().int().min(1).max(7)).default([]),
  employeeIds: z.array(id).default([]),
  departmentIds: z.array(id).default([]),
  from: dateStr,
  to: dateStr,
  onConflict: z.enum(['OVERWRITE', 'SKIP']).default('SKIP'),
  commit: z.boolean().default(false),
});

const punchModeSchema = z.object({ employeeId: id, date: dateStr, online: z.boolean() });
const punchModeBulkSchema = z.object({
  from: dateStr,
  to: dateStr,
  weekdays: z.array(z.number().int().min(1).max(7)).default([]),
  employeeIds: z.array(id).default([]),
  departmentIds: z.array(id).default([]),
  online: z.boolean(),
});

const publishSchema = z.object({ from: dateStr, to: dateStr, employeeIds: z.array(id).default([]), departmentId: optionalId });

// Ma trận phân ca: gán ca, phân hàng loạt, xuất bản, sửa ngày đã xuất bản.
export function createScheduleController({ scheduleService }: { scheduleService: ScheduleService }) {
  return controller({
    async matrix(req, res) {
      const q = queryOf(req);
      res.json(await scheduleService.matrix(req.user, { ...rangeFrom(q), departmentId: Number(q.departmentId) || undefined }));
    },
    async setCell(req, res) {
      await scheduleService.setCell(req.user, parse(cellSchema, req.body));
      res.json({ ok: true });
    },
    async bulkAssign(req, res) {
      const { commit, ...input } = parse(bulkSchema, req.body);
      res.json(await scheduleService.bulkAssign(req.user, input, commit));
    },
    async setPunchMode(req, res) {
      await scheduleService.setPunchMode(req.user, parse(punchModeSchema, req.body));
      res.json({ ok: true });
    },
    async bulkPunchMode(req, res) {
      res.json(await scheduleService.bulkPunchMode(req.user, parse(punchModeBulkSchema, req.body)));
    },
    async publish(req, res) {
      res.json(await scheduleService.publish(req.user, parse(publishSchema, req.body)));
    },
    async editDay(req, res) {
      await scheduleService.editDay(req.user, parse(cellSchema.extend({ reason }), req.body));
      res.json({ ok: true });
    },
  });
}

export type ScheduleController = ReturnType<typeof createScheduleController>;
