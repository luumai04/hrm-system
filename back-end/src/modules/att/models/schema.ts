import { boolean, doublePrecision, index, integer, jsonb, pgTable, primaryKey, serial, text, unique } from 'drizzle-orm/pg-core';
import { at, day } from '../../../shared/schema.ts';
import { employees, requestTypes, type ActiveStatus, type RequestStatus } from '../../core/models/schema.ts';
import type { AdjustmentKind, CalendarPeriodType, LateEarlyKind, OtType, PunchKind, PunchSource, ResultStatus, WorkMode } from './policy.ts';

export const attCalendarPeriods = pgTable('att_calendar_periods', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  type: text('type').$type<CalendarPeriodType>().notNull(),
  fromDate: day('from_date').notNull(),
  toDate: day('to_date').notNull(),
  note: text('note'),
});

export const attShifts = pgTable('att_shifts', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  startTime: text('start_time').notNull(),
  endTime: text('end_time').notNull(),
  breakStart: text('break_start'),
  breakEnd: text('break_end'),
  workValue: doublePrecision('work_value').notNull().default(1),
  flexMinutes: integer('flex_minutes').notNull().default(5),
  earlyWindow: integer('early_window').notNull().default(60),
  lateWindow: integer('late_window').notNull().default(60),
  checkInCount: integer('check_in_count').notNull().default(1),
  checkOutCount: integer('check_out_count').notNull().default(1),
  color: text('color'),
  status: text('status').$type<ActiveStatus>().notNull().default('ACTIVE'),
});

export const attDayTemplates = pgTable('att_day_templates', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
  status: text('status').$type<ActiveStatus>().notNull().default('ACTIVE'),
});

export const attDayTemplateShifts = pgTable(
  'att_day_template_shifts',
  {
    templateId: integer('template_id').notNull().references(() => attDayTemplates.id, { onDelete: 'cascade' }),
    shiftId: integer('shift_id').notNull().references(() => attShifts.id),
  },
  (t) => [primaryKey({ columns: [t.templateId, t.shiftId] })],
);

export const attScheduleTemplates = pgTable('att_schedule_templates', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
  kind: text('kind').$type<'WEEK' | 'CYCLE'>().notNull(),
  cycleDays: integer('cycle_days').notNull().default(7),
  anchorDate: day('anchor_date').notNull(),
  status: text('status').$type<ActiveStatus>().notNull().default('ACTIVE'),
});

// dayIndex: tuần là 1 (T2) đến 7 (CN), chu kỳ là 1 đến N. dayTemplateId rỗng là Nghỉ.
export const attScheduleTemplateDays = pgTable(
  'att_schedule_template_days',
  {
    scheduleId: integer('schedule_id').notNull().references(() => attScheduleTemplates.id, { onDelete: 'cascade' }),
    dayIndex: integer('day_index').notNull(),
    dayTemplateId: integer('day_template_id').references(() => attDayTemplates.id),
  },
  (t) => [primaryKey({ columns: [t.scheduleId, t.dayIndex] })],
);

export const attEmployeeModes = pgTable('att_employee_modes', {
  employeeId: integer('employee_id').primaryKey().references(() => employees.id),
  mode: text('mode').$type<WorkMode>().notNull(),
});

export const attSchedule = pgTable(
  'att_schedule',
  {
    id: serial('id').primaryKey(),
    employeeId: integer('employee_id').notNull().references(() => employees.id),
    date: day('date').notNull(),
    shiftId: integer('shift_id').notNull().references(() => attShifts.id),
    status: text('status').$type<'DRAFT' | 'PUBLISHED'>().notNull(),
    origin: text('origin').$type<'AUTO' | 'MANUAL'>().notNull(),
  },
  (t) => [unique('att_schedule_cell').on(t.employeeId, t.date, t.shiftId), index('idx_att_schedule_date').on(t.date)],
);

// "Hình thức chấm: Online" HR đánh dấu trên ô bảng phân ca (lịch Hybrid, chốt 25/12/2026): ngày đó chấm Online không cần đơn.
// Bảng riêng, không nằm trên dòng ca, để không mất khi ca tự động được sinh lại hoặc đơn đổi ca thay ca.
export const attOnlineDays = pgTable(
  'att_online_days',
  {
    employeeId: integer('employee_id').notNull().references(() => employees.id),
    date: day('date').notNull(),
  },
  (t) => [primaryKey({ columns: [t.employeeId, t.date] })],
);

export const attShiftChanges = pgTable('att_shift_changes', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  employeeId: integer('employee_id').notNull().references(() => employees.id),
  requestTypeId: integer('request_type_id').references(() => requestTypes.id),
  reason: text('reason').notNull(),
  status: text('status').$type<RequestStatus>().notNull().default('PENDING'),
  deciderId: integer('decider_id'),
  decidedAt: at('decided_at'),
  decisionReason: text('decision_reason'),
  createdAt: at('created_at').notNull(),
});

