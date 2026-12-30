import { addDays, today } from '../../shared/clock.ts';
import type { EventBus } from '../../shared/events.ts';
import { guardFiles } from '../../shared/files.ts';
import type { Notifier } from '../../shared/notifier.ts';
import type { Job } from '../../shared/scheduler.ts';
import { defineSettings, isSaved, saveSetting, setting } from '../../shared/settings.ts';
import { createApprovalController, has, inScope, type AttendancePort, type ApprovalType, type CoreApi } from '../core/index.ts';
import { attEffects } from './effects/index.ts';
import { otLimitsFor } from './services/ot-limits.ts';
import { createCalendarController } from './controllers/calendar.controller.ts';
import { createConfirmationController } from './controllers/confirmation.controller.ts';
import { createDeviceController } from './controllers/device.controller.ts';
import { createPeriodController } from './controllers/period.controller.ts';
import { createPeriodReportController } from './controllers/period-report.controller.ts';
import { createPunchController } from './controllers/punch.controller.ts';
import { createAttTools } from './controllers/agent-tools.ts';
import { createLateEarlyController } from './controllers/late-early.controller.ts';
import { createRequestController } from './controllers/request.controller.ts';
import { createScheduleController } from './controllers/schedule.controller.ts';
import { createShiftController } from './controllers/shift.controller.ts';
import { createTimesheetController } from './controllers/timesheet.controller.ts';
import { createAttRoutes, createDeviceIngestRoutes } from './routes.ts';
import { createCalendarService } from './services/calendar.service.ts';
import { createConfirmationService } from './services/confirmation.service.ts';
import { createDeviceService } from './services/device.service.ts';
import { createOverviewService } from './services/overview.service.ts';
import { createPeriodService } from './services/period.service.ts';
import { createPeriodReportService } from './services/period-report.service.ts';
import type { AbsencePort, LocationPort } from './ports.ts';
import { createProcessingService } from './services/processing.service.ts';
import { createOnlineService } from './services/online.service.ts';
import { createPunchService } from './services/punch.service.ts';
import * as requestRepo from './models/request.repo.ts';
import { createLateEarlyService } from './services/late-early.service.ts';
import { createAdjustmentService } from './services/adjustment.service.ts';
import { createOtService } from './services/ot.service.ts';
import { createShiftChangeService } from './services/shift-change.service.ts';
import * as schedule from './models/schedule.repo.ts';
import { createScheduleService } from './services/schedule.service.ts';
import * as shiftRepo from './models/shift.repo.ts';
import { createShiftService } from './services/shift.service.ts';
import { createTimesheetService } from './services/timesheet.service.ts';

export type { AbsencePort, GeoPosition, LocationPort } from './ports.ts';
export type { Absence, DayType } from './models/policy.ts';
export { sessionOf, windowOf } from './models/policy.ts';

const SOURCE = 'Nguồn chấm công';
const ADJUST = 'Điều chỉnh, đổi ca';
const OT = 'Làm thêm giờ';
const LATE_EARLY = 'Đi muộn, về sớm';
const GENERAL = 'Chung';

