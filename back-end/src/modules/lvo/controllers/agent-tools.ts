import { z } from 'zod';
import { t } from '../../../shared/i18n/index.ts';
import { defineTool } from '../../../shared/agent-tool.ts';
import type { Actor } from '../../../shared/actor.ts';
import { dmy, round2, today } from '../../../shared/clock.ts';
import { fail } from '../../../shared/errors.ts';
import { dateStr, id } from '../../../shared/http.ts';
import { employeeIdOf, type RequestStatus } from '../../core/index.ts';
import type { BalanceService } from '../services/balance.service.ts';
import type { LeaveReportService } from '../services/leave-report.service.ts';
import type { LeaveTypeService } from '../services/leave-type.service.ts';
import type { LeaveService } from '../services/leave.service.ts';
import type { OnsiteService } from '../services/onsite.service.ts';
import type { StaffingService } from '../services/staffing.service.ts';

interface Deps {
  balance: BalanceService;
  types: LeaveTypeService;
  leaves: LeaveService;
  onsite: OnsiteService;
  leaveReport: LeaveReportService;
  staffing: StaffingService;
}

const STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED', 'EXPIRED'] as const;
const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);
const upperFirst = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const SESSION_LABELS = { ALL: 'cả ngày', AM: 'buổi sáng', PM: 'buổi chiều' };

