import { Router } from 'express';
import { upload } from '../../shared/files.ts';
import { can, requireLogin, type ApprovalController } from '../core/index.ts';
import type { CalendarController } from './controllers/calendar.controller.ts';
import type { ConfirmationController } from './controllers/confirmation.controller.ts';
import type { DeviceController } from './controllers/device.controller.ts';
import type { LateEarlyController } from './controllers/late-early.controller.ts';
import type { PeriodController } from './controllers/period.controller.ts';
import type { PeriodReportController } from './controllers/period-report.controller.ts';
import type { PunchController } from './controllers/punch.controller.ts';
import type { RequestController } from './controllers/request.controller.ts';
import type { ScheduleController } from './controllers/schedule.controller.ts';
import type { ShiftController } from './controllers/shift.controller.ts';
import type { TimesheetController } from './controllers/timesheet.controller.ts';

export interface AttControllers {
  calendar: CalendarController;
  shift: ShiftController;
  schedule: ScheduleController;
  punch: PunchController;
  request: RequestController;
  lateEarly: LateEarlyController;
  approvals: Record<'shift-changes' | 'adjustments' | 'ot' | 'late-early', ApprovalController>;
  timesheet: TimesheetController;
  period: PeriodController;
  confirmation: ConfirmationController;
  device: DeviceController;
  periodReport: PeriodReportController;
}

