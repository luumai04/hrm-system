import type { Geocoder } from '../../shared/adapters/geocoder.ts';
import type { EventBus } from '../../shared/events.ts';
import { guardFiles } from '../../shared/files.ts';
import type { Notifier } from '../../shared/notifier.ts';
import type { Job } from '../../shared/scheduler.ts';
import { defineSettings } from '../../shared/settings.ts';
import type { AbsencePort, AttApi, LocationPort } from '../att/index.ts';
import { createApprovalController, defaultWorkflowId, requestTypeWorkflowIds, separateWorkflows, type ApprovalType, type CoreApi, type LeavePort } from '../core/index.ts';
import { lvoEffects } from './effects/index.ts';
import { createLvoTools } from './controllers/agent-tools.ts';
import { createBalanceController } from './controllers/balance.controller.ts';
import { createLeaveTypeController } from './controllers/leave-type.controller.ts';
import { createLeaveFormService } from './services/leave-form.service.ts';
import { createLeaveController } from './controllers/leave.controller.ts';
import { createLocationController } from './controllers/location.controller.ts';
import { createOnsiteController } from './controllers/onsite.controller.ts';
import { createRequestCenterController } from './controllers/request-center.controller.ts';
import { createRequestCenterService } from './services/request-center.service.ts';
import { createAbsenceRequests } from './services/request-groups/absence.ts';
import { createAttendanceRequests } from './services/request-groups/attendance.ts';
import { createLocationRequests } from './services/request-groups/location.ts';
import { createHrRequests } from './services/request-groups/hr.ts';
import { createProposalRequests } from './services/request-groups/proposal.ts';
import { createLeaveReportController } from './controllers/leave-report.controller.ts';
import { createStaffingController } from './controllers/staffing.controller.ts';
import { createLvoRoutes } from './routes.ts';
import { createBalanceService } from './services/balance.service.ts';
import * as leaveRepo from './models/leave.repo.ts';
import { isDayMonth } from './models/policy.ts';
import { createLeaveTypeService } from './services/leave-type.service.ts';
import { createLeaveService } from './services/leave.service.ts';
import { createLocationService } from './services/location.service.ts';
import * as onsiteRepo from './models/onsite.repo.ts';
import { createOnsiteService } from './services/onsite.service.ts';
import { createLeaveReportService } from './services/leave-report.service.ts';
import { createStaffingService } from './services/staffing.service.ts';

const LEAVE = 'Chính sách phép';
const ONSITE = 'Công tác và GPS';

defineSettings('lvo', [
  { key: 'lvo.annual_days', label: 'Số ngày phép năm cơ bản', type: 'number', group: LEAVE, min: 0, max: 30, step: 0.5, default: 12, unit: 'ngày' },
  { key: 'lvo.seniority_days', label: 'Cộng phép theo thâm niên', type: 'number', group: LEAVE, min: 0, max: 5, default: 1, unit: 'ngày' },
  { key: 'lvo.seniority_years', label: 'Mỗi đủ số năm thâm niên', type: 'number', group: LEAVE, min: 1, max: 10, default: 5, unit: 'năm' },
  { key: 'lvo.grant_method', label: 'Cách cấp phép', type: 'select', group: LEAVE, default: 'MONTHLY', options: [{ value: 'MONTHLY', label: 'Cộng dồn hằng tháng' }, { value: 'YEARLY', label: 'Cấp đủ đầu năm' }] },
  { key: 'lvo.probation_use', label: 'Được dùng phép năm khi thử việc', type: 'bool', group: LEAVE, default: false },
  { key: 'lvo.allow_overdraw', label: 'Cho phép dùng vượt số dư', type: 'bool', group: LEAVE, default: false },
  { key: 'lvo.carry_max', label: 'Số ngày chuyển phép tối đa', type: 'number', group: LEAVE, min: 0, max: 30, default: 5, unit: 'ngày' },
  { key: 'lvo.carry_expiry', label: 'Hạn dùng phép năm trước chuyển sang', type: 'text', group: LEAVE, default: '30/06', help: 'Dạng ngày/tháng, ví dụ 30/06', check: isDayMonth },
  { key: 'lvo.default_radius', label: 'Bán kính mặc định của địa điểm', type: 'number', group: ONSITE, min: 50, max: 1000, default: 200, unit: 'm' },
  { key: 'lvo.gps_accuracy', label: 'Độ chính xác GPS tối đa chấp nhận', type: 'number', group: ONSITE, min: 10, max: 500, default: 100, unit: 'm', help: 'Áp dụng cho cả chấm công hằng ngày và công tác' },
  { key: 'lvo.onsite_deadline', label: 'Hạn tạo đơn công tác', type: 'number', group: ONSITE, min: 0, max: 30, default: 1, unit: 'ngày trước' },
]);

