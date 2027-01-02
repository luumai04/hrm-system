import type { Actor } from '../../shared/actor.ts';
import { today } from '../../shared/clock.ts';
import { tx } from '../../shared/db.ts';
import type { EventBus } from '../../shared/events.ts';
import { guardFiles } from '../../shared/files.ts';
import type { Notifier } from '../../shared/notifier.ts';
import type { Job } from '../../shared/scheduler.ts';
import { defineSettings } from '../../shared/settings.ts';
import { expiringContracts } from './models/workforce.ts';
import { createAccountController } from './controllers/account.controller.ts';
import { createApprovalController } from './controllers/approval.controller.ts';
import { createCoreTools } from './controllers/agent-tools.ts';
import { createAnnouncementController } from './controllers/announcement.controller.ts';
import { createDocumentController } from './controllers/document.controller.ts';
import { createWorkflowController } from './controllers/workflow.controller.ts';
import { createFormVersionController } from './controllers/form-version.controller.ts';
import { createAuthController } from './controllers/auth.controller.ts';
import { createContractController } from './controllers/contract.controller.ts';
import { createWorkforceReportController } from './controllers/workforce-report.controller.ts';
import { createEmployeeController } from './controllers/employee.controller.ts';
import { createOrgController } from './controllers/org.controller.ts';
import { createProfileRequestController } from './controllers/profile-request.controller.ts';
import { createSimpleRequestController } from './controllers/simple-request.controller.ts';
import { createResignationController } from './controllers/resignation.controller.ts';
import { createRoleController } from './controllers/role.controller.ts';
import { createSystemController } from './controllers/system.controller.ts';
import * as accountsRepo from './models/account.repo.ts';
import { defaultGrant, fullGrant, FUNCTIONS, ROLES } from './models/catalog.ts';
import * as employeesRepo from './models/employee.repo.ts';
import { newEmployeeSchema } from './models/employee.validation.ts';
import * as orgRepo from './models/org.repo.ts';
import type { AttendancePort, InterviewPort, LeavePort, PunchProfilePort } from './ports.ts';
import { createAuthRoutes, createCoreRoutes } from './routes.ts';
import { useInterviewPort } from './services/access.ts';
import { createAccountService, createUser } from './services/account.service.ts';
import { createAnnouncementService } from './services/announcement.service.ts';
import { createDocumentService } from './services/document.service.ts';
import { approverNames, customTypeNames, currentApprovers, isCurrentApprover, pendingRequests, requestTypeFor, withProgress, workflowOfType } from './services/approval.ts';
import { coreEffects } from './effects/index.ts';
import { prepareSubmission } from './services/form-submit.ts';
import type { ApprovalType } from './models/schema.ts';
import { createFormVersionService } from './services/form-version.service.ts';
import { createWorkflowService } from './services/workflow.service.ts';
export { copyWorkflow, deleteOwnWorkflow, requestTypeWorkflowIds, saveWorkflowLevels, separateWorkflows, workflowLevels } from './services/workflow.service.ts';
import { canReadRequestFile, requestPeople, uploadRequestFiles } from './services/request-form.ts';
import { createAuthService } from './services/auth.service.ts';
import { createContractService } from './services/contract.service.ts';
import { createWorkforceReportService } from './services/workforce-report.service.ts';
import { createEmployeeImportService } from './services/employee-import.service.ts';
import { createEmployeeService } from './services/employee.service.ts';
import { createOffboardingService } from './services/offboarding.service.ts';
import { eraseRequestValues } from './models/retention.repo.ts';
import { fullySuspendedMonths } from './models/policy.ts';
import { createOrgService } from './services/org.service.ts';
import { createProfileRequestService } from './services/profile-request.service.ts';
import { createHrServiceService, createProposalService } from './services/simple-request.service.ts';
import { createResignationService } from './services/resignation.service.ts';

