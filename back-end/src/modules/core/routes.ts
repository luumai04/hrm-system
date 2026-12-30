import { Router } from 'express';
import { upload } from '../../shared/files.ts';
import type { AccountController } from './controllers/account.controller.ts';
import type { AnnouncementController } from './controllers/announcement.controller.ts';
import type { DocumentController } from './controllers/document.controller.ts';
import type { AuthController } from './controllers/auth.controller.ts';
import type { ContractController } from './controllers/contract.controller.ts';
import type { WorkforceReportController } from './controllers/workforce-report.controller.ts';
import type { EmployeeController } from './controllers/employee.controller.ts';
import type { OrgController } from './controllers/org.controller.ts';
import type { SimpleRequestController } from './controllers/simple-request.controller.ts';
import type { ProfileRequestController } from './controllers/profile-request.controller.ts';
import type { ResignationController } from './controllers/resignation.controller.ts';
import type { RoleController } from './controllers/role.controller.ts';
import type { SystemController } from './controllers/system.controller.ts';
import type { ApprovalController } from './controllers/approval.controller.ts';
import type { WorkflowController } from './controllers/workflow.controller.ts';
import type { FormVersionController } from './controllers/form-version.controller.ts';
import { can, requireLogin } from './controllers/middleware.ts';

export interface CoreControllers {
  org: OrgController;
  employee: EmployeeController;
  profileRequest: ProfileRequestController;
  resignation: ResignationController;
  proposal: SimpleRequestController;
  hrService: SimpleRequestController;
  announcement: AnnouncementController;
  document: DocumentController;
  contract: ContractController;
  workforceReport: WorkforceReportController;
  account: AccountController;
  role: RoleController;
  system: SystemController;
  workflow: WorkflowController;
  formVersion: FormVersionController;
  approvals: Record<'resignations' | 'profile-requests' | 'proposals' | 'hr-services', ApprovalController>;
}

// /api/auth: đăng nhập, phiên, mật khẩu; chưa đăng nhập vẫn gọi được.
export function createAuthRoutes(auth: AuthController) {
  const router = Router();
  router.post('/login', auth.login);
  router.post('/logout', auth.logout);
  router.get('/me', auth.me);
  router.post('/change-password', auth.changePassword);
  router.put('/language', auth.setLanguage);
  router.post('/forgot-password', auth.forgotPassword);
  router.post('/reset-password', auth.resetPassword);
  return router;
}