// Nghỉ phép năm là loại gốc của đơn nghỉ: không ngừng, không xóa.
const ANNUAL_CODE = 'P';
const SYSTEM_TYPES = [
  { code: 'P', name: 'Nghỉ phép năm', paid: true, deductAnnual: true, requireAttachment: false, backdateDays: 0, description: null },
  { code: 'KL', name: 'Nghỉ không lương', paid: false, deductAnnual: false, requireAttachment: false, backdateDays: 0, description: null },
  { code: 'VR', name: 'Nghỉ việc riêng có lương', paid: true, deductAnnual: false, requireAttachment: false, backdateDays: 7, description: 'Kết hôn 3 ngày, con kết hôn 1 ngày, tang 3 ngày.' },
  { code: 'OM', name: 'Nghỉ ốm', paid: false, deductAnnual: false, requireAttachment: true, backdateDays: 3, description: 'Đăng ký ngày đã qua tối đa 3 ngày.' },
  // Ngày sinh không hẹn trước được nên cho gửi lùi; trợ cấp do bảo hiểm xã hội chi trả nên không tính công (chủ dự án chốt 02/01/2027).
  { code: 'TS', name: 'Nghỉ thai sản', paid: false, deductAnnual: false, allowHalfDay: false, requireAttachment: false, backdateDays: 7, description: 'Bảo hiểm xã hội chi trả, không tính công.' },
  // Tính là đi làm. WFH vẫn phải chấm Online (công ty tắt được); đào tạo, hội nghị không cần chấm. Cần xác thực GPS tại địa điểm thì dùng Onsite.
  { code: 'WFH', name: 'Làm việc từ xa', paid: true, deductAnnual: false, countsAsWork: true, remoteWork: true, requirePunch: true, requireAttachment: false, backdateDays: 0, description: null },
  { code: 'DT', name: 'Đào tạo', paid: true, deductAnnual: false, countsAsWork: true, requireAttachment: false, backdateDays: 0, description: null },
  { code: 'HN', name: 'Hội nghị, hội thảo', paid: true, deductAnnual: false, countsAsWork: true, requireAttachment: false, backdateDays: 0, description: null },
];

interface Deps {
  core: CoreApi;
  att: AttApi;
  events: EventBus;
  notifier: Notifier;
  geocoder: Geocoder;
}

export type LvoApi = ReturnType<typeof createLvoModule>['api'];

