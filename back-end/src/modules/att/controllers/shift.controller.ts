import { z } from 'zod';
import { today } from '../../../shared/clock.ts';
import { controller, dateStr, id, idParam, optionalId, optionalText, parse, timeStr } from '../../../shared/http.ts';
import type { ScheduleService } from '../services/schedule.service.ts';
import type { ShiftService } from '../services/shift.service.ts';

const punchCount = z.coerce.number().int('Số lần chấm công là số nguyên.').min(0, 'Số lần chấm công mỗi ca từ 0 đến 4.').max(4, 'Số lần chấm công mỗi ca từ 0 đến 4.').default(1);

const shiftSchema = z.object({
  code: z.string().regex(/^[A-Za-z0-9]{1,10}$/, 'Mã ca gồm 1 đến 10 ký tự chữ hoặc số.'),
  name: z.string().trim().min(1, 'Vui lòng nhập tên ca.').max(50),
  startTime: timeStr,
  endTime: timeStr,
  breakStart: timeStr.nullish().or(z.literal('')).transform((v) => v || null),
  breakEnd: timeStr.nullish().or(z.literal('')).transform((v) => v || null),
  workValue: z.coerce.number().gt(0, 'Số công của ca phải lớn hơn 0.').max(1, 'Số công của ca tối đa là 1.'),
  flexMinutes: z.coerce.number().int().min(0).max(60),
  earlyWindow: z.coerce.number().int().min(0).max(240),
  lateWindow: z.coerce.number().int().min(0).max(240),
  checkInCount: punchCount,
  checkOutCount: punchCount,
  color: optionalText(20),
});

const statusSchema = z.object({ status: z.enum(['ACTIVE', 'INACTIVE']) });

const dayTemplateSchema = z.object({ name: z.string().trim().min(1, 'Vui lòng nhập tên mẫu.').max(100), shiftIds: z.array(id).min(1, 'Chọn ít nhất 1 ca.') });

const scheduleTemplateSchema = z.object({
  name: z.string().trim().min(1, 'Vui lòng nhập tên mẫu lịch làm việc.').max(100),
  kind: z.enum(['WEEK', 'CYCLE']),
  cycleDays: z.coerce.number().int().min(2).max(31).default(7),
  anchorDate: dateStr.default(() => today()),
  days: z.array(z.object({ dayIndex: z.number().int().min(1).max(31), dayTemplateId: optionalId })).min(2),
});

const workModeSchema = z.object({ companyMode: z.enum(['FIXED', 'SHIFT', 'MIXED']), defaultScheduleId: optionalId });
const employeeModeSchema = z.object({ mode: z.enum(['FIXED', 'SHIFT']) });

// Thiết lập chấm công: ca, mẫu khung giờ, lịch mẫu, cách xếp lịch.
export function createShiftController({ shiftService, scheduleService }: { shiftService: ShiftService; scheduleService: ScheduleService }) {
  return controller({
    async listShifts(_req, res) {
      res.json(await shiftService.listShifts());
    },
    async createShift(req, res) {
      res.status(201).json(await shiftService.createShift(req.user, parse(shiftSchema, req.body)));
    },
    async updateShift(req, res) {
      res.json(await shiftService.updateShift(req.user, idParam(req), parse(shiftSchema, req.body)));
    },
    async setShiftStatus(req, res) {
      res.json(await shiftService.setShiftStatus(req.user, idParam(req), parse(statusSchema, req.body).status));
    },

    async removeShift(req, res) {
      await shiftService.removeShift(req.user, idParam(req));
      res.status(204).end();
    },

    async listDayTemplates(_req, res) {
      res.json(await shiftService.listDayTemplates());
    },
    async createDayTemplate(req, res) {
      res.status(201).json(await scheduleService.saveDayTemplate(req.user, null, parse(dayTemplateSchema, req.body)));
    },
    async updateDayTemplate(req, res) {
      res.json(await scheduleService.saveDayTemplate(req.user, idParam(req), parse(dayTemplateSchema, req.body)));
    },

    async removeDayTemplate(req, res) {
      await shiftService.removeDayTemplate(req.user, idParam(req));
      res.status(204).end();
    },

    async listScheduleTemplates(_req, res) {
      res.json(await shiftService.listScheduleTemplates());
    },
    async createScheduleTemplate(req, res) {
      res.status(201).json(await scheduleService.saveScheduleTemplate(req.user, null, parse(scheduleTemplateSchema, req.body)));
    },
    async updateScheduleTemplate(req, res) {
      res.json(await scheduleService.saveScheduleTemplate(req.user, idParam(req), parse(scheduleTemplateSchema, req.body)));
    },

    async removeScheduleTemplate(req, res) {
      await shiftService.removeScheduleTemplate(req.user, idParam(req));
      res.status(204).end();
    },

    async workMode(_req, res) {
      res.json(await shiftService.workModeView());
    },
    async changeCompanyMode(req, res) {
      await scheduleService.changeCompanyMode(req.user, parse(workModeSchema, req.body));
      res.json({ ok: true });
    },
    async changeEmployeeMode(req, res) {
      await scheduleService.changeEmployeeMode(req.user, idParam(req), parse(employeeModeSchema, req.body).mode);
      res.json({ ok: true });
    },
  });
}

export type ShiftController = ReturnType<typeof createShiftController>;