defineSettings('att', [
  { key: 'att.weekly_off', label: 'Ngày nghỉ hằng tuần', type: 'multi', group: GENERAL, default: [6, 7], options: [
    { value: 1, label: 'Thứ 2' }, { value: 2, label: 'Thứ 3' }, { value: 3, label: 'Thứ 4' }, { value: 4, label: 'Thứ 5' },
    { value: 5, label: 'Thứ 6' }, { value: 6, label: 'Thứ 7' }, { value: 7, label: 'Chủ nhật' },
  ] },
  { key: 'att.period_start', label: 'Ngày bắt đầu kỳ công', type: 'number', group: GENERAL, min: 1, max: 28, default: 1 },
  { key: 'att.deduct_minutes', label: 'Trừ công theo phút đi muộn, về sớm', type: 'bool', group: GENERAL, default: true },
  { key: 'att.bulk_max_months', label: 'Phân ca hàng loạt: khoảng tối đa', type: 'number', group: GENERAL, min: 1, max: 12, default: 12, unit: 'tháng' },
  { key: 'att.bulk_warn_months', label: 'Phân ca hàng loạt: ngưỡng cảnh báo', type: 'number', group: GENERAL, min: 1, max: 12, default: 3, unit: 'tháng' },
  { key: 'att.punch_camera', label: 'Bắt buộc chụp ảnh khi chấm công', type: 'bool', group: SOURCE, default: false, help: 'Chỉ áp dụng khi Admin chọn chấm công trên hệ thống. Ảnh để HR, quản lý đối chiếu, hệ thống không nhận diện khuôn mặt' },
  { key: 'att.office_max_days_month', label: 'Tại văn phòng: số ngày làm từ xa tối đa mỗi tháng', type: 'number', group: SOURCE, min: 0, max: 31, default: 0, unit: 'ngày', help: 'Tính đơn Làm việc từ xa chờ duyệt và đã duyệt trong tháng dương lịch, nửa ngày tính 0,5; HR tạo hộ không giới hạn. 0 là không giới hạn' },
  { key: 'att.hybrid_mode', label: 'Nhân viên Hybrid làm từ xa', type: 'select', group: SOURCE, default: 'SCHEDULE', options: [
    { value: 'SCHEDULE', label: 'Theo lịch và đơn' }, { value: 'FREE', label: 'Tự do mọi ngày' },
  ], help: 'Theo lịch và đơn: chấm Online vào ngày HR đặt hình thức chấm Online trên bảng phân ca hoặc có đơn Làm việc từ xa đã duyệt. Tự do mọi ngày: chấm Online mọi ngày như người Từ xa' },
  { key: 'att.hybrid_max_days', label: 'Hybrid: số ngày làm từ xa tự đăng ký tối đa mỗi tuần', type: 'number', group: SOURCE, min: 0, max: 7, default: 0, unit: 'ngày', help: 'Chỉ áp dụng khi Theo lịch và đơn. Tính đơn Làm việc từ xa chờ duyệt và đã duyệt, nửa ngày tính 0,5; HR tạo hộ không giới hạn. 0 là không giới hạn' },
  { key: 'att.source_gps', label: 'Bật chấm công GPS khi đi công tác', type: 'bool', group: SOURCE, default: true },
  { key: 'att.ip_allow', label: 'Giới hạn IP cho chấm công trên web', type: 'list', group: SOURCE, default: [], help: 'Chỉ áp dụng khi chấm công trên hệ thống. Mỗi dòng một IP hoặc dải IP, để trống là không giới hạn' },
  { key: 'att.dedupe_minutes', label: 'Khoảng thời gian bỏ lượt chấm trùng', type: 'number', group: SOURCE, min: 1, max: 10, default: 2, unit: 'phút' },
  { key: 'att.retention_months', label: 'Thời gian giữ ảnh và vị trí chấm công', type: 'number', group: SOURCE, min: 1, max: 60, default: 12, unit: 'tháng', help: 'Quá hạn thì ảnh và tọa độ tự xóa, giờ vào ra và công vẫn giữ' },
  { key: 'att.adjust_deadline', label: 'Hạn tạo yêu cầu điều chỉnh', type: 'number', group: ADJUST, min: 0, max: 30, default: 3, unit: 'ngày' },
  { key: 'att.adjust_max', label: 'Số lần điều chỉnh tối đa mỗi kỳ', type: 'number', group: ADJUST, min: 0, max: 31, default: 3, help: '0 là không giới hạn' },
  { key: 'att.shift_change_deadline', label: 'Hạn tạo yêu cầu đổi ca', type: 'number', group: ADJUST, min: 0, max: 30, default: 1, unit: 'ngày trước' },
  { key: 'att.late_early_max', label: 'Số đơn đi muộn, về sớm tối đa mỗi kỳ', type: 'number', group: LATE_EARLY, min: 0, max: 31, default: 3, help: '0 là không giới hạn' },
  { key: 'att.late_early_minutes', label: 'Số phút tối đa mỗi đơn', type: 'number', group: LATE_EARLY, min: 1, max: 240, default: 60, unit: 'phút', help: 'Hạn tạo đơn theo Hạn tạo yêu cầu điều chỉnh' },
  { key: 'att.ot_pre_approval', label: 'Làm thêm giờ phải được duyệt trước', type: 'bool', group: OT, default: true },
  { key: 'att.ot_makeup', label: 'Cho dùng giờ làm thêm để bù đi muộn, về sớm', type: 'bool', group: OT, default: false, help: 'Đơn làm thêm giờ có thêm ô Làm bù cho ngày; từng loại đơn làm thêm giờ bật hoặc tắt riêng được' },
  { key: 'att.ot_late_days', label: 'Cho phép tạo đơn bổ sung sau khi làm thêm', type: 'number', group: OT, min: 0, max: 7, default: 1, unit: 'ngày' },
  { key: 'att.ot_min', label: 'Thời lượng làm thêm tối thiểu', type: 'number', group: OT, min: 0, max: 120, default: 30, unit: 'phút' },
  { key: 'att.ot_round', label: 'Làm tròn xuống theo bội số', type: 'select', group: OT, default: 15, options: [
    { value: 1, label: '1 phút' }, { value: 15, label: '15 phút' }, { value: 30, label: '30 phút' }, { value: 60, label: '60 phút' },
  ] },
  { key: 'att.ot_limit_workday', label: 'Giới hạn giờ làm thêm ngày làm việc', type: 'number', group: OT, min: 0, max: 12, default: 4, unit: 'giờ' },
  { key: 'att.ot_limit_offday', label: 'Giới hạn giờ làm thêm ngày nghỉ', type: 'number', group: OT, min: 0, max: 12, default: 12, unit: 'giờ' },
  { key: 'att.ot_limit_month', label: 'Giới hạn giờ làm thêm tháng', type: 'number', group: OT, min: 0, max: 60, default: 40, unit: 'giờ' },
  { key: 'att.ot_limit_year', label: 'Giới hạn giờ làm thêm năm', type: 'number', group: OT, min: 0, max: 300, default: 200, unit: 'giờ' },
  { key: 'att.ot_limit_month_part', label: 'Giới hạn giờ làm thêm tháng (bán thời gian)', type: 'number', group: OT, min: 0, max: 60, default: 40, unit: 'giờ' },
  { key: 'att.ot_limit_year_part', label: 'Giới hạn giờ làm thêm năm (bán thời gian)', type: 'number', group: OT, min: 0, max: 300, default: 200, unit: 'giờ' },
]);

