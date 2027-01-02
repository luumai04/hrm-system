import { z } from 'zod';
import { t } from '../../../shared/i18n/index.ts';
import { defineTool, type ConfirmCard } from '../../../shared/agent-tool.ts';
import type { Actor } from '../../../shared/actor.ts';
import { addDays, diffDays, dm, dmy, lastDayOfMonth, toMin, today } from '../../../shared/clock.ts';
import { fail, forbidden } from '../../../shared/errors.ts';
import { dateStr, id, parse, reason, timeStr } from '../../../shared/http.ts';
import { assertInScope, employeeIdOf, has, scopeIds, type CoreApi } from '../../core/index.ts';
import type { AdjustmentService } from '../services/adjustment.service.ts';
import type { OtService } from '../services/ot.service.ts';
import type { ShiftChangeService } from '../services/shift-change.service.ts';
import type { createScheduleService } from '../services/schedule.service.ts';
import type { PeriodReportService } from '../services/period-report.service.ts';
import type { TimesheetService } from '../services/timesheet.service.ts';
import { rangeFrom } from './range.ts';

interface Deps {
  core: CoreApi;
  scheduleService: ReturnType<typeof createScheduleService>;
  timesheet: TimesheetService;
  periodReport: PeriodReportService;
  shiftChanges: ShiftChangeService;
  adjustments: AdjustmentService;
  ot: OtService;
}

const MAX_RANGE_DAYS = 62;
const TOP_PEOPLE = 10;

// Không nói ngày thì lấy kỳ công hiện tại; giới hạn độ dài để câu trả lời không quá lớn.
const range = z
  .object({ from: dateStr.optional(), to: dateStr.optional() })
  .transform((r) => rangeFrom(r))
  .refine((r) => r.from <= r.to && diffDays(r.from, r.to) < MAX_RANGE_DAYS, `Khoảng ngày phải từ ngày nhỏ tới ngày lớn và tối đa ${MAX_RANGE_DAYS} ngày.`);
const withRange = <T extends z.ZodRawShape>(shape: T) => z.object({ ...shape, from: dateStr.optional(), to: dateStr.optional() });

const hoursOf = (start: string, end: string) => (toMin(end) - toMin(start)) / 60;
const round1 = (n: number) => Math.round(n * 10) / 10;

