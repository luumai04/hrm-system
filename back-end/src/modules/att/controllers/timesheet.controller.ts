import type { Request } from 'express';
import { z } from 'zod';
import { controller, dateStr, id, idParam, parse, queryOf, reason, sendExcel } from '../../../shared/http.ts';
import type { TimesheetService } from '../services/timesheet.service.ts';
import { rangeFrom, workTypeOf } from './range.ts';

const editCellSchema = z.object({ employeeId: id, date: dateStr, field: z.enum(['WORK', 'OT']), value: z.coerce.number(), reason });

const filterOf = (req: Request) => {
  const q = queryOf(req);
  return { ...rangeFrom(q), departmentId: Number(q.departmentId) || undefined, q: q.q, workType: workTypeOf(q) };
};

// Bảng công: danh sách, ma trận, xuất Excel, lịch công một người, chi tiết ngày, sửa ô công.
export function createTimesheetController({ timesheet }: { timesheet: TimesheetService }) {
  return controller({
    async list(req, res) {
      res.json(await timesheet.list(req.user, filterOf(req)));
    },
    async matrix(req, res) {
      res.json(await timesheet.matrix(req.user, filterOf(req)));
    },
    async exportExcel(req, res) {
      sendExcel(res, 'bang-cong.xlsx', await timesheet.exportExcel(req.user, filterOf(req)));
    },
    async calendar(req, res) {
      const { from, to } = rangeFrom(queryOf(req));
      res.json(await timesheet.calendarView(req.user, idParam(req), from, to));
    },
    async day(req, res) {
      res.json(await timesheet.dayDetail(req.user, idParam(req), parse(dateStr, queryOf(req).date)));
    },
    async editCell(req, res) {
      await timesheet.editCell(req.user, parse(editCellSchema, req.body));
      res.json({ ok: true });
    },
  });
}

export type TimesheetController = ReturnType<typeof createTimesheetController>;
