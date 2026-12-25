import { z } from 'zod';
import { controller, dateStr, id, idParam, optionalId, parse, queryOf } from '../../../shared/http.ts';
import type { StaffingService } from '../services/staffing.service.ts';

const ruleSchema = z.object({
  departmentId: id,
  shiftId: optionalId,
  minStaff: z.coerce.number().int('Số người tối thiểu là số nguyên.').min(1, 'Số người tối thiểu từ 1 đến 500.').max(500, 'Số người tối thiểu từ 1 đến 500.'),
  status: z.enum(['ACTIVE', 'INACTIVE']).default('ACTIVE'),
});
const requestTypeSchema = z.enum(['leave', 'onsite', 'shift-change']);
const calendarSchema = z.object({ from: dateStr, to: dateStr, departmentId: id.optional() });

// LVO-05: ngưỡng nhân sự tối thiểu, số người còn làm khi duyệt đơn. LVO-06: lịch vắng mặt của team.
export function createStaffingController({ staffing }: { staffing: StaffingService }) {
  return controller({
    async listRules(_req, res) {
      res.json(await staffing.listRules());
    },
    async createRule(req, res) {
      res.status(201).json(await staffing.createRule(req.user, parse(ruleSchema, req.body)));
    },
    async updateRule(req, res) {
      res.json(await staffing.updateRule(req.user, idParam(req), parse(ruleSchema, req.body)));
    },
    async removeRule(req, res) {
      await staffing.removeRule(req.user, idParam(req));
      res.status(204).end();
    },
    async impact(req, res) {
      res.json(await staffing.impact(req.user, parse(requestTypeSchema, req.params.type), idParam(req)));
    },
    async absenceCalendar(req, res) {
      res.json(await staffing.calendar(req.user, parse(calendarSchema, queryOf(req))));
    },
  });
}

export type StaffingController = ReturnType<typeof createStaffingController>;