// Mỗi dòng: URL, quyền, hàm của controller. Giữ thứ tự khai báo vì Express khớp route theo thứ tự.
export function createAttRoutes(c: AttControllers) {
  const router = Router();
  router.use('/att', requireLogin);

  router.get('/att/devices', can('att.device'), c.device.listKeys);
  router.post('/att/devices', can('att.device', 'create'), c.device.createKey);
  router.post('/att/devices/:id/revoke', can('att.device', 'update'), c.device.revokeKey);

  router.get('/att/calendar', can('att.calendar'), c.calendar.view);
  router.post('/att/calendar/periods', can('att.calendar', 'update'), c.calendar.createPeriod);
  router.put('/att/calendar/periods/:id', can('att.calendar', 'update'), c.calendar.updatePeriod);
  router.delete('/att/calendar/periods/:id', can('att.calendar', 'update'), c.calendar.deletePeriod);
  router.post('/att/calendar/init-year', can('att.calendar', 'update'), c.calendar.initYear);
  router.post('/att/calendar/compensations', can('att.calendar', 'update'), c.calendar.addCompensations);

  router.get('/att/shifts', can('att.setup'), c.shift.listShifts);
  router.post('/att/shifts', can('att.setup', 'create'), c.shift.createShift);
  router.put('/att/shifts/:id', can('att.setup', 'update'), c.shift.updateShift);
  router.post('/att/shifts/:id/status', can('att.setup', 'update'), c.shift.setShiftStatus);
  router.delete('/att/shifts/:id', can('att.setup', 'update'), c.shift.removeShift);
  router.get('/att/day-templates', c.shift.listDayTemplates);
  router.post('/att/day-templates', can('att.setup', 'create'), c.shift.createDayTemplate);
  router.put('/att/day-templates/:id', can('att.setup', 'update'), c.shift.updateDayTemplate);
  router.delete('/att/day-templates/:id', can('att.setup', 'update'), c.shift.removeDayTemplate);
  router.get('/att/schedule-templates', can('att.setup'), c.shift.listScheduleTemplates);
  router.post('/att/schedule-templates', can('att.setup', 'create'), c.shift.createScheduleTemplate);
  router.put('/att/schedule-templates/:id', can('att.setup', 'update'), c.shift.updateScheduleTemplate);
  router.delete('/att/schedule-templates/:id', can('att.setup', 'update'), c.shift.removeScheduleTemplate);
  router.get('/att/work-mode', can('att.setup'), c.shift.workMode);
  router.put('/att/work-mode', can('att.setup', 'update'), c.shift.changeCompanyMode);
  router.put('/att/work-mode/:id', can('att.setup', 'update'), c.shift.changeEmployeeMode);

  router.get('/att/schedule', can('att.schedule'), c.schedule.matrix);
  router.put('/att/schedule/cell', can('att.assign', 'create'), c.schedule.setCell);
  router.post('/att/schedule/bulk', can('att.assign', 'create'), c.schedule.bulkAssign);
  router.post('/att/schedule/publish', can('att.assign', 'update'), c.schedule.publish);
  router.put('/att/schedule/day', can('att.assign', 'update'), c.schedule.editDay);
  router.put('/att/schedule/punch-mode', can('att.assign', 'update'), c.schedule.setPunchMode);
  router.post('/att/schedule/punch-mode/bulk', can('att.assign', 'update'), c.schedule.bulkPunchMode);

  router.post('/att/punch', can('att.punch', 'create'), upload.single('photo'), c.punch.punch);
  router.get('/att/punches', can('att.punch'), c.punch.list);
  router.get('/att/today', can('att.punch'), c.punch.myToday);
  router.get('/att/today/summary', can('att.result'), c.punch.todaySummary);
  router.get('/att/imports', can('att.import'), c.punch.listImports);
  router.post('/att/imports', can('att.import', 'create'), upload.single('file'), c.punch.previewImport);
  router.post('/att/imports/:id/confirm', can('att.import', 'create'), c.punch.confirmImport);

  // Quyền duyệt kiểm tra trong service theo chuỗi duyệt của từng loại yêu cầu.
  for (const [path, approval] of Object.entries(c.approvals)) {
    router.post(`/att/${path}/:id/approve`, approval.approve);
    router.post(`/att/${path}/:id/reject`, approval.reject);
    router.post(`/att/${path}/:id/cancel`, approval.cancel);
    router.post(`/att/${path}/:id/request-info`, approval.requestInfo);
    router.post(`/att/${path}/:id/supplement`, approval.supplement);
    router.get(`/att/${path}/:id/approval`, approval.trail);
  }

  router.get('/att/shift-changes', can('att.shift_change'), c.request.listShiftChanges);
  router.post('/att/shift-changes', can('att.shift_change', 'create'), c.request.createShiftChange);
  router.get('/att/adjustments', can('att.adjustment'), c.request.listAdjustments);
  router.post('/att/adjustments', can('att.adjustment', 'create'), c.request.createAdjustment);
  router.post('/att/adjustments/direct', can('att.adjustment', 'update'), c.request.createDirectAdjustment);
  router.get('/att/late-early', can('att.late_early'), c.lateEarly.list);
  router.post('/att/late-early', can('att.late_early', 'create'), c.lateEarly.create);
  router.get('/att/ot', can('att.ot'), c.request.listOt);
  router.post('/att/ot', can('att.ot', 'create'), c.request.createOt);

  router.get('/att/timesheet', can('att.timesheet'), c.timesheet.list);
  router.get('/att/timesheet/matrix', can('att.timesheet'), c.timesheet.matrix);
  router.get('/att/timesheet/export', can('att.export'), c.timesheet.exportExcel);
  router.get('/att/report/period', can('att.report'), c.periodReport.report);
  router.get('/att/report/period/export', can('att.report'), c.periodReport.exportExcel);
  router.get('/att/timesheet/calendar/:id', can('att.timesheet'), c.timesheet.calendar);
  router.get('/att/timesheet/day/:id', can('att.result'), c.timesheet.day);
  router.put('/att/timesheet/cell', can('att.timesheet', 'update'), c.timesheet.editCell);

  router.get('/att/periods', c.period.list);
  router.get('/att/periods/:id/preview', can('att.closing'), c.period.preview);
  router.get('/att/periods/:id/confirmation', can('att.closing'), c.confirmation.progress);
  router.post('/att/periods/:id/confirmation', can('att.closing', 'update'), c.confirmation.open);
  router.post('/att/periods/:id/confirmation/remind', can('att.closing', 'update'), c.confirmation.remind);
  router.get('/att/confirmation/mine', can('att.timesheet'), c.confirmation.mine);
  router.post('/att/periods/:id/confirm', can('att.timesheet'), c.confirmation.confirm);
  router.post('/att/periods/:id/feedback', can('att.timesheet'), c.confirmation.sendFeedback);
  router.post('/att/feedback/:id/resolve', can('att.closing', 'update'), c.confirmation.resolve);
  router.post('/att/periods/:id/close', can('att.closing', 'update'), c.period.close);
  router.post('/att/periods/:id/reopen', can('att.closing', 'update'), c.period.reopen);

  return router;
}

// /api/device: máy chấm công / phần mềm bên thứ 3 gửi lượt chấm bằng khóa API, không qua đăng nhập.
export function createDeviceIngestRoutes(device: DeviceController) {
  return Router().post('/punches', device.receivePunches);
}