// Mỗi dòng: URL, quyền, hàm của controller. Giữ thứ tự khai báo vì Express khớp route theo thứ tự.
export function createCoreRoutes(c: CoreControllers) {
  const router = Router();
  router.use(requireLogin);

  router.get('/org/tree', can('core.org'), c.org.tree);
  router.get('/org/company', can('core.org'), c.org.company);
  router.put('/org/company', can('core.org', 'update'), c.org.updateCompany);
  router.post('/org/company/logo', can('core.org', 'update'), upload.single('file'), c.org.updateLogo);
  router.get('/departments', can('core.department'), c.org.listDepartments);
  router.post('/departments', can('core.department', 'create'), c.org.createDepartment);
  router.put('/departments/:id', can('core.department', 'update'), c.org.updateDepartment);
  router.post('/departments/:id/status', can('core.department', 'update'), c.org.setDepartmentStatus);
  router.delete('/departments/:id', can('core.department', 'update'), c.org.removeDepartment);
  router.get('/positions', can('core.position'), c.org.listPositions);
  router.post('/positions', can('core.position', 'create'), c.org.createPosition);
  router.put('/positions/:id', can('core.position', 'update'), c.org.updatePosition);
  router.post('/positions/:id/status', can('core.position', 'update'), c.org.setPositionStatus);
  router.delete('/positions/:id', can('core.position', 'update'), c.org.removePosition);

  // CORE-06. Đăng ký trước /employees/:id để "import" không bị hiểu là mã nhân viên.
  router.get('/employees/import/template', can('core.employee', 'create'), c.employee.importTemplate);
  router.post('/employees/import/preview', can('core.employee', 'create'), upload.single('file'), c.employee.previewImport);
  router.post('/employees/import', can('core.employee', 'create'), upload.single('file'), c.employee.commitImport);
  router.get('/employees/pick', c.employee.pick);
  router.get('/employees/headcount', can('core.employee'), c.employee.headcount);
  router.get('/employees/reporting-lines', can('core.employee'), c.employee.reportingLines);
  router.get('/employees', can('core.employee'), c.employee.list);
  router.post('/employees', can('core.employee', 'create'), c.employee.create);
  router.post('/employees/bulk-manager', can('core.assignment', 'update'), c.employee.bulkAssignManager);
  router.get('/employees/:id', can('core.employee'), c.employee.detail);
  router.put('/employees/:id', can('core.employee', 'update'), c.employee.update);
  router.post('/employees/:id/status', can('core.employee', 'update'), c.employee.changeStatus);
  router.get('/employees/:id/resignation-summary', can('core.employee', 'update'), c.employee.resignationSummary);
  router.post('/employees/:id/anonymize', can('core.employee', 'update'), c.employee.anonymize);
  router.post('/employees/:id/avatar', can('core.employee', 'update'), upload.single('file'), c.employee.updateAvatar);
  // Ảnh của chính mình: chỉ cần đăng nhập, không qua duyệt.
  router.post('/me/avatar', upload.single('file'), c.employee.updateMyAvatar);
  router.get('/employees/:id/history', can('core.history'), c.employee.history);
  router.get('/employees/:id/transfers', can('core.assignment'), c.employee.listTransfers);
  router.post('/employees/:id/transfers', can('core.assignment', 'update'), c.employee.createTransfer);
  router.post('/transfers/:id/cancel', can('core.assignment', 'update'), c.employee.cancelTransfer);

  router.get('/profile-requests', can('core.profile_request'), c.profileRequest.list);
  router.post('/profile-requests', can('core.profile_request', 'create'), upload.array('files', 3), c.profileRequest.create);

  // Đơn xin nghỉ việc; duyệt kiểm tra trong service theo chuỗi duyệt, như các đơn của ATT, LVO.
  router.get('/resignations', can('core.resignation'), c.resignation.list);
  router.post('/resignations', can('core.resignation', 'create'), c.resignation.create);
  router.get('/proposals', can('core.proposal'), c.proposal.list);
  router.post('/proposals', can('core.proposal', 'create'), c.proposal.create);
  router.get('/hr-services', can('core.hr_service'), c.hrService.list);
  router.post('/hr-services', can('core.hr_service', 'create'), c.hrService.create);
  // Quyền duyệt kiểm tra trong service theo quy trình duyệt của từng đơn.
  for (const [path, approval] of Object.entries(c.approvals)) {
    router.post(`/${path}/:id/approve`, approval.approve);
    router.post(`/${path}/:id/reject`, approval.reject);
    router.post(`/${path}/:id/cancel`, approval.cancel);
    router.post(`/${path}/:id/request-info`, approval.requestInfo);
    router.post(`/${path}/:id/supplement`, approval.supplement);
    router.get(`/${path}/:id/approval`, approval.trail);
  }

  router.get('/announcements', c.announcement.list);
  router.post('/announcements', can('core.announcement', 'create'), upload.array('files', 5), c.announcement.create);
  router.put('/announcements/:id', can('core.announcement', 'update'), upload.array('files', 5), c.announcement.update);
  router.delete('/announcements/:id', can('core.announcement', 'delete'), c.announcement.remove);
  router.post('/announcements/:id/read', c.announcement.markRead);
  router.get('/announcements/:id/readers', can('core.announcement', 'create'), c.announcement.readers);
  router.get('/documents', c.document.list);
  router.get('/documents/:id', c.document.detail);
  router.post('/documents', can('core.document', 'create'), upload.single('file'), c.document.create);
  router.post('/documents/:id/versions', can('core.document', 'create'), upload.single('file'), c.document.addVersion);
  router.put('/documents/:id', can('core.document', 'update'), c.document.update);
  router.post('/documents/:id/status', can('core.document', 'update'), c.document.setStatus);
  router.delete('/documents/:id', can('core.document', 'delete'), c.document.remove);

  router.get('/reports/workforce', can('core.report'), c.workforceReport.report);
  router.post('/reports/table-export', c.workforceReport.exportTable);
  router.get('/contracts', can('core.contract'), c.contract.list);
  router.get('/employees/:id/contracts', can('core.contract'), c.contract.ofEmployee);
  router.post('/contracts', can('core.contract', 'create'), upload.single('file'), c.contract.create);
  router.put('/contracts/:id', can('core.contract', 'update'), upload.single('file'), c.contract.update);
  router.post('/contracts/:id/terminate', can('core.contract', 'update'), c.contract.terminate);
  router.delete('/contracts/:id', can('core.contract', 'delete'), c.contract.remove);

  router.get('/functions', can('core.permission'), c.role.functions);
  router.get('/accounts', can('core.account'), c.account.list);
  router.post('/accounts', can('core.account', 'create'), c.account.create);
  router.post('/accounts/:id/reset-password', can('core.account', 'update'), c.account.resetPassword);
  router.post('/accounts/:id/lock', can('core.account', 'update'), c.account.lock);
  router.post('/accounts/:id/unlock', can('core.account', 'update'), c.account.unlock);
  router.put('/accounts/:id/roles', can('core.role', 'update'), c.account.setRoles);
  router.get('/roles', c.role.list);
  router.post('/roles', can('core.role', 'create'), c.role.create);
  router.put('/roles/:id', can('core.role', 'update'), c.role.update);
  router.delete('/roles/:id', can('core.role', 'delete'), c.role.remove);
  router.get('/roles/:id/permissions', can('core.permission'), c.role.permissions);
  router.put('/roles/:id/permissions', can('core.permission', 'update'), c.role.setPermissions);

  router.get('/settings/:module', c.system.settings);
  router.put('/settings/:module', c.system.updateSettings);
  router.get('/audit', can('core.audit'), c.system.audit);
  router.get('/notifications', c.system.notifications);
  router.post('/notifications/read-all', c.system.readAllNotifications);
  router.post('/notifications/:id/read', c.system.readNotification);
  router.get('/files/:id', c.system.file);

  router.get('/approval-workflows/recruitment/:type', can('core.approval'), c.workflow.recWorkflow);
  router.put('/approval-workflows/recruitment/:type', can('core.approval', 'update'), c.workflow.saveRecWorkflow);
  router.get('/approval-workflows/roles', can('core.approval'), c.workflow.roles);
  router.get('/request-types', can('core.approval'), c.workflow.types);
  router.get('/request-types/active', c.workflow.activeTypes);
  router.get('/request-people', c.workflow.people);
  router.post('/request-files', upload.array('files'), c.workflow.uploadFiles);
  router.post('/request-types', can('core.approval', 'update'), c.workflow.createType);
  router.put('/request-types/:id', can('core.approval', 'update'), c.workflow.updateType);
  router.delete('/request-types/:id', can('core.approval', 'update'), c.workflow.deleteType);
  router.get('/request-types/:id/workflow', can('core.approval'), c.workflow.typeWorkflow);
  router.put('/request-types/:id/workflow', can('core.approval', 'update'), c.workflow.saveTypeWorkflow);
  router.get('/request-types/form-template/:base', can('core.approval'), c.formVersion.template);
  router.get('/request-types/:id/form', can('core.approval'), c.formVersion.current);
  router.put('/request-types/:id/form', can('core.approval', 'update'), c.formVersion.save);
  router.get('/request-types/:id/form/effect', can('core.approval'), c.formVersion.effect);
  router.get('/request-types/:id/form/versions', can('core.approval'), c.formVersion.list);
  router.get('/request-types/:id/form/versions/:version', can('core.approval'), c.formVersion.get);
  router.post('/request-types/:id/form/versions/:version/restore', can('core.approval', 'update'), c.formVersion.restore);

  return router;
}