// Cài sẵn lịch "Hành chính". Cửa sổ chấm công giữa trưa là 30 phút vì 60/60 làm hai ca chồng nhau (BR-ATT-03).
async function seedDefaults() {
  // Hệ thống cũ tắt "Dùng trang Chấm công" nghĩa là dùng máy: chuyển sang cách thu thập do Admin chọn.
  if (!isSaved('core.attendance_mode') && isSaved('att.source_web') && setting<boolean>('att.source_web') === false) await saveSetting('core.attendance_mode', 'DEVICE');
  if (await shiftRepo.countShifts()) return;
  const common = { breakStart: null, breakEnd: null, workValue: 0.5, flexMinutes: 5, color: null };
  const morning = await shiftRepo.insertShift({ ...common, code: 'SA', name: 'Ca sáng', startTime: '08:00', endTime: '12:00', earlyWindow: 60, lateWindow: 30 });
  const afternoon = await shiftRepo.insertShift({ ...common, code: 'CH', name: 'Ca chiều', startTime: '13:00', endTime: '17:00', earlyWindow: 30, lateWindow: 60 });
  const dayTemplateId = await shiftRepo.saveDayTemplate(null, 'Hành chính', [morning.id, afternoon.id]);
  const days = [1, 2, 3, 4, 5, 6, 7].map((dayIndex) => ({ dayIndex, dayTemplateId: dayIndex <= 5 ? dayTemplateId : null }));
  const scheduleId = await shiftRepo.saveScheduleTemplate(null, { name: 'Hành chính', kind: 'WEEK', cycleDays: 7, anchorDate: today(), days });
  await saveSetting('att.work_mode', 'FIXED');
  await saveSetting('att.default_schedule', scheduleId);
}