export { functionName } from './services/account.service.ts';
// Phần ổn định dùng cho mọi module: middleware HTTP, phân quyền và khung duyệt yêu cầu.
export { can, requireLogin, session } from './controllers/middleware.ts';
export {
  actorDepartmentIds,
  actsAsHr,
  assertCan,
  assertCanApprove,
  assertInScope,
  departmentTree,
  employeeIdOf,
  has,
  hasRole,
  inScope,
  isApproverOf,
  loadActor,
  scopeIds,
  scopeWhere,
  seesEverything,
} from './services/access.ts';
export { assignedRequestIds, createApprovalFlow, defaultWorkflowId, expirePendingInRange, pendingPick, REQUEST_LABELS, requestMachine, requestScopeWhere, requestTypeFor, workflowOfType } from './services/approval.ts';
export { answersFromParams, answersOf, editForm, prepareEdit, prepareSubmission, startSubmission, submissionOf } from './services/form-submit.ts';
import * as requestValues from './models/request-value.repo.ts';
export { createVersioning, defaultVersion, type VersionInput, type VersionRow, type VersionStore } from './services/form-version.service.ts';
export type { VersionContent } from './models/form-version.repo.ts';
export type { RequestGroup } from './models/schema.ts';
export type { ApprovalRequest, RequestStatus } from './services/approval.ts';
export { createApprovalController, type ApprovalController } from './controllers/approval.controller.ts';
export { levelsSchema } from './controllers/workflow.controller.ts';
export { directory, findUserByEmail } from './models/account.repo.ts';
export type { AttendancePort, InterviewPort, LeavePort, PunchProfilePort } from './ports.ts';
export type { ApprovalType } from './models/schema.ts';
export { identityTemplate, options, templateField, type EffectDef, type FormTemplate } from './effects/types.ts';
export { expiringContracts, headcountOf, turnoverRate } from './models/workforce.ts';
export type { StaffRow } from './models/workforce.ts';
export { newEmployeeSchema };

defineSettings('core', [
  { key: 'core.department_depth', label: 'Số cấp phòng ban tối đa', type: 'number', min: 1, max: 5, default: 3 },
  { key: 'core.code_prefix', label: 'Tiền tố mã nhân viên', type: 'text', default: 'NV', help: '0 đến 5 ký tự chữ' },
  { key: 'core.code_digits', label: 'Số chữ số của mã nhân viên', type: 'number', min: 4, max: 6, default: 5 },
  { key: 'core.password_min', label: 'Độ dài mật khẩu tối thiểu', type: 'number', min: 8, max: 32, default: 8 },
  { key: 'core.login_attempts', label: 'Số lần đăng nhập sai trước khi khóa', type: 'number', min: 3, max: 10, default: 5 },
  { key: 'core.lock_minutes', label: 'Thời gian tự mở khóa', type: 'number', min: 5, max: 1440, default: 30, unit: 'phút' },
  { key: 'core.session_idle', label: 'Thời gian hết phiên khi không thao tác', type: 'number', min: 15, max: 480, default: 60, unit: 'phút' },
  { key: 'core.retention_months', label: 'Nhắc ẩn danh hồ sơ sau khi nghỉ việc', type: 'number', min: 1, max: 120, default: 24, unit: 'tháng' },
  { key: 'core.reset_minutes', label: 'Thời hạn đường dẫn đặt lại mật khẩu', type: 'number', min: 15, max: 1440, default: 30, unit: 'phút' },
  // Admin chọn (quyết định của chủ dự án, thay att.source_web và att.source_file của HR). Máy / thiết bị: hệ thống chỉ quản lý
  // thông tin chấm công, dữ liệu vào bằng File Import hoặc API thiết bị. Trên hệ thống: có trang và menu Chấm công, không import.
  {
    key: 'core.attendance_mode',
    label: 'Cách thu thập chấm công',
    type: 'select',
    group: 'Chấm công',
    default: 'SYSTEM',
    options: [
      { value: 'SYSTEM', label: 'Chấm công trên hệ thống (GPS, có menu Chấm công)' },
      { value: 'DEVICE', label: 'Máy chấm công / thiết bị bên thứ 3 (tệp nhập, API thiết bị)' },
    ],
    help: 'Đổi cách thu thập thì lượt chấm đã có vẫn giữ nguyên',
  },
]);

// Tách khỏi nhóm 'core' vì cấu hình đó chỉ Admin sửa, còn nhắc hạn hợp đồng do HR quyết định.
// Tài liệu công ty: HR sửa danh sách loại văn bản.
defineSettings('document', [
  { key: 'document.categories', label: 'Loại văn bản', type: 'list', default: ['Nội quy lao động', 'Quy chế', 'Quy định', 'Chính sách', 'Biểu mẫu', 'Thông tin chung'] },
]);

defineSettings('contract', [
  { key: 'contract.notice_days', label: 'Nhắc HR trước khi hợp đồng hết hạn', type: 'number', min: 1, max: 180, default: 30, unit: 'ngày' },
  { key: 'contract.probation_days', label: 'Thời gian thử việc tối đa', type: 'number', min: 6, max: 180, default: 60, unit: 'ngày', help: 'Dài hơn thì HR phải ghi lý do khi lưu hợp đồng' },
]);

