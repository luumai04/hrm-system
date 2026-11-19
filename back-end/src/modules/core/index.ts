import type { Actor } from '../../shared/actor.ts';
import { today } from '../../shared/clock.ts';
import type { EventBus } from '../../shared/events.ts';
import { guardFiles } from '../../shared/files.ts';
import type { Notifier } from '../../shared/notifier.ts';
import type { Job } from '../../shared/scheduler.ts';
import { defineSettings } from '../../shared/settings.ts';
import { expiringContracts } from './models/workforce.ts';
import { createAccountController } from './controllers/account.controller.ts';
import { createAnnouncementController } from './controllers/announcement.controller.ts';
import { createDocumentController } from './controllers/document.controller.ts';
import { createApprovalPolicyController } from './controllers/approval-policy.controller.ts';
import { createAuthController } from './controllers/auth.controller.ts';
import { createContractController } from './controllers/contract.controller.ts';
import { createWorkforceReportController } from './controllers/workforce-report.controller.ts';
import { createEmployeeController } from './controllers/employee.controller.ts';
import { createOrgController } from './controllers/org.controller.ts';
import { createProfileRequestController } from './controllers/profile-request.controller.ts';
import { createResignationController } from './controllers/resignation.controller.ts';
import { createRoleController } from './controllers/role.controller.ts';
import { createSystemController } from './controllers/system.controller.ts';
import * as accountsRepo from './models/account.repo.ts';
import { defaultGrant, FUNCTIONS, ROLES } from './models/catalog.ts';
import * as employeesRepo from './models/employee.repo.ts';
import { newEmployeeSchema } from './models/employee.validation.ts';
import * as orgRepo from './models/org.repo.ts';
import { celebrations } from './models/policy.ts';
import type { AttendancePort } from './ports.ts';
import { createAuthRoutes, createCoreRoutes } from './routes.ts';
import { createAccountService, createUser } from './services/account.service.ts';
import { createAnnouncementService } from './services/announcement.service.ts';
import { createDocumentService } from './services/document.service.ts';
import { approvalSummary, approverNames, currentApprover, isCurrentApprover } from './services/approval.ts';
import { createAuthService } from './services/auth.service.ts';
import { createContractService } from './services/contract.service.ts';
import { createWorkforceReportService } from './services/workforce-report.service.ts';
import { createEmployeeImportService } from './services/employee-import.service.ts';
import { createEmployeeService } from './services/employee.service.ts';
import { createOrgService } from './services/org.service.ts';
import { createProfileRequestService } from './services/profile-request.service.ts';
import { createResignationService } from './services/resignation.service.ts';

// Phần ổn định dùng cho mọi module: middleware HTTP, phân quyền và khung duyệt yêu cầu.
export { can, requireLogin, session } from './controllers/middleware.ts';
export {
  actorDepartmentIds,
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
export { APPROVAL_TYPES, createApprovalFlow, REQUEST_LABELS, requestMachine } from './services/approval.ts';
export type { ApprovalRequest, RequestStatus } from './services/approval.ts';
export { directory, findUserByEmail } from './models/account.repo.ts';
export type { AttendancePort } from './ports.ts';
export type { ApprovalType } from './models/schema.ts';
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
  { key: 'core.reset_minutes', label: 'Thời hạn link đặt lại mật khẩu', type: 'number', min: 15, max: 1440, default: 30, unit: 'phút' },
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
      { value: 'DEVICE', label: 'Máy chấm công / thiết bị bên thứ 3 (File Import, API thiết bị)' },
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
]);

// Chạy mỗi lần khởi động; không đè cấu hình Admin đã sửa.
async function seedDefaults() {
  await orgRepo.ensureCompany();
  for (const role of ROLES) await accountsRepo.upsertSystemRole(role);
  const roles = await accountsRepo.systemRoles();
  for (const role of roles) {
    for (const fn of FUNCTIONS) {
      const grant = role.code ? defaultGrant(fn, role.code) : null;
      if (grant) await accountsRepo.insertPermission(role.id, fn.key, { ...grant, scope: grant.scope! }, true);
    }
  }
  const adminRole = roles.find((r) => r.code === 'ADMIN')!;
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
  events: EventBus;
  notifier: Notifier;
}

export type CoreApi = ReturnType<typeof createCoreModule>['api'];

// Facade của module: bên ngoài chỉ thấy routers, jobs và api.
export function createCoreModule({ attendance, events, notifier }: Deps) {
  const auth = createAuthService({ notifier });
  const org = createOrgService();
  const employees = createEmployeeService({ attendance, events, notifier });
  const accounts = createAccountService({ notifier, auth });
  const contracts = createContractService({ notifier });
  const workforceReport = createWorkforceReportService({ contracts });
  const profileRequests = createProfileRequestService({ employeeService: employees, notifier });
  const resignations = createResignationService({ notifier });
  const imports = createEmployeeImportService({ employeeService: employees, accounts });
  const announcements = createAnnouncementService({ notifier });
  const documents = createDocumentService({ announcements });

  guardFiles('avatar', employees.canReadFile);
  guardFiles('contract', contracts.canReadFile);
  guardFiles('profile-request', profileRequests.canReadFile);
  guardFiles('announcement', announcements.canReadFile);
  guardFiles('company-document', documents.canReadFile);

  // MVC: controller nhận service, routes.ts nối URL vào controller.
  const router = createCoreRoutes({
    org: createOrgController({ org }),
    employee: createEmployeeController({ employees, imports }),
    profileRequest: createProfileRequestController({ requests: profileRequests }),
    resignation: createResignationController({ resignations }),
    announcement: createAnnouncementController({ announcements }),
    document: createDocumentController({ documents }),
    contract: createContractController({ contracts }),
    workforceReport: createWorkforceReportController({ workforceReport }),
    account: createAccountController({ accounts }),
    role: createRoleController({ accounts }),
    system: createSystemController({ accounts }),
    approvalPolicy: createApprovalPolicyController(),
  });

  const jobs: Job[] = [
    { name: 'core.daily', run: employees.runDailyJobs },
    { name: 'core.contracts', run: contracts.runDailyJobs },
  ];

  return {
    seed: seedDefaults,
    authRouter: createAuthRoutes(createAuthController({ auth, org })),
    router,
    jobs,
    services: { auth, org, employees, accounts, contracts, profileRequests, resignations, imports, announcements, documents, workforceReport },
    api: {
      // AGT-03 đọc văn bản đang áp dụng để tách đoạn, tạo vector.
      currentDocuments: documents.currentDocuments,
      pendingProfileRequests: profileRequests.pending,
      pendingResignations: resignations.pendingFor,
      setupGaps: employees.setupGaps,
      resignationsWaiting: resignations.waitingForHr,
      // HOME-04 và trang Tổng quan của System Admin.
      celebrations: async () => celebrations(await employeesRepo.celebrationRows(), today()),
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
      companyName: async () => (await orgRepo.getCompany()).name,
      departmentName: async (id: number) => (await orgRepo.findDepartment(id))?.name ?? null,
      positionName: async (id: number) => (await orgRepo.findPosition(id))?.name ?? null,
      isActiveDepartment: async (id: number) => (await orgRepo.findDepartment(id))?.status === 'ACTIVE',
      isActivePosition: async (id: number) => (await orgRepo.findPosition(id))?.status === 'ACTIVE',
      interviewerCandidates: employeesRepo.interviewerCandidates,
      // Người duyệt cấp hiện tại và tiến độ duyệt nhiều cấp, dùng cho hộp thư duyệt.
      isCurrentApprover,
      approvalSummary,
      approverNames,
      currentApprover,
    },
  };
}