interface Deps {
  core: CoreApi;
  absence: AbsencePort;
  location: LocationPort;
  events: EventBus;
  notifier: Notifier;
}

export type AttApi = ReturnType<typeof createAttModule>['api'];

export function createAttModule({ core, absence, location, events, notifier }: Deps) {
  for (const [base, spec] of Object.entries(attEffects)) core.registerEffect(base as ApprovalType, spec);
  core.registerTypeUsage(requestRepo.typeUsed);
  const activeEmployeeIds = async () => (await core.activeEmployees()).map((e) => e.id);
  const calendar = createCalendarService({ events });
  const periods = createPeriodService({ absence, notifier, activeEmployeeIds });
  const processing = createProcessingService({ core, absence, calendar, notifier });
  const shiftService = createShiftService();
  const scheduleService = createScheduleService({ core, absence, calendar, periods, processing, shiftService, events, notifier });
  const deps = { core, absence, calendar, periods, processing, scheduleService, notifier };
  const shiftChanges = createShiftChangeService(deps);
  const adjustments = createAdjustmentService(deps);
  const ot = createOtService(deps);
  const lateEarly = createLateEarlyService({ core, periods, processing, notifier });
  const online = createOnlineService({ core, absence });
  const punchService = createPunchService({ core, absence, location, periods, processing, online });
  const timesheet = createTimesheetService({ core, absence, calendar, periods, online });
  const confirmations = createConfirmationService({ timesheet, notifier });
  const periodReport = createPeriodReportService({ timesheet, absence, periods });
  const overview = createOverviewService({ core, periods });
  const devices = createDeviceService({ punchService });

  events.on('employee.changed', ({ employeeId, from }) => scheduleService.onEmployeeChanged(employeeId, from));
  events.on('calendar.changed', ({ dates }) => scheduleService.onCalendarChanged(dates));
  events.on('leave.changed', ({ employeeId, dates }) => processing.processDays(employeeId, dates));
  events.on('onsite.changed', async ({ employeeIds, dates }) => {
    for (const employeeId of employeeIds) await processing.processDays(employeeId, dates);
  });
  events.on('punch.gps', (punch) => punchService.addGpsPunch(punch));
  events.on('employee.resigned', async ({ employeeId, date }) => {
    await shiftChanges.cancelAfterResignation(employeeId, date);
    await adjustments.cancelAfterResignation(employeeId);
    await ot.cancelAfterResignation(employeeId, date);
    await lateEarly.cancelAfterResignation(employeeId, date);
  });

  events.on('employee.anonymized', ({ employeeId }) => punchService.purgeLocations(employeeId));

  // Ảnh chấm công là của nhân viên, chỉ người xem được lượt chấm của họ mới mở được.
  guardFiles('att-punch', (actor, employeeId) => inScope(actor, 'att.punch', employeeId));
  // File chấm công của cả công ty: chỉ người được nhập file đọc được.
  guardFiles('att-import', (actor) => has(actor, 'att.import'));

  // Nhắc người duyệt yêu cầu chờ quá 2 ngày làm việc (NTF-ATT-06) nằm ở module home để gom chung các loại.
  const jobs: Job[] = [
    { name: 'att.schedule', run: scheduleService.runDailyJobs },
    // Tạo kết quả cho ca hôm nay ngay khi sang ngày hoặc bật server, để Tổng quan không trống tới nhịp 5 phút đầu tiên.
    { name: 'att.today', run: processing.finalizeDue },
    { name: 'att.retention', run: punchService.purgeLocations },
    { name: 'att.finalize', everyMinutes: 5, run: processing.finalizeDue },
  ];

  // container.ts nối vào PunchProfilePort của CORE (hồ sơ đăng nhập).
  const punching = { profile: punchService.profile };
  const attendance: AttendancePort = { isDateClosed: periods.isDateClosed, hasAttendanceData: punchService.hasAttendanceData };

  // MVC: controller nhận service, routes.ts nối URL vào controller.
  const controllers = {
    calendar: createCalendarController({ calendar }),
    shift: createShiftController({ shiftService, scheduleService }),
    schedule: createScheduleController({ scheduleService }),
    punch: createPunchController({ punchService, timesheet }),
    request: createRequestController({ shiftChanges, adjustments, ot }),
    lateEarly: createLateEarlyController({ lateEarly }),
    approvals: {
      'shift-changes': createApprovalController(shiftChanges),
      adjustments: createApprovalController(adjustments),
      ot: createApprovalController(ot),
      'late-early': createApprovalController(lateEarly),
    },
    timesheet: createTimesheetController({ timesheet }),
    period: createPeriodController({ periods, confirmations }),
    confirmation: createConfirmationController({ confirmations }),
    device: createDeviceController({ devices }),
    periodReport: createPeriodReportController({ periodReport }),
  };

  return {
    seed: async () => {
      await seedDefaults();
      if (setting('att.default_schedule')) await scheduleService.generateFixed(null, today(), addDays(today(), 45));
    },
    router: createAttRoutes(controllers),
    // Máy chấm công / phần mềm bên thứ 3 đẩy lượt chấm bằng khóa API, không qua đăng nhập.
    deviceRouter: createDeviceIngestRoutes(controllers.device),
    jobs,
    attendance,
    punching,
    // ATT mục 9.1: tool cho AI HR Agent.
    tools: createAttTools({ core, scheduleService, timesheet, periodReport, shiftChanges, adjustments, ot }),
    services: { calendar, periods, processing, shiftService, scheduleService, punchService, shiftChanges, adjustments, ot, lateEarly, timesheet, confirmations, devices, periodReport },
    api: {
      // LVO gom đơn sửa công cho màn Đơn từ.
      requestLists: { adjustments: adjustments.list, shiftChanges: shiftChanges.list, ot: ot.list, lateEarly: lateEarly.list },
      otLimitsFor,
      alwaysOnline: online.alwaysOnline,
      dayTypeResolver: calendar.resolver,
      effectiveShifts: schedule.effectiveShifts,
      lastScheduledDay: schedule.lastScheduledDay,
      isOnlineDay: schedule.isOnlineDay,
      effectiveInRange: schedule.effectiveInRange,
      withoutSchedule: schedule.withoutSchedule,
      findShift: shiftRepo.findShift,
      pendingShiftChangeDays: requestRepo.pendingShiftChangeDaysInRange,
      async shiftChange(id: number) {
        const request = await requestRepo.findShiftChange(id);
        return request ? { ...request, dates: (await requestRepo.shiftChangeDays(id)).map((d) => d.date) } : undefined;
      },
      assertOpen: periods.assertOpen,
      isDateClosed: periods.isDateClosed,
      gpsEnabled: () => setting<boolean>('att.source_gps'),
      todaySummary: timesheet.todaySummary,
      timesheetRows: timesheet.list,
      previousPeriod: (from: string) => periods.rangeOf(addDays(from, -1)),
      myToday: timesheet.myToday,
      // Trang Tổng quan: HOME-02, HOME-03, SHR-04 và tiến độ xác nhận bảng công (ATT-06).
      todayPeople: overview.todayPeople,
      presenceByDay: overview.presenceByDay,
      missingShifts: overview.missingShifts,
      otMinutes: overview.otMinutes,
      workedDates: overview.workedDates,
      myConfirmations: confirmations.mine,
      async openConfirmations(actor: Parameters<typeof confirmations.summary>[0]) {
        const opened = (await periods.list()).filter((p) => p.status === 'OPEN' && p.confirmOpenedAt);
        return Promise.all(opened.map(async (p) => ({ period: p, ...(await confirmations.summary(actor, p.id)) })));
      },
      calendarView: timesheet.calendarView,
    },
  };
}