export const attShiftChangeDays = pgTable('att_shift_change_days', {
  id: serial('id').primaryKey(),
  requestId: integer('request_id').notNull().references(() => attShiftChanges.id, { onDelete: 'cascade' }),
  date: day('date').notNull(),
  dayTemplateId: integer('day_template_id').references(() => attDayTemplates.id),
  shiftId: integer('shift_id').references(() => attShifts.id),
});

export const attOverrides = pgTable(
  'att_overrides',
  {
    id: serial('id').primaryKey(),
    requestId: integer('request_id').notNull().references(() => attShiftChanges.id),
    employeeId: integer('employee_id').notNull().references(() => employees.id),
    date: day('date').notNull(),
    shiftId: integer('shift_id').notNull().references(() => attShifts.id),
  },
  (t) => [index('idx_att_overrides').on(t.employeeId, t.date)],
);

export const attPunches = pgTable(
  'att_punches',
  {
    id: serial('id').primaryKey(),
    employeeId: integer('employee_id').notNull().references(() => employees.id),
    at: at('at').notNull(),
    source: text('source').$type<PunchSource>().notNull(),
    kind: text('kind').$type<PunchKind>(),
    ip: text('ip'),
    lat: doublePrecision('lat'),
    lng: doublePrecision('lng'),
    place: text('place'),
    distance: integer('distance'),
    device: text('device'),
    photoFileId: integer('photo_file_id'),
    refType: text('ref_type'),
    refId: integer('ref_id'),
    createdAt: at('created_at').notNull(),
  },
  (t) => [index('idx_att_punches').on(t.employeeId, t.at)],
);

export const attResults = pgTable(
  'att_results',
  {
    id: serial('id').primaryKey(),
    employeeId: integer('employee_id').notNull().references(() => employees.id),
    date: day('date').notNull(),
    shiftId: integer('shift_id').notNull().references(() => attShifts.id),
    checkIn: text('check_in'),
    checkOut: text('check_out'),
    lateMinutes: integer('late_minutes').notNull().default(0),
    earlyMinutes: integer('early_minutes').notNull().default(0),
    workValue: doublePrecision('work_value').notNull().default(0),
    normValue: doublePrecision('norm_value').notNull().default(0),
    status: text('status').$type<ResultStatus>().notNull(),
    leaveCode: text('leave_code'),
    onsite: boolean('onsite').notNull().default(false),
    adjusted: boolean('adjusted').notNull().default(false),
    final: boolean('final').notNull().default(false),
    notified: boolean('notified').notNull().default(false),
  },
  (t) => [unique('att_results_cell').on(t.employeeId, t.date, t.shiftId), index('idx_att_results_date').on(t.date)],
);

export const attAdjustments = pgTable('att_adjustments', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  employeeId: integer('employee_id').notNull().references(() => employees.id),
  requestTypeId: integer('request_type_id').references(() => requestTypes.id),
  date: day('date').notNull(),
  shiftId: integer('shift_id').notNull().references(() => attShifts.id),
  kind: text('kind').$type<AdjustmentKind>().notNull(),
  checkIn: text('check_in'),
  checkOut: text('check_out'),
  reason: text('reason').notNull(),
  status: text('status').$type<RequestStatus>().notNull().default('PENDING'),
  direct: boolean('direct').notNull().default(false),
  deciderId: integer('decider_id'),
  decidedAt: at('decided_at'),
  decisionReason: text('decision_reason'),
  createdBy: text('created_by').notNull(),
  createdAt: at('created_at').notNull(),
});

// Đơn đi muộn, về sớm (chủ dự án chốt 13/12/2026): duyệt xong thì số phút đăng ký không tính muộn / sớm ở ca đó.
export const attLateEarly = pgTable('att_late_early', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  employeeId: integer('employee_id').notNull().references(() => employees.id),
  requestTypeId: integer('request_type_id').references(() => requestTypes.id),
  date: day('date').notNull(),
  shiftId: integer('shift_id').notNull().references(() => attShifts.id),
  kind: text('kind').$type<LateEarlyKind>().notNull(),
  minutes: integer('minutes').notNull(),
  reason: text('reason').notNull(),
  status: text('status').$type<RequestStatus>().notNull().default('PENDING'),
  deciderId: integer('decider_id'),
  decidedAt: at('decided_at'),
  decisionReason: text('decision_reason'),
  createdAt: at('created_at').notNull(),
});

export const attOtRequests = pgTable('att_ot_requests', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  employeeId: integer('employee_id').notNull().references(() => employees.id),
  requestTypeId: integer('request_type_id').references(() => requestTypes.id),
  date: day('date').notNull(),
  startTime: text('start_time').notNull(),
  endTime: text('end_time').notNull(),
  reason: text('reason').notNull(),
  // Ngày đi muộn, về sớm mà giờ OT này làm bù (khi công ty hoặc loại đơn bật làm bù).
  makeupDate: day('makeup_date'),
  status: text('status').$type<RequestStatus>().notNull().default('PENDING'),
  deciderId: integer('decider_id'),
  decidedAt: at('decided_at'),
  decisionReason: text('decision_reason'),
  createdById: integer('created_by_id'),
  createdAt: at('created_at').notNull(),
});