// Chạy mỗi lần khởi động; không đè quyền Admin đã sửa ở các vai trò khác.
async function seedDefaults() {
  await orgRepo.ensureCompany();
  for (const role of ROLES) await accountsRepo.upsertSystemRole(role);
  const roles = await accountsRepo.systemRoles();
  const adminRole = roles.find((r) => r.code === 'ADMIN')!;
  // System Admin toàn quyền và bị khóa (chủ dự án chốt 13/12/2026): ghi đè mỗi lần khởi động.
  await tx(() => accountsRepo.replacePermissions(adminRole.id, FUNCTIONS.map((fn) => ({ key: fn.key, grant: fullGrant(fn) }))));
  for (const role of roles) {
    if (role.id === adminRole.id) continue;
    for (const fn of FUNCTIONS) {
      const grant = role.code ? defaultGrant(fn, role.code) : null;
      if (grant) await accountsRepo.insertPermission(role.id, fn.key, { ...grant, scope: grant.scope! }, true);
    }
  }
  if (!(await accountsRepo.roleAccountCount(adminRole.id))) {
    await createUser({
      email: process.env.ADMIN_EMAIL || 'admin@hrm.local',
      password: process.env.ADMIN_PASSWORD || 'Admin@123',
      roleIds: [adminRole.id],
    });
  }
}

interface Deps {
  attendance: AttendancePort;
  punching: PunchProfilePort;
  leave: LeavePort;
  interviews: InterviewPort;
  events: EventBus;
  notifier: Notifier;
}

export type CoreApi = ReturnType<typeof createCoreModule>['api'];

