import { boolean, doublePrecision, index, integer, jsonb, pgTable, primaryKey, serial, text, unique } from 'drizzle-orm/pg-core';
import { at, day } from '../../../shared/schema.ts';
import { approvalWorkflows, departments, employees, requestTypes, type ActiveStatus, type RequestStatus } from '../../core/models/schema.ts';
import type { LayoutItem } from '../../core/models/request-fields.ts';
import type { Binding, FormSchema } from '../../../shared/form/index.ts';
import { attShifts } from '../../att/models/schema.ts';
import type { DaySession, LedgerKind, OnsiteKind } from './policy.ts';

export const leaveTypes = pgTable('leave_types', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull().unique(),
  paid: boolean('paid').notNull(),
  deductAnnual: boolean('deduct_annual').notNull(),
  countsAsWork: boolean('counts_as_work').notNull().default(false),
  // Đơn làm việc từ xa: ngày được duyệt thì chấm Online được; người đã chấm Online không cần đơn này.
  remoteWork: boolean('remote_work').notNull().default(false),
  // Đơn tính là đi làm nhưng duyệt xong vẫn phải chấm công mới có công.
  requirePunch: boolean('require_punch').notNull().default(false),
  allowHalfDay: boolean('allow_half_day').notNull().default(true),
  noticeDays: integer('notice_days').notNull().default(1),
  backdateDays: integer('backdate_days').notNull().default(0),
  maxDays: doublePrecision('max_days'),
  requireAttachment: boolean('require_attachment').notNull().default(false),
  // Quy trình duyệt của loại nghỉ (LVO-04); null là quy trình mặc định của đơn nghỉ.
  workflowId: integer('workflow_id').references(() => approvalWorkflows.id),
  description: text('description'),
  status: text('status').$type<ActiveStatus>().notNull().default('ACTIVE'),
  isSystem: boolean('is_system').notNull().default(false),
  fields: jsonb('fields').$type<LayoutItem[]>().notNull().default([]),
});

// Phiên bản form của loại nghỉ, cùng cách đánh số với phiên bản form của loại đơn ở CORE.
export const leaveTypeVersions = pgTable(
  'leave_type_versions',
  {
    id: serial('id').primaryKey(),
    typeId: integer('type_id')
      .notNull()
      .references(() => leaveTypes.id),
    version: integer('version').notNull(),
    form: jsonb('form').$type<FormSchema>().notNull(),
    binding: jsonb('binding').$type<Binding>().notNull().default({}),
    effectConfig: jsonb('effect_config').$type<Record<string, string>>().notNull().default({}),
    createdByName: text('created_by_name').notNull(),
    createdAt: at('created_at').notNull(),
  },
  (t) => [unique('uq_leave_type_version').on(t.typeId, t.version)],
);

export const leaveBalances = pgTable(
  'leave_balances',
  {
    id: serial('id').primaryKey(),
    employeeId: integer('employee_id').notNull().references(() => employees.id),
    year: integer('year').notNull(),
    yearTotal: doublePrecision('year_total').notNull().default(0),
    granted: doublePrecision('granted').notNull().default(0),
    accruedMonth: integer('accrued_month').notNull().default(0),
    // Tháng cuối cùng còn là bán thời gian trong năm (0 là chưa từng) và số đã cấp trước đó: chuyển lại toàn thời gian thì cấp từ tháng sau như người mới vào.
    partTimeUntil: integer('part_time_until').notNull().default(0),
    grantBase: doublePrecision('grant_base').notNull().default(0),
    carry: doublePrecision('carry').notNull().default(0),
    carryExpiry: day('carry_expiry'),
    carryUsed: doublePrecision('carry_used').notNull().default(0),
    carryExpired: doublePrecision('carry_expired').notNull().default(0),
    adjusted: doublePrecision('adjusted').notNull().default(0),
    used: doublePrecision('used').notNull().default(0),
  },
  (t) => [unique('leave_balance_year').on(t.employeeId, t.year)],
);

export const leaveLedger = pgTable(
  'leave_ledger',
  {
    id: serial('id').primaryKey(),
    employeeId: integer('employee_id').notNull().references(() => employees.id),
    year: integer('year').notNull(),
    at: at('at').notNull(),
    kind: text('kind').$type<LedgerKind>().notNull(),
    delta: doublePrecision('delta').notNull(),
    balanceAfter: doublePrecision('balance_after').notNull(),
    reference: text('reference'),
    note: text('note'),
  },
  (t) => [index('idx_leave_ledger').on(t.employeeId, t.year)],
);