// ATT mục 9.1. Không có tool chấm công thay, duyệt, điều chỉnh trực tiếp, phân ca, sửa bảng công, chốt kỳ.
// Tool đổi ca không mở cho trợ lý (chủ dự án chốt 13/12/2026: chỉ đơn nghỉ, OT, điều chỉnh chấm công).
export function createAttTools({ core, scheduleService, timesheet, periodReport, shiftChanges, adjustments, ot }: Deps) {
  const subject = (actor: Actor, employeeId?: number) => employeeId ?? employeeIdOf(actor);

  // Không nói ca thì lấy ca có giờ vào (hoặc giờ ra) gần giờ đề nghị nhất; thẻ xác nhận hiện rõ ca để người dùng kiểm tra.
  async function shiftOf(actor: Actor, a: { date: string; shiftCode?: string; checkIn?: string; checkOut?: string }) {
    const shifts = await scheduleService.effectiveShifts(employeeIdOf(actor), a.date);
    if (a.shiftCode) return shifts.find((s) => s.code.toLowerCase() === a.shiftCode!.toLowerCase()) ?? fail('VALIDATION', t('Ngày {date} bạn không có ca {shiftCode}.', { date: dm(a.date), shiftCode: a.shiftCode }));
    if (!shifts.length) fail('VALIDATION', t('Ngày {date} bạn không có ca làm việc nào.', { date: dm(a.date) }));
    const distance = (s: (typeof shifts)[number]) => (a.checkIn ? Math.abs(toMin(s.startTime) - toMin(a.checkIn)) : Math.abs(toMin(s.endTime) - toMin(a.checkOut ?? s.endTime)));
    return shifts.toSorted((x, y) => distance(x) - distance(y))[0];
  }

  const adjustmentInput = z.object({
    date: dateStr,
    kind: z.enum(['IN', 'OUT', 'BOTH']).describe('IN: thiếu giờ vào, OUT: thiếu giờ ra, BOTH: cả hai'),
    checkIn: timeStr.optional().describe('Giờ vào đề nghị HH:mm'),
    checkOut: timeStr.optional().describe('Giờ ra đề nghị HH:mm'),
    shiftCode: z.string().optional().describe('Mã ca nếu người dùng nói rõ; bỏ trống thì hệ thống chọn ca gần giờ đề nghị nhất'),
    reason,
  });
  type AdjustmentArgs = z.output<typeof adjustmentInput>;
  async function toAdjustment(actor: Actor, a: AdjustmentArgs) {
    const shift = await shiftOf(actor, a);
    const input = { date: a.date, shiftId: shift.id, kind: a.kind, checkIn: a.kind === 'OUT' ? null : (a.checkIn ?? null), checkOut: a.kind === 'IN' ? null : (a.checkOut ?? null), reason: a.reason };
    return { shift, input };
  }

  const otInput = z.object({ date: dateStr, startTime: timeStr, endTime: timeStr, reason });

  return [
    defineTool({
      name: 'get_work_schedule',
      description: 'Lịch làm việc đã công bố (các ca từng ngày) của một nhân viên trong khoảng ngày. Bỏ trống employeeId là của người hỏi; bỏ trống ngày là kỳ công hiện tại.',
      kind: 'READ',
      fn: 'att.schedule',
      action: 'view',
      input: withRange({ employeeId: id.optional() }),
      async run(actor, input) {
        const { from, to } = parse(range, input);
        const employeeId = subject(actor, input.employeeId);
        const matrix = await scheduleService.matrix(actor, { from, to });
        const person = matrix.employees.find((e) => e.id === employeeId) ?? forbidden();
        return {
          employee: { code: person.code, fullName: person.fullName },
          days: matrix.days.map((d) => ({ date: d.date, dayType: d.type, shifts: (matrix.cells[`${employeeId}:${d.date}`] ?? []).map((c) => `${c.code} ${c.startTime}–${c.endTime}`) })),
        };
      },
    }),
    defineTool({
      name: 'get_attendance_results',
      description: 'Kết quả chấm công: giờ vào, giờ ra, trạng thái từng ca, công của mỗi ngày. Một ngày (from = to) thì trả chi tiết cả lượt chấm và yêu cầu liên quan.',
      kind: 'READ',
      fn: 'att.result',
      action: 'view',
      input: withRange({ employeeId: id.optional() }),
      async run(actor, input) {
        const { from, to } = parse(range, input);
        const employeeId = subject(actor, input.employeeId);
        return from === to ? timesheet.dayDetail(actor, employeeId, from) : timesheet.calendarView(actor, employeeId, from, to);
      },
    }),
    defineTool({
      name: 'get_timesheet',
      description: 'Bảng công tổng hợp theo kỳ: công chuẩn, công làm việc, nghỉ có lương, đi muộn, về sớm, vắng, làm thêm giờ. Trả các nhân viên người hỏi được xem; q để lọc theo tên hoặc mã NV. Số liệu theo phòng ban, cả nhóm hoặc cả công ty thì dùng get_attendance_report.',
      kind: 'READ',
      fn: 'att.timesheet',
      action: 'view',
      input: withRange({ q: z.string().trim().max(100).optional() }),
      async run(actor, input) {
        return timesheet.list(actor, { ...parse(range, input), q: input.q });
      },
    }),
    // Chủ dự án chốt 25/12/2026: mở báo cáo cho trợ lý, cùng số liệu và quyền với trang Báo cáo chấm công và OT.
    defineTool({
      name: 'get_attendance_report',
      description: 'Báo cáo chấm công và làm thêm giờ trong khoảng ngày (mặc định kỳ công này): tổng và từng phòng ban về công chuẩn, công thực tế, đi muộn, về sớm, thiếu chấm công, vắng, nghỉ theo loại, giờ làm thêm; kèm những người đi muộn về sớm nhiều nhất, thiếu chấm công nhiều nhất, gần chạm giới hạn giờ làm thêm.',
      kind: 'READ',
      fn: 'att.report',
      action: 'view',
      input: withRange({ departmentId: id.optional().describe('Lọc một phòng ban, lấy từ get_org_structure') }),
      async run(actor, input) {
        const { from, to, through, total, departments, leaveTypes, limits, people } = await periodReport.report(actor, { ...parse(range, input), departmentId: input.departmentId });
        type Person = (typeof people)[number];
        const top = (of: (p: Person) => number) => people.filter((p) => of(p) > 0).toSorted((a, b) => of(b) - of(a)).slice(0, TOP_PEOPLE);
        const who = (p: Person) => ({ fullName: p.fullName, code: p.code, department: p.departmentName });
        return {
          from,
          to,
          countedThrough: through,
          leaveTypes,
          total,
          departments,
          otLimits: limits,
          mostLateOrEarly: top((p) => p.lateCount + p.earlyCount).map((p) => ({ ...who(p), lateCount: p.lateCount, earlyCount: p.earlyCount })),
          mostMissingPunches: top((p) => p.missing).map((p) => ({ ...who(p), missing: p.missing })),
          nearOtLimit: people.filter((p) => p.level !== 'OK').slice(0, TOP_PEOPLE).map((p) => ({ ...who(p), monthHours: p.monthHours, yearHours: p.yearHours })),
        };
      },
    }),
    defineTool({
      name: 'get_ot_summary',
      description: 'Làm thêm giờ trong tháng (YYYY-MM, mặc định tháng này): giờ đã duyệt, giờ thực tế, giờ đang chờ duyệt, giới hạn tháng, năm và số giờ còn được đăng ký. Mặc định của một nhân viên; team = true để báo cáo nhanh cả nhóm: từng người có làm thêm giờ trong năm thuộc phạm vi được xem (Manager: người mình quản lý; HR, Ban giám đốc: cả công ty), xếp theo giờ đã đăng ký trong tháng.',
      kind: 'READ',
      fn: 'att.ot',
      action: 'view',
      input: z.object({ employeeId: id.optional(), team: z.boolean().optional(), month: z.string().regex(/^\d{4}-\d{2}$/).optional() }),
      async run(actor, input) {
        const month = input.month ?? today().slice(0, 7);
        const [year, mm] = month.split('-').map(Number);
        // Danh sách đơn có cả đơn ngoài phạm vi được giao duyệt; tổng giờ chỉ tính người trong phạm vi.
        const scope = await scopeIds(actor, 'att.ot');
        const all = (await ot.list(actor, `${year}-01-01`, `${year}-12-31`)).filter((r) => !scope || scope.includes(r.request.employeeId));
        type Row = (typeof all)[number];
        const sum = (rows: Row[], status: string) => round1(rows.filter((r) => r.request.status === status).reduce((s, r) => s + hoursOf(r.request.startTime, r.request.endTime), 0));
        const registered = (rows: Row[]) => sum(rows, 'APPROVED') + sum(rows, 'PENDING');
        async function summary(employeeId: number, requests: Row[]) {
          const inMonth = requests.filter((r) => r.request.date.startsWith(month));
          const { month: limitMonth, year: limitYear } = await ot.limitsOf(employeeId);
          return {
            approvedHours: sum(inMonth, 'APPROVED'),
            pendingHours: sum(inMonth, 'PENDING'),
            actualHours: round1(inMonth.reduce((s, r) => s + (r.actualMinutes ?? 0), 0) / 60),
            limitMonthHours: limitMonth,
            remainingMonthHours: round1(Math.max(0, limitMonth - registered(inMonth))),
            approvedYearHours: sum(requests, 'APPROVED'),
            limitYearHours: limitYear,
            remainingYearHours: round1(Math.max(0, limitYear - registered(requests))),
          };
        }
        const monthRange = `${month}-01 đến ${month}-${lastDayOfMonth(year, mm)}`;
        // Báo cáo nhanh cả nhóm (chủ dự án chốt 18/12/2026): danh sách đã cắt theo phạm vi quyền att.ot.
        if (input.team) {
          const people = [];
          for (const [employeeId, requests] of Map.groupBy(all, (r) => r.request.employeeId)) {
            people.push({ fullName: requests[0].employeeName, code: requests[0].employeeCode, ...(await summary(employeeId, requests)) });
          }
          people.sort((a, b) => b.limitMonthHours - b.remainingMonthHours - (a.limitMonthHours - a.remainingMonthHours));
          return { month, monthRange, people };
        }
        const employeeId = subject(actor, input.employeeId);
        await assertInScope(actor, 'att.ot', employeeId);
        return { month, monthRange, ...(await summary(employeeId, all.filter((r) => r.request.employeeId === employeeId))) };
      },
    }),
    defineTool({
      name: 'get_pending_requests',
      description: 'Yêu cầu đổi ca, điều chỉnh chấm công, làm thêm giờ đang chờ duyệt: của người hỏi và của người họ quản lý; waitingForMe = true là đang chờ chính người hỏi duyệt. Đơn nghỉ xem bằng get_leave_requests.',
      kind: 'READ',
      fn: 'att.adjustment',
      action: 'view',
      input: z.object({}),
      async run(actor) {
        const from = addDays(today(), -120);
        const to = addDays(today(), 120);
        const row = (type: string, r: { request: { code: string; employeeId: number }; employeeName: string }, waitingForMe: boolean, detail: Record<string, unknown>) => ({
          type,
          code: r.request.code,
          employee: r.employeeName,
          mine: r.request.employeeId === actor.employeeId,
          waitingForMe,
          ...detail,
        });
        const result = [];
        if (has(actor, 'att.shift_change')) {
          for (const r of await shiftChanges.list(actor, 'PENDING')) result.push(row('Đổi ca', r, await shiftChanges.isCurrentApprover(actor, r.request), { dates: r.dates }));
        }
        for (const r of await adjustments.list(actor, from, to, 'PENDING')) result.push(row('Điều chỉnh chấm công', r, await adjustments.isCurrentApprover(actor, r.request), { date: r.request.date, shift: r.shiftCode }));
        if (has(actor, 'att.ot')) {
          for (const r of await ot.list(actor, from, to, 'PENDING')) result.push(row('OT', r, await ot.isCurrentApprover(actor, r.request), { date: r.request.date, time: `${r.request.startTime}–${r.request.endTime}` }));
        }
        return result;
      },
    }),
    defineTool({
      name: 'create_attendance_adjustment',
      description: 'Tạo yêu cầu điều chỉnh chấm công cho chính người hỏi khi quên chấm vào hoặc ra. Hệ thống hiện thẻ để người dùng xác nhận rồi mới gửi.',
      kind: 'WRITE',
      fn: 'att.adjustment',
      action: 'create',
      input: adjustmentInput,
      async confirm(actor, a): Promise<ConfirmCard> {
        const { shift, input } = await toAdjustment(actor, a);
        const employeeId = await adjustments.check(actor, input);
        return {
          title: t('Yêu cầu điều chỉnh chấm công'),
          fields: [
            { label: t('Ngày'), value: dmy(a.date) },
            { label: t('Ca'), value: `${shift.code} (${shift.startTime}–${shift.endTime})` },
            ...(input.checkIn ? [{ label: t('Giờ vào'), value: input.checkIn }] : []),
            ...(input.checkOut ? [{ label: t('Giờ ra'), value: input.checkOut }] : []),
            { label: t('Lý do'), value: a.reason },
            { label: t('Người duyệt'), value: (await core.approverNames(await core.workflowOfType('adjustment', null), employeeId)).join(' → ') },
          ],
        };
      },
      async run(actor, a) {
        const row = await adjustments.createDefault(actor, (await toAdjustment(actor, a)).input);
        return { ref: row.code };
      },
    }),
    defineTool({
      name: 'create_ot_request',
      description: 'Tạo đơn làm thêm giờ cho chính người hỏi (ngày, giờ bắt đầu, giờ kết thúc, lý do). Hệ thống hiện thẻ để người dùng xác nhận rồi mới gửi.',
      kind: 'WRITE',
      fn: 'att.ot',
      action: 'create',
      input: otInput,
      async confirm(actor, input) {
        await ot.check(actor, input);
        return {
          title: t('Đơn làm thêm giờ'),
          fields: [
            { label: t('Ngày'), value: dmy(input.date) },
            { label: t('Thời gian'), value: t('{start}–{end} ({n} giờ)', { start: input.startTime, end: input.endTime, n: round1(hoursOf(input.startTime, input.endTime)) }) },
            { label: t('Lý do'), value: input.reason },
            { label: t('Người duyệt'), value: (await core.approverNames(await core.workflowOfType('ot', null), employeeIdOf(actor))).join(' → ') },
          ],
        };
      },
      async run(actor, input) {
        const [row] = await ot.createDefault(actor, input);
        return { ref: row.code };
      },
    }),
  ];
}
