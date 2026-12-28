import { z } from 'zod';
import { defineTool } from '../../../shared/agent-tool.ts';
import { lastDayOfMonth, today } from '../../../shared/clock.ts';
import { dateStr, id } from '../../../shared/http.ts';
import { employeeIdOf } from '../services/access.ts';
import type { EmployeeService } from '../services/employee.service.ts';
import type { WorkforceReportService } from '../services/workforce-report.service.ts';
import type { createOrgService } from '../services/org.service.ts';

// CORE mục 9.1: chỉ mở tool Đọc. get_headcount_report thuộc phần hỏi số liệu (AGT-04) đã bỏ (chủ dự án chốt 13/12/2026).
// Các hàm service tự cắt trường theo vai trò và tự kiểm tra phạm vi, nên tool trả đúng những gì người hỏi xem được trên màn hình.
export function createCoreTools({ employees, org, workforceReport }: { employees: EmployeeService; org: ReturnType<typeof createOrgService>; workforceReport: WorkforceReportService }) {
  return [
    defineTool({
      name: 'get_my_profile',
      description: 'Hồ sơ của chính người đang hỏi: phòng ban, chức danh, quản lý, ngày vào làm, thâm niên, liên hệ.',
      kind: 'READ',
      fn: 'core.employee',
      action: 'view',
      input: z.object({}),
      run: (actor) => employees.detail(actor, employeeIdOf(actor)),
    }),
    defineTool({
      name: 'search_employees',
      description:
        'Tìm nhân viên theo tên, mã NV hoặc email, lọc theo phòng ban (departmentId lấy từ get_org_structure), trạng thái (mặc định đang làm việc; ON_LEAVE là đang tạm nghỉ, có leaveFrom, leaveTo) và loại nhân viên (PROBATION là đang thử việc, officialDate là ngày dự kiến lên chính thức). Ngày chính thức, ngày tạm nghỉ chỉ có với người mà người hỏi được xem đầy đủ hồ sơ. Trả tối đa 20 người kèm id và total.',
      kind: 'READ',
      fn: 'core.employee',
      action: 'view',
      input: z.object({
        q: z.string().trim().max(100).optional(),
        departmentId: id.optional(),
        status: z.enum(['ACTIVE', 'ON_LEAVE']).default('ACTIVE'),
        employeeType: z.enum(['PROBATION', 'OFFICIAL']).optional(),
      }),
      run: (actor, input) => employees.list(actor, { ...input, limit: 20, offset: 0 }),
    }),
    // Chủ dự án chốt 25/12/2026: cùng dữ liệu thẻ Sinh nhật, kỷ niệm ở Tổng quan nên ai cũng hỏi được; không trả năm sinh.
    defineTool({
      name: 'get_celebrations',
      description: 'Sinh nhật (chỉ ngày-tháng, không có năm sinh) và kỷ niệm năm làm việc (years là số năm tròn) của nhân viên toàn công ty trong một tháng (YYYY-MM, mặc định tháng này), kèm người mới vào trong 30 ngày qua.',
      kind: 'READ',
      fn: 'core.employee',
      action: 'view',
      input: z.object({ month: z.string().regex(/^\d{4}-\d{2}$/).optional() }),
      async run(_actor, { month }) {
        const { birthdays, anniversaries, newcomers } = await employees.monthCelebrations(month);
        const strip = <T extends { avatarFileId: unknown }>({ avatarFileId: _a, ...rest }: T) => rest;
        return { month: month ?? today().slice(0, 7), birthdays: birthdays.map(strip), anniversaries: anniversaries.map(strip), newcomers: newcomers.map(strip) };
      },
    }),
    defineTool({
      name: 'get_employee_detail',
      description: 'Hồ sơ một nhân viên theo id (lấy từ search_employees).',
      kind: 'READ',
      fn: 'core.employee',
      action: 'view',
      input: z.object({ employeeId: id }),
      run: (actor, { employeeId }) => employees.detail(actor, employeeId),
    }),
    defineTool({
      name: 'get_org_structure',
      description: 'Cây phòng ban đang hoạt động: tên, mã, trưởng phòng, số nhân viên, phòng con.',
      kind: 'READ',
      fn: 'core.org',
      action: 'view',
      input: z.object({}),
      run: () => org.tree(),
    }),
    defineTool({
      name: 'get_employee_history',
      description: 'Lịch sử thay đổi của một nhân viên (phòng ban, chức danh, quản lý, trạng thái) theo id.',
      kind: 'READ',
      fn: 'core.history',
      action: 'view',
      input: z.object({ employeeId: id }),
      run: (actor, { employeeId }) => employees.history(actor, employeeId),
    }),
    // Chủ dự án chốt 25/12/2026: mở báo cáo cho trợ lý, cùng số liệu và quyền với trang Báo cáo nhân sự.
    defineTool({
      name: 'get_workforce_report',
      description: 'Báo cáo nhân sự toàn công ty trong khoảng ngày (mặc định tháng này): số nhân sự đầu và cuối kỳ, vào, nghỉ, điều chuyển, tỷ lệ nghỉ việc, từng phòng ban, loại hình làm việc, thâm niên, người vào, người nghỉ, hợp đồng sắp hết hạn trong 90 ngày.',
      kind: 'READ',
      fn: 'core.report',
      action: 'view',
      input: z.object({ from: dateStr.optional(), to: dateStr.optional() }),
      async run(actor, input) {
        const month = today().slice(0, 7);
        const lastDay = lastDayOfMonth(Number(month.slice(0, 4)), Number(month.slice(5)));
        const { facts: _facts, structure, expiring, ...report } = await workforceReport.report(actor, input.from ?? `${month}-01`, input.to ?? `${month}-${lastDay}`);
        return { ...report, workTypes: structure.workTypes, tenure: structure.tenure, expiringCount: expiring.length, expiring: expiring.slice(0, 15).map((c) => ({ fullName: c.fullName, department: c.departmentName, endDate: c.endDate, daysLeft: c.daysLeft })) };
      },
    }),
  ];
}