// LVO mục 9.1. Trợ lý không duyệt, không điều chỉnh số dư, không tạo địa điểm, không GPS Check-in thay,
// không trả lý do nghỉ và tọa độ GPS của người khác. Hủy đơn và tạo Onsite không mở cho trợ lý (chủ dự án chốt 13/12/2026).
export function createLvoTools({ balance, types, leaves, onsite, leaveReport, staffing }: Deps) {
  const leaveInput = z.object({
    leaveType: z.string().trim().min(1).describe('Mã hoặc tên loại nghỉ, lấy từ get_leave_types'),
    fromDate: dateStr,
    toDate: dateStr,
    firstSession: z.enum(['ALL', 'AM', 'PM']).default('ALL').describe('Buổi nghỉ của ngày đầu: ALL cả ngày, AM sáng, PM chiều'),
    lastSession: z.enum(['ALL', 'AM', 'PM']).default('ALL').describe('Buổi nghỉ của ngày cuối'),
    reason: z.string().trim().min(1, 'Vui lòng nhập lý do.').max(500),
  });
  type LeaveArgs = z.output<typeof leaveInput>;

  async function toLeave(actor: Actor, { leaveType, ...input }: LeaveArgs) {
    const wanted = leaveType.toLowerCase();
    const type = (await types.list(actor)).find((item) => item.status === 'ACTIVE' && (item.code.toLowerCase() === wanted || item.name.toLowerCase() === wanted));
    if (!type) fail('VALIDATION', t('Không có loại nghỉ "{leaveType}". Hãy chọn một loại trong danh sách loại nghỉ.', { leaveType }));
    return { type, input: { ...input, typeId: type.id } };
  }

  return [
    defineTool({
      name: 'get_leave_balance',
      description: 'Số dư phép năm (còn lại, chuyển từ năm trước và hạn dùng, đã dùng, đang chờ duyệt) của một nhân viên trong năm. Bỏ trống employeeId là của người hỏi.',
      kind: 'READ',
      fn: 'lvo.balance',
      action: 'view',
      input: z.object({ employeeId: id.optional(), year: z.coerce.number().int().min(2000).max(2100).optional() }),
      run: (actor, input) => balance.myBalance(actor, input.employeeId ?? employeeIdOf(actor), input.year ?? Number(today().slice(0, 4))),
    }),
    defineTool({
      name: 'get_leave_types',
      description: 'Các loại nghỉ đang áp dụng và điều kiện: có lương không, trừ phép năm không, báo trước bao nhiêu ngày, được nghỉ nửa ngày không, bắt buộc đính kèm không, tối đa bao nhiêu ngày.',
      kind: 'READ',
      fn: 'lvo.leave_type',
      action: 'view',
      input: z.object({}),
      async run(actor) {
        return (await types.list(actor))
          .filter((item) => item.status === 'ACTIVE')
          .map((item) => ({ code: item.code, name: item.name, paid: item.paid, deductAnnual: item.deductAnnual, noticeDays: item.noticeDays, backdateDays: item.backdateDays, allowHalfDay: item.allowHalfDay, requireAttachment: item.requireAttachment, maxDays: item.maxDays }));
      },
    }),
    defineTool({
      name: 'get_leave_requests',
      description: 'Đơn nghỉ theo trạng thái, từ đầu năm nay trở đi, gồm cả đơn cho năm sau (hoặc chỉ trong year): của người hỏi và người họ được xem; waitingForMe = true là đơn đang chờ chính người hỏi duyệt.',
      kind: 'READ',
      fn: 'lvo.leave',
      action: 'view',
      input: z.object({ status: z.enum(STATUSES).optional(), year: z.coerce.number().int().min(2000).max(2100).optional() }),
      async run(actor, input) {
        const all = await leaves.list(actor, { year: input.year, status: input.status as RequestStatus | undefined });
        // Cuối năm thường có đơn đang chờ cho tháng 1: không nêu năm thì chỉ bỏ đơn của các năm trước.
        const rows = input.year ? all : all.filter((r) => r.request.toDate >= `${today().slice(0, 4)}-01-01`);
        return Promise.all(
          rows.slice(0, 50).map(async (r) => ({
            code: r.request.code,
            employee: r.employeeName,
            type: r.typeName,
            fromDate: r.request.fromDate,
            toDate: r.request.toDate,
            days: r.request.days,
            status: r.request.status,
            // Không trả lý do nghỉ của người khác (LVO mục 9.1), kể cả khi người hỏi xem được trên màn hình.
            reason: r.request.employeeId === actor.employeeId ? r.request.reason : undefined,
            waitingForMe: r.request.status === 'PENDING' && (await leaves.isCurrentApprover(actor, { ...r.request, reason: r.request.reason ?? '' })),
          })),
        );
      },
    }),
    // Chủ dự án chốt 25/12/2026: mở báo cáo cho trợ lý, cùng số liệu và quyền với trang Báo cáo phép và vắng mặt.
    defineTool({
      name: 'get_leave_report',
      description: 'Báo cáo phép và vắng mặt của năm: phép được cấp, đã dùng, còn lại; số ngày nghỉ đã duyệt theo tháng và theo phòng ban, chia theo loại; làm việc ngoài văn phòng (từ xa, đào tạo, công tác) tính riêng. Có month thì phần theo phòng ban chỉ tính tháng đó. Đơn đang chờ duyệt xem bằng get_leave_requests.',
      kind: 'READ',
      fn: 'lvo.report',
      action: 'view',
      input: z.object({ year: z.coerce.number().int().min(2000).max(2100).optional(), month: z.coerce.number().int().min(1).max(12).optional(), departmentId: id.optional() }),
      async run(actor, input) {
        const report = await leaveReport.report(actor, input.year ?? Number(today().slice(0, 4)), input.departmentId);
        const part = ({ facts, months }: Pick<typeof report, 'facts' | 'months'>) => {
          const inMonth = facts.filter((f) => !input.month || Number(f.month.slice(5, 7)) === input.month);
          const days = (rows: typeof facts) => round2(rows.reduce((sum, f) => sum + f.days, 0));
          return {
            byMonth: months.filter((m) => m.total),
            byDepartment: [...Map.groupBy(inMonth, (f) => f.department)].map(([department, rows]) => ({
              department,
              people: new Set(rows.map((f) => f.employee)).size,
              days: days(rows),
              byType: Object.fromEntries([...Map.groupBy(rows, (f) => f.type)].map(([type, list]) => [type, days(list)])),
            })),
          };
        };
        return { year: report.year, month: input.month, totals: report.totals, types: [...report.types, ...report.away.types], leave: part(report), workingAway: part(report.away) };
      },
    }),
    // Chủ dự án chốt 25/12/2026: "hôm nay, tuần này ai vắng" dùng chung dữ liệu và quyền với Lịch vắng mặt (LVO-06); không có lý do nghỉ.
    defineTool({
      name: 'get_absences',
      description:
        'Ai nghỉ hoặc làm ngoài văn phòng (nghỉ phép, làm từ xa, đào tạo, công tác...) trong khoảng ngày, tối đa 62 ngày; mặc định hôm nay. Mỗi người kèm từng ngày, loại vắng, buổi, trạng thái đơn (PENDING là đang chờ duyệt). Nhân viên thấy phòng ban mình, Trưởng phòng thêm nhân viên dưới quyền, HR và Ban giám đốc cả công ty; departmentId để lọc theo phòng ban.',
      kind: 'READ',
      fn: 'lvo.leave',
      action: 'view',
      input: z.object({ from: dateStr.optional(), to: dateStr.optional(), departmentId: id.optional() }),
      async run(actor, input) {
        const from = input.from ?? today();
        const { employees, items } = await staffing.calendar(actor, { from, to: input.to ?? from, departmentId: input.departmentId });
        return employees
          .map((e) => ({ fullName: e.fullName, departmentName: e.departmentName, days: items.filter((i) => i.employeeId === e.id).map(({ date, label, session, status }) => ({ date, label, session, status })) }))
          .filter((e) => e.days.length);
      },
    }),
    defineTool({
      name: 'get_onsite_list',
      description: 'Đơn công tác của người hỏi hoặc nhân viên dưới quyền trong khoảng ngày: địa điểm, ngày, người tham gia, trạng thái.',
      kind: 'READ',
      fn: 'lvo.onsite',
      action: 'view',
      input: z.object({ status: z.enum(STATUSES).optional(), from: dateStr.optional(), to: dateStr.optional() }),
      async run(actor, input) {
        const rows = (await onsite.list(actor, input.status as RequestStatus | undefined)).filter((r) => (!input.from || r.onsite.toDate >= input.from) && (!input.to || r.onsite.fromDate <= input.to));
        return rows.slice(0, 50).map((r) => ({ code: r.onsite.code, title: r.onsite.title, location: r.locationName, fromDate: r.onsite.fromDate, toDate: r.onsite.toDate, createdBy: r.employeeName, members: r.members, status: r.onsite.status }));
      },
    }),
    defineTool({
      name: 'create_leave_request',
      description: 'Tạo đơn cho chính người hỏi với mọi loại trong get_leave_types: nghỉ phép năm, không lương, làm việc từ xa, đào tạo, hội nghị... Không đính kèm được tệp: loại nghỉ bắt buộc minh chứng phải tạo trên màn hình Đơn từ. Hệ thống hiện thẻ (loại, ngày, buổi, số ngày, số dư sau khi nghỉ) để người dùng xác nhận rồi mới gửi.',
      kind: 'WRITE',
      fn: 'lvo.leave',
      action: 'create',
      input: leaveInput,
      async confirm(actor, args) {
        const { type, input } = await toLeave(actor, args);
        const preview = await leaves.check(actor, input);
        const sessionNote = (session: keyof typeof SESSION_LABELS) => (session === 'ALL' ? '' : ` (${t(SESSION_LABELS[session])})`);
        return {
          title: type.countsAsWork ? upperFirst(t('Đơn {type}', { type: lowerFirst(t(type.name)) })) : t('Đơn nghỉ'),
          fields: [
            { label: type.countsAsWork ? t('Loại đơn@@một') : t('Loại nghỉ@@một'), value: t(type.name) },
            { label: t('Từ ngày'), value: dmy(input.fromDate) + sessionNote(input.firstSession) },
            { label: t('Đến ngày'), value: dmy(input.toDate) + (input.toDate === input.fromDate ? '' : sessionNote(input.lastSession)) },
            { label: type.countsAsWork ? t('Số ngày') : t('Số ngày nghỉ'), value: t('{n} ngày', { n: preview.total }) },
            ...(type.deductAnnual ? [{ label: t('Phép năm còn lại sau khi nghỉ'), value: t('{n} ngày', { n: preview.afterLeave }) }] : []),
            { label: t('Lý do'), value: input.reason },
            { label: t('Người duyệt'), value: preview.approvers.join(' → ') },
          ],
        };
      },
      async run(actor, args) {
        const row = await leaves.createDefault(actor, (await toLeave(actor, args)).input);
        return { ref: row.code };
      },
    }),
  ];
}
