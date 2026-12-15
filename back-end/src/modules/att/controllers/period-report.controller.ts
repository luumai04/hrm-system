import { controller, queryOf, sendExcel } from '../../../shared/http.ts';
import type { PeriodReportService } from '../services/period-report.service.ts';
import { rangeFrom, workTypeOf } from './range.ts';

const filterOf = (req: Parameters<typeof queryOf>[0]) => {
  const q = queryOf(req);
  return { ...rangeFrom(q), departmentId: Number(q.departmentId) || undefined, workType: workTypeOf(q) };
};

// Báo cáo Chấm công và OT theo kỳ, xem trên màn hình hoặc xuất Excel.
export function createPeriodReportController({ periodReport }: { periodReport: PeriodReportService }) {
  return controller({
    async report(req, res) {
      res.json(await periodReport.report(req.user, filterOf(req)));
    },
    async exportExcel(req, res) {
      sendExcel(res, 'bao-cao-cham-cong-ot.xlsx', await periodReport.exportExcel(req.user, filterOf(req)));
    },
  });
}

export type PeriodReportController = ReturnType<typeof createPeriodReportController>;