export const attOtActuals = pgTable(
  'att_ot_actuals',
  {
    id: serial('id').primaryKey(),
    employeeId: integer('employee_id').notNull().references(() => employees.id),
    date: day('date').notNull(),
    requestId: integer('request_id').references(() => attOtRequests.id),
    // minutes: phút OT được tính; makeupMinutes: phút đã bù vào đi muộn, về sớm của ngày làm bù, không tính OT.
    minutes: integer('minutes').notNull(),
    makeupMinutes: integer('makeup_minutes').notNull().default(0),
    otType: text('ot_type').$type<OtType>().notNull(),
  },
  (t) => [index('idx_att_ot_actuals').on(t.employeeId, t.date)],
);

export const attTimesheetEdits = pgTable(
  'att_timesheet_edits',
  {
    id: serial('id').primaryKey(),
    employeeId: integer('employee_id').notNull().references(() => employees.id),
    date: day('date').notNull(),
    field: text('field').$type<'WORK' | 'OT'>().notNull(),
    systemValue: doublePrecision('system_value').notNull(),
    value: doublePrecision('value').notNull(),
    reason: text('reason').notNull(),
    actorName: text('actor_name').notNull(),
    at: at('at').notNull(),
    needsReview: boolean('needs_review').notNull().default(false),
  },
  (t) => [unique('att_timesheet_edit_cell').on(t.employeeId, t.date, t.field)],
);

export const attPeriods = pgTable('att_periods', {
  id: serial('id').primaryKey(),
  startDate: day('start_date').notNull().unique(),
  endDate: day('end_date').notNull(),
  status: text('status').$type<'OPEN' | 'CLOSED'>().notNull().default('OPEN'),
  closedAt: at('closed_at'),
  closedBy: text('closed_by'),
  reopenReason: text('reopen_reason'),
  // ATT-06: HR mở đợt xác nhận bảng công sau khi kỳ kết thúc; quá hạn thì người chưa xác nhận coi như đồng ý.
  confirmDeadline: day('confirm_deadline'),
  confirmOpenedAt: at('confirm_opened_at'),
  confirmOpenedBy: text('confirm_opened_by'),
});

// ATT-06: có dòng nghĩa là nhân viên đã xác nhận bảng công của kỳ.
export const attConfirmations = pgTable(
  'att_confirmations',
  {
    periodId: integer('period_id').notNull().references(() => attPeriods.id),
    employeeId: integer('employee_id').notNull().references(() => employees.id),
    confirmedAt: at('confirmed_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.periodId, t.employeeId] })],
);

// ATT-06: nhân viên báo ngày sai trong bảng công; HR sửa nếu cần rồi đánh dấu đã xử lý kèm trả lời.
export const attFeedback = pgTable(
  'att_feedback',
  {
    id: serial('id').primaryKey(),
    periodId: integer('period_id').notNull().references(() => attPeriods.id),
    employeeId: integer('employee_id').notNull().references(() => employees.id),
    dates: jsonb('dates').$type<string[]>().notNull(),
    content: text('content').notNull(),
    status: text('status').$type<'OPEN' | 'RESOLVED'>().notNull().default('OPEN'),
    reply: text('reply'),
    resolvedBy: text('resolved_by'),
    resolvedAt: at('resolved_at'),
    createdAt: at('created_at').notNull(),
  },
  (t) => [index('idx_att_feedback_period').on(t.periodId)],
);

export const attImports = pgTable('att_imports', {
  id: serial('id').primaryKey(),
  fileId: integer('file_id').notNull(),
  fileName: text('file_name').notNull(),
  total: integer('total').notNull(),
  okCount: integer('ok_count').notNull(),
  errorCount: integer('error_count').notNull(),
  status: text('status').$type<'PREVIEW' | 'DONE'>().notNull().default('PREVIEW'),
  resultFileId: integer('result_file_id'),
  createdBy: text('created_by').notNull(),
  createdAt: at('created_at').notNull(),
});

export type Shift = typeof attShifts.$inferSelect;
export type Punch = typeof attPunches.$inferSelect;
export type Result = typeof attResults.$inferSelect;
export type OtRequest = typeof attOtRequests.$inferSelect;
export type Adjustment = typeof attAdjustments.$inferSelect;
export type LateEarly = typeof attLateEarly.$inferSelect;
export type ShiftChange = typeof attShiftChanges.$inferSelect;
export type Period = typeof attPeriods.$inferSelect;
export type Feedback = typeof attFeedback.$inferSelect;

// Khóa API cho máy chấm công / phần mềm bên thứ 3 đẩy lượt chấm (chế độ máy chấm công). Chỉ lưu mã băm, khóa hiện một lần lúc tạo.
export const attDeviceKeys = pgTable('att_device_keys', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  prefix: text('prefix').notNull(),
  keyHash: text('key_hash').notNull().unique(),
  status: text('status').$type<'ACTIVE' | 'REVOKED'>().notNull().default('ACTIVE'),
  createdBy: text('created_by').notNull(),
  createdAt: at('created_at').notNull(),
  lastUsedAt: at('last_used_at'),
  revokedAt: at('revoked_at'),
});