export function createLvoModule({ core, att, events, notifier, geocoder }: Deps) {
  for (const [base, spec] of Object.entries(lvoEffects)) core.registerEffect(base as ApprovalType, spec);
  core.registerTypeUsage(onsiteRepo.typeUsed);
  const balance = createBalanceService({ core, notifier });
  const leaves = createLeaveService({ core, att, balance, events, notifier });
  const onsite = createOnsiteService({ core, att, events, notifier });
  const locations = createLocationService();
  const staffing = createStaffingService({ core, att });
  const leaveForms = createLeaveFormService({ core });
  const types = createLeaveTypeService({ leaveForms });
  const leaveReport = createLeaveReportService({ core, att, balance });
  const requestCenter = createRequestCenterService([createAbsenceRequests({ leaves }), createLocationRequests({ onsite }), createAttendanceRequests(att.requestLists), createHrRequests(core.requestLists), createProposalRequests(core.requestLists)], core.customTypeNames);

  events.on('calendar.changed', ({ dates }) => leaves.recalcDays(dates));
  events.on('schedule.changed', ({ employeeId, dates }) => leaves.recalcDays(dates, employeeId));
  events.on('employee.resigned', async ({ employeeId, date }) => {
    await leaves.cancelAfterResignation(employeeId, date);
    await onsite.leaveAfterResignation(employeeId, date);
  });

  events.on('employee.rehired', ({ employeeId }) => balance.restart(employeeId));
  events.on('employee.anonymized', ({ employeeId }) => leaves.anonymize(employeeId));
  events.on('employee.anonymized', ({ employeeId }) => onsite.purgeLocations(employeeId));

  guardFiles('leave', leaves.canReadFile);

  const absence: AbsencePort = {
    absencesOn: leaveRepo.approvedDayOf,
    hasOnsite: async (employeeId, date) => (await onsiteRepo.approvedOnDate(employeeId, date)).length > 0,
    async relatedRequests(employeeId, date) {
      const leave = await leaveRepo.activeDaysInRange(employeeId, date, date);
      const trips = await onsiteRepo.relatedOnDate(employeeId, date);
      return [...leave.map((l) => ({ type: l.typeName, code: l.code, status: l.status })), ...trips.map((t) => ({ type: 'Công tác', ...t }))];
    },
    remoteRequestDays: async (employeeId, from, to) => (await leaveRepo.activeDaysInRange(employeeId, from, to)).filter((d) => d.remote).map((d) => ({ date: d.date, code: d.code })),
    typeNames: async () => (await leaveRepo.listTypes()).map((t) => ({ code: t.code, name: t.name })),
    async countPendingInRange(from, to) {
      return (await leaveRepo.pendingInRange(from, to)).length + (await onsiteRepo.pendingInRange(from, to)).length;
    },
  };

  const leave: LeavePort = { leftOnResign: balance.leftOnResign };
  const location: LocationPort = { matchSite: locations.matchSite, placeOf: locations.placeOf };
  // REC-04: container.ts nối vào AvailabilityPort của REC.
  const availability = { workingWindows: staffing.workingWindows };

  const jobs: Job[] = [
    { name: 'lvo.balance', run: balance.runDailyJobs },
    { name: 'lvo.onsite', run: onsite.runDailyJobs },
    { name: 'lvo.retention', run: () => onsite.purgeLocations() },
    { name: 'lvo.checkin-reminder', everyMinutes: 5, run: onsite.runCheckinReminders },
  ];

  return {
    seed: async () => {
      for (const type of SYSTEM_TYPES) {
        if (!(await leaveRepo.typeTaken(type.code, type.name))) await leaveRepo.insertType(type);
      }
      await leaveRepo.markSystemType(ANNUAL_CODE);
      // Mỗi loại nghỉ có quy trình riêng (chốt 24/12/2026): quy trình đang dùng chung với loại đơn hay loại nghỉ khác thì chép ra.
      await separateWorkflows(await leaveRepo.listTypes(), await requestTypeWorkflowIds(), await defaultWorkflowId('leave'), (id, workflowId) => leaveRepo.updateType(id, { workflowId }));
      // Loại nghỉ chưa có form thì dùng form mặc định của đơn nghỉ.
      await leaveForms.ensureForms();
    },
    // MVC: controller nhận service, routes.ts nối URL vào controller.
    router: createLvoRoutes({
      leaveType: createLeaveTypeController({ types, leaveForms }),
      balance: createBalanceController({ balance }),
      leave: createLeaveController({ leaves }),
      approvals: { leave: createApprovalController(leaves), onsite: createApprovalController(onsite) },
      location: createLocationController({ locations, geocoder }),
      onsite: createOnsiteController({ onsite }),
      staffing: createStaffingController({ staffing }),
      leaveReport: createLeaveReportController({ leaveReport }),
      requestCenter: createRequestCenterController({ requestCenter }),
    }),
    jobs,
    absence,
    leave,
    location,
    availability,
    // LVO mục 9.1: tool cho AI HR Agent.
    tools: createLvoTools({ balance, types, leaves, onsite, leaveReport, staffing }),
    services: { balance, leaves, leaveForms, onsite, locations, staffing, types, leaveReport, requestCenter },
    api: {
      balance: balance.myBalance,
      staffingWarning: staffing.warning,
      expiringCarry: leaveRepo.expiringCarry,
      absenceCalendar: staffing.calendar,
    },
  };
}
