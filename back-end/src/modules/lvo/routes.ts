import { Router } from 'express';
import { can, requireLogin, type ApprovalController } from '../core/index.ts';
import type { BalanceController } from './controllers/balance.controller.ts';
import type { LeaveTypeController } from './controllers/leave-type.controller.ts';
import type { LeaveController } from './controllers/leave.controller.ts';
import type { LocationController } from './controllers/location.controller.ts';
import type { OnsiteController } from './controllers/onsite.controller.ts';
import type { LeaveReportController } from './controllers/leave-report.controller.ts';
import type { RequestCenterController } from './controllers/request-center.controller.ts';
import type { StaffingController } from './controllers/staffing.controller.ts';

export interface LvoControllers {
  leaveType: LeaveTypeController;
  balance: BalanceController;
  leave: LeaveController;
  approvals: Record<'leave' | 'onsite', ApprovalController>;
  location: LocationController;
  onsite: OnsiteController;
  staffing: StaffingController;
  leaveReport: LeaveReportController;
  requestCenter: RequestCenterController;
}

// Mỗi dòng: URL, quyền, hàm của controller. Giữ thứ tự khai báo vì Express khớp route theo thứ tự.
export function createLvoRoutes(c: LvoControllers) {
  const router = Router();
  router.use('/lvo', requireLogin);

  // Màn Đơn từ: quyền xét theo từng loại đơn trong service.
  router.get('/lvo/requests', c.requestCenter.list);

  router.get('/lvo/types', can('lvo.leave_type'), c.leaveType.list);
  router.post('/lvo/types', can('lvo.leave_type', 'create'), c.leaveType.create);
  router.put('/lvo/types/:id', can('lvo.leave_type', 'update'), c.leaveType.update);
  router.post('/lvo/types/:id/status', can('lvo.leave_type', 'update'), c.leaveType.setStatus);
  router.delete('/lvo/types/:id', can('lvo.leave_type', 'update'), c.leaveType.remove);
  router.get('/lvo/types/:id/workflow', can('lvo.leave_type'), c.leaveType.workflow);
  router.put('/lvo/types/:id/workflow', can('lvo.leave_type', 'update'), c.leaveType.saveWorkflow);
  // Form của loại nghỉ: form mặc định, phiên bản hiện hành, lưu, lịch sử, khôi phục.
  router.get('/lvo/types/form-template', can('lvo.leave_type'), c.leaveType.formTemplate);
  router.get('/lvo/types/:id/form', can('lvo.leave_type'), c.leaveType.form);
  router.put('/lvo/types/:id/form', can('lvo.leave_type', 'update'), c.leaveType.saveForm);
  router.get('/lvo/types/:id/form/versions', can('lvo.leave_type'), c.leaveType.formVersions);
  router.get('/lvo/types/:id/form/versions/:version', can('lvo.leave_type'), c.leaveType.formVersion);
  router.post('/lvo/types/:id/form/versions/:version/restore', can('lvo.leave_type', 'update'), c.leaveType.restoreForm);

  router.get('/lvo/balance', can('lvo.balance'), c.balance.mine);
  router.get('/lvo/balances', can('lvo.balance'), c.balance.listAll);
  router.get('/lvo/report/leave', can('lvo.report'), c.leaveReport.report);
  router.get('/lvo/ledger', can('lvo.balance'), c.balance.ledger);
  router.post('/lvo/balance/adjust', can('lvo.balance', 'update'), c.balance.adjust);

  router.post('/lvo/leave/preview', can('lvo.leave', 'create'), c.leave.preview);
  router.get('/lvo/leave', can('lvo.leave'), c.leave.list);
  router.get('/lvo/leave/calendar', can('lvo.leave'), c.leave.calendar);
  router.post('/lvo/leave', can('lvo.leave', 'create'), c.leave.create);
  router.get('/lvo/leave/:id', can('lvo.leave'), c.leave.detail);

  // Quyền duyệt kiểm tra trong service theo chuỗi duyệt của từng loại yêu cầu.
  for (const [path, approval] of Object.entries(c.approvals)) {
    router.post(`/lvo/${path}/:id/approve`, approval.approve);
    router.post(`/lvo/${path}/:id/reject`, approval.reject);
    router.post(`/lvo/${path}/:id/cancel`, approval.cancel);
    router.post(`/lvo/${path}/:id/request-info`, approval.requestInfo);
    router.post(`/lvo/${path}/:id/supplement`, approval.supplement);
    router.get(`/lvo/${path}/:id/approval`, approval.trail);
  }

  router.get('/lvo/locations', can('lvo.location'), c.location.list);
  router.post('/lvo/locations', can('lvo.location', 'create'), c.location.create);
  router.put('/lvo/locations/:id', can('lvo.location', 'update'), c.location.update);
  router.post('/lvo/locations/:id/status', can('lvo.location', 'update'), c.location.setStatus);
  router.delete('/lvo/locations/:id', can('lvo.location', 'update'), c.location.remove);
  router.get('/lvo/geocode', can('lvo.location'), c.location.geocode);

  router.get('/lvo/onsite', can('lvo.onsite'), c.onsite.list);
  router.post('/lvo/onsite', can('lvo.onsite', 'create'), c.onsite.create);
  router.get('/lvo/onsite/:id/form', can('lvo.onsite', 'create'), c.onsite.editForm);
  router.put('/lvo/onsite/:id', can('lvo.onsite', 'create'), c.onsite.update);
  router.post('/lvo/onsite/:id/members', can('lvo.onsite', 'approve'), c.onsite.changeMember);
  router.get('/lvo/onsite/:id/tracking', can('lvo.gps'), c.onsite.tracking);
  router.get('/lvo/onsite/:id/tracking/export', can('lvo.gps'), c.onsite.exportTracking);
  router.get('/lvo/gps/today', can('lvo.gps', 'create'), c.onsite.gpsToday);
  router.post('/lvo/gps/check', can('lvo.gps', 'create'), c.onsite.gpsCheck);
  router.get('/lvo/gps/evidence', can('lvo.gps'), c.onsite.evidence);

  router.get('/lvo/staffing-rules', can('lvo.staffing'), c.staffing.listRules);
  router.post('/lvo/staffing-rules', can('lvo.staffing', 'create'), c.staffing.createRule);
  router.put('/lvo/staffing-rules/:id', can('lvo.staffing', 'update'), c.staffing.updateRule);
  router.delete('/lvo/staffing-rules/:id', can('lvo.staffing', 'update'), c.staffing.removeRule);
  router.get('/lvo/staffing/:type/:id', c.staffing.impact);
  router.get('/lvo/absence-calendar', can('lvo.leave'), c.staffing.absenceCalendar);

  return router;
}