export const leaveRequests = pgTable(
  'leave_requests',
  {
    id: serial('id').primaryKey(),
    code: text('code').notNull().unique(),
    employeeId: integer('employee_id').notNull().references(() => employees.id),
    typeId: integer('type_id').notNull().references(() => leaveTypes.id),
    fromDate: day('from_date').notNull(),
    toDate: day('to_date').notNull(),
    firstSession: text('first_session').$type<DaySession>().notNull().default('ALL'),
    lastSession: text('last_session').$type<DaySession>().notNull().default('ALL'),
    days: doublePrecision('days').notNull(),
    carryDays: doublePrecision('carry_days').notNull().default(0),
    reason: text('reason').notNull(),
    // Chép từ loại đơn lúc gửi, để HR đổi loại đơn không làm ngày đã qua bị tính lại.
    requirePunch: boolean('require_punch').notNull().default(false),
    // Phiên bản form lúc gửi; đơn tạo trước khi có form không có.
    formVersionId: integer('form_version_id').references(() => leaveTypeVersions.id),
    status: text('status').$type<RequestStatus>().notNull().default('PENDING'),
    deciderId: integer('decider_id'),
    decidedAt: at('decided_at'),
    decisionReason: text('decision_reason'),
    createdAt: at('created_at').notNull(),
  },
  (t) => [index('idx_leave_requests_employee').on(t.employeeId, t.fromDate)],
);

export const leaveRequestDays = pgTable(
  'leave_request_days',
  {
    id: serial('id').primaryKey(),
    requestId: integer('request_id').notNull().references(() => leaveRequests.id, { onDelete: 'cascade' }),
    date: day('date').notNull(),
    session: text('session').$type<DaySession>().notNull(),
    value: doublePrecision('value').notNull(),
  },
  (t) => [index('idx_leave_days_date').on(t.date)],
);

export const leaveHistory = pgTable('leave_history', {
  id: serial('id').primaryKey(),
  requestId: integer('request_id').notNull().references(() => leaveRequests.id, { onDelete: 'cascade' }),
  at: at('at').notNull(),
  actorName: text('actor_name').notNull(),
  action: text('action').notNull(),
  reason: text('reason'),
});

export const workLocations = pgTable('work_locations', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
  address: text('address').notNull(),
  lat: doublePrecision('lat').notNull(),
  lng: doublePrecision('lng').notNull(),
  radius: integer('radius').notNull(),
  forAttendance: boolean('for_attendance').notNull().default(false),
  status: text('status').$type<ActiveStatus>().notNull().default('ACTIVE'),
  createdBy: integer('created_by'),
});

export const onsiteRequests = pgTable('onsite_requests', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  employeeId: integer('employee_id').notNull().references(() => employees.id),
  requestTypeId: integer('request_type_id').references(() => requestTypes.id),
  kind: text('kind').$type<OnsiteKind>().notNull(),
  title: text('title').notNull(),
  locationId: integer('location_id').notNull().references(() => workLocations.id),
  fromDate: day('from_date').notNull(),
  toDate: day('to_date').notNull(),
  purpose: text('purpose').notNull(),
  status: text('status').$type<RequestStatus>().notNull().default('PENDING'),
  deciderId: integer('decider_id'),
  decidedAt: at('decided_at'),
  decisionReason: text('decision_reason'),
  createdAt: at('created_at').notNull(),
});

export const onsiteMembers = pgTable(
  'onsite_members',
  {
    requestId: integer('request_id').notNull().references(() => onsiteRequests.id, { onDelete: 'cascade' }),
    employeeId: integer('employee_id').notNull().references(() => employees.id),
  },
  (t) => [primaryKey({ columns: [t.requestId, t.employeeId] })],
);

export const gpsEvidence = pgTable(
  'gps_evidence',
  {
    id: serial('id').primaryKey(),
    employeeId: integer('employee_id').notNull().references(() => employees.id),
    onsiteId: integer('onsite_id').references(() => onsiteRequests.id),
    type: text('type').$type<'IN' | 'OUT'>().notNull(),
    at: at('at').notNull(),
    lat: doublePrecision('lat').notNull(),
    lng: doublePrecision('lng').notNull(),
    accuracy: doublePrecision('accuracy').notNull(),
    distance: doublePrecision('distance'),
    valid: boolean('valid').notNull(),
    reason: text('reason'),
  },
  (t) => [index('idx_gps_evidence').on(t.employeeId, t.at)],
);

// LVO-05: số người tối thiểu phải còn làm của một phòng ban; shiftId rỗng là áp dụng mọi ca, ngưỡng theo ca được ưu tiên.
export const staffingRules = pgTable(
  'staffing_rules',
  {
    id: serial('id').primaryKey(),
    departmentId: integer('department_id').notNull().references(() => departments.id),
    shiftId: integer('shift_id').references(() => attShifts.id),
    minStaff: integer('min_staff').notNull(),
    status: text('status').$type<ActiveStatus>().notNull().default('ACTIVE'),
    updatedBy: text('updated_by').notNull(),
    updatedAt: at('updated_at').notNull(),
  },
  (t) => [unique('uq_staffing_rule').on(t.departmentId, t.shiftId).nullsNotDistinct()],
);

export type LeaveType = typeof leaveTypes.$inferSelect;
export type StaffingRule = typeof staffingRules.$inferSelect;
export type LeaveRequest = typeof leaveRequests.$inferSelect;
export type LeaveBalance = typeof leaveBalances.$inferSelect;
export type OnsiteRequest = typeof onsiteRequests.$inferSelect;
export type WorkLocation = typeof workLocations.$inferSelect;
