import { z } from 'zod';
import { buildWorkbook } from '../../../shared/adapters/spreadsheet.ts';
import { controller, dateStr, parse, queryOf, sendExcel } from '../../../shared/http.ts';
import type { WorkforceReportService } from '../services/workforce-report.service.ts';

// Bảng pivot người dùng đang xem ở trang báo cáo; dữ liệu do trình duyệt gửi lên đã qua phân quyền khi tải báo cáo.
const tableSchema = z.object({
  title: z.string().trim().min(1).max(60),
  header: z.array(z.string().max(200)).min(1).max(100),
  rows: z.array(z.array(z.union([z.string().max(500), z.number(), z.null()])).max(100)).max(5000, 'Bảng quá lớn để xuất, hãy thu hẹp bộ lọc.'),
});

// Báo cáo Nhân sự theo kỳ: ?from=YYYY-MM-DD&to=YYYY-MM-DD.
export function createWorkforceReportController({ workforceReport }: { workforceReport: WorkforceReportService }) {
  return controller({
    async report(req, res) {
      const q = queryOf(req);
      res.json(await workforceReport.report(req.user, parse(dateStr, q.from), parse(dateStr, q.to)));
    },
    async exportTable(req, res) {
      const { title, header, rows } = parse(tableSchema, req.body);
      sendExcel(res, 'bao-cao.xlsx', await buildWorkbook(title.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31), header, rows));
    },
  });
}

export type WorkforceReportController = ReturnType<typeof createWorkforceReportController>;
