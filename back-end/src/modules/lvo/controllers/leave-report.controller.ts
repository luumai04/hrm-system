import { today } from '../../../shared/clock.ts';
import { controller, queryOf } from '../../../shared/http.ts';
import type { LeaveReportService } from '../services/leave-report.service.ts';

// Báo cáo Phép và vắng mặt theo năm: ?year=2026&departmentId=3&workType=PART_TIME.
export function createLeaveReportController({ leaveReport }: { leaveReport: LeaveReportService }) {
  return controller({
    async report(req, res) {
      const q = queryOf(req);
      const workType = q.workType === 'FULL_TIME' ? 'FULL_TIME' : q.workType === 'PART_TIME' ? 'PART_TIME' : undefined;
      res.json(await leaveReport.report(req.user, Number(q.year) || Number(today().slice(0, 4)), Number(q.departmentId) || undefined, workType));
    },
  });
}

export type LeaveReportController = ReturnType<typeof createLeaveReportController>;