// Facade của module: bên ngoài chỉ thấy routers, jobs và api.
export function createCoreModule({ attendance, punching, leave, interviews, events, notifier }: Deps) {
  useInterviewPort(interviews);
  const auth = createAuthService({ notifier });
  const formVersions = createFormVersionService();
  const workflows = createWorkflowService({ formVersions });
  for (const [base, spec] of Object.entries(coreEffects)) formVersions.registerEffect(base as ApprovalType, spec);
  const org = createOrgService();
  const employees = createEmployeeService({ attendance, events, notifier });
  const accounts = createAccountService({ notifier, auth });
  const offboarding = createOffboardingService({ leave, events, notifier });
  const contracts = createContractService({ notifier });
  const workforceReport = createWorkforceReportService({ contracts });
  const profileRequests = createProfileRequestService({ employeeService: employees, notifier });
  const resignations = createResignationService({ notifier });
  const proposals = createProposalService(notifier);
  events.on('employee.resigned', ({ employeeId }) => proposals.cancelAfterResignation(employeeId));
  const hrServices = createHrServiceService(notifier);
  events.on('employee.resigned', ({ employeeId }) => hrServices.cancelAfterResignation(employeeId));
  const imports = createEmployeeImportService({ employeeService: employees, accounts });
  const announcements = createAnnouncementService({ notifier });
  const documents = createDocumentService({ announcements });

  guardFiles('avatar', employees.canReadFile);
  guardFiles('request-field', canReadRequestFile);
  guardFiles('contract', contracts.canReadFile);
  guardFiles('profile-request', profileRequests.canReadFile);
  guardFiles('announcement', announcements.canReadFile);
  guardFiles('company-document', documents.canReadFile);

  // MVC: controller nhận service, routes.ts nối URL vào controller.
  const router = createCoreRoutes({
    org: createOrgController({ org }),
    employee: createEmployeeController({ employees, imports, offboarding }),
    profileRequest: createProfileRequestController({ requests: profileRequests }),
    resignation: createResignationController({ resignations }),
    proposal: createSimpleRequestController(proposals),
    hrService: createSimpleRequestController(hrServices),
    announcement: createAnnouncementController({ announcements }),
    document: createDocumentController({ documents }),
    contract: createContractController({ contracts }),
    workforceReport: createWorkforceReportController({ workforceReport }),
    account: createAccountController({ accounts }),
    role: createRoleController({ accounts }),
    system: createSystemController({ accounts }),
    workflow: createWorkflowController({ workflows }),
    formVersion: createFormVersionController({ formVersions }),
    approvals: { resignations: createApprovalController(resignations), proposals: createApprovalController(proposals), 'hr-services': createApprovalController(hrServices), 'profile-requests': createApprovalController(profileRequests) },
  });

  const jobs: Job[] = [
    { name: 'core.daily', run: employees.runDailyJobs },
    { name: 'core.contracts', run: contracts.runDailyJobs },
    { name: 'core.retention', run: offboarding.remindExpired },
  ];

  return {
    seed: async () => {
      await seedDefaults();
      await workflows.seed();
    },
    authRouter: createAuthRoutes(createAuthController({ auth, org, punching })),
    router,
    jobs,
    // CORE mục 9.1: tool cho AI HR Agent.
    tools: createCoreTools({ employees, org, workforceReport }),
    services: { formSubmit: { prepare: prepareSubmission }, requestForms: { upload: uploadRequestFiles, people: requestPeople }, auth, org, workflows, formVersions, employees, offboarding, accounts, contracts, profileRequests, resignations, proposals, hrServices, imports, announcements, documents, workforceReport },
    api: {
      // Module sở hữu đơn gốc đăng ký tham số effect của mình để form biết trường nào gắn vào đâu.
      registerEffect: formVersions.registerEffect,
      // Module có bảng đơn đăng ký cách kiểm loại đơn đã có đơn dùng chưa, để không xóa loại đang có lịch sử.
      registerTypeUsage: workflows.registerTypeUsage,
      // Loại nghỉ lưu phiên bản form ở LVO nhưng dùng form mặc định và tham số effect đăng ký ở đây.
      formTemplate: formVersions.templateFor,
      formTemplateOf: formVersions.templateOf,
      formSpec: formVersions.specFor,
      // Giá trị đã gửi theo form của một đơn (gồm cả trường gốc), cho module sở hữu đơn đọc lại.
      requestValues: requestValues.valuesOf,
      eraseRequestValues,
      // LVO gom đơn nhân sự cho màn Đơn từ.
      requestLists: { resignations: resignations.list, profiles: profileRequests.list, proposals: proposals.list, hrServices: hrServices.list },
      // AGT-03 đọc văn bản đang áp dụng để tách đoạn, tạo vector.
      currentDocuments: documents.currentDocuments,
      setupGaps: employees.setupGaps,
      resignationsWaiting: resignations.waitingForHr,
      // HOME-04 và trang Tổng quan của System Admin.
      celebrations: () => employees.monthCelebrations(),
      async adminOverview() {
        return { accounts: await accountsRepo.accountStatusCounts(), withoutAccount: await accountsRepo.activeEmployeesWithoutAccount(), audit: (await accountsRepo.listAudit({ limit: 6, offset: 0 })).rows };
      },
      createEmployee: employees.create,
      employee: employeesRepo.findLite,
      employeeByCode: employeesRepo.findEmployeeByCode,
      employeesByIds: employeesRepo.listByIds,
      staffing: employeesRepo.listStaffing,
      contracts: contracts.list,
      // Tổng quan điều hành: quân số và biến động theo phòng ban, chỉ có số đếm.
      workforce: workforceReport.headcount,
      expiringContracts: async (actor: Actor) => expiringContracts(await contracts.list(actor), today()),
      employeeNames: employeesRepo.namesByIds,
      activeEmployees: employeesRepo.listActive,
      activeIdsInDepartments: employeesRepo.activeIdsInDepartments,
      employedSince: employeesRepo.employedSince,
      isSuspended: async (employeeId: number, date: string) => (await employeesRepo.suspensionsOf(employeeId)).some((s) => s.from <= date && date <= s.to),
      suspendedMonths: async (employeeId: number, year: number, fromMonth: number, toMonth: number) => fullySuspendedMonths(await employeesRepo.suspensionsOf(employeeId), year, fromMonth, toMonth),
      companyName: async () => (await orgRepo.getCompany()).name,
      departmentName: async (id: number) => (await orgRepo.findDepartment(id))?.name ?? null,
      departmentHead: async (id: number) => (await orgRepo.findDepartment(id))?.headEmployeeId ?? null,
      positionName: async (id: number) => (await orgRepo.findPosition(id))?.name ?? null,
      isActiveDepartment: async (id: number) => (await orgRepo.findDepartment(id))?.status === 'ACTIVE',
      isActivePosition: async (id: number) => (await orgRepo.findPosition(id))?.status === 'ACTIVE',
      interviewerCandidates: employeesRepo.interviewerCandidates,
      // Người duyệt cấp hiện tại và tiến độ duyệt nhiều cấp, dùng cho hộp thư duyệt.
      isCurrentApprover,
      withProgress,
      pendingRequests,
      approverNames,
      currentApprovers,
      workflowOfType,
      requestTypeFor,
      customTypeNames,
      activeRequestTypes: workflows.activeTypes,
    },
  };
}
