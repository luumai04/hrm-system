import { z } from 'zod';
import { today } from '../../../shared/clock.ts';
import { controller, dateStr, idParam, optionalText, parse, queryOf } from '../../../shared/http.ts';
import type { CalendarService } from '../services/calendar.service.ts';

const periodSchema = z.object({
  name: z.string().trim().min(1, 'Vui lòng nhập tên kỳ nghỉ.').max(100),
  type: z.enum(['HOLIDAY', 'SPECIAL_OFF', 'MAKEUP']),
  fromDate: dateStr,
  toDate: dateStr,
  note: optionalText(500),
});
const yearSchema = z.object({ year: z.coerce.number().int().min(2020).max(2100) });

// Lịch làm việc năm: ngày lễ, nghỉ đặc biệt, làm bù.
export function createCalendarController({ calendar }: { calendar: CalendarService }) {
  return controller({
    async view(req, res) {
      res.json(await calendar.view(Number(queryOf(req).year) || Number(today().slice(0, 4))));
    },
    async createPeriod(req, res) {
      res.status(201).json(await calendar.createPeriod(req.user, parse(periodSchema, req.body)));
    },
    async updatePeriod(req, res) {
      await calendar.updatePeriod(req.user, idParam(req), parse(periodSchema, req.body));
      res.json({ ok: true });
    },
    async deletePeriod(req, res) {
      await calendar.deletePeriod(req.user, idParam(req));
      res.json({ ok: true });
    },
    async initYear(req, res) {
      res.json(await calendar.initYear(req.user, parse(yearSchema, req.body).year));
    },
    async addCompensations(req, res) {
      await calendar.addCompensations(req.user, parse(yearSchema, req.body).year);
      res.json({ ok: true });
    },
  });
}

export type CalendarController = ReturnType<typeof createCalendarController>;
