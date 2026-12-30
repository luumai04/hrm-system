import { boolean, index, integer, jsonb, pgTable, primaryKey, serial, text, unique, type AnyPgColumn } from 'drizzle-orm/pg-core';
import type { Scope } from '../../../shared/actor.ts';
import type { Language } from '../../../shared/i18n/index.ts';
import { at, day } from '../../../shared/schema.ts';

import type { ApprovalType, RequestGroup } from '../../../shared/request-bases.ts';
import type { Binding, FormSchema } from '../../../shared/form/index.ts';
import type { FieldValue } from './request-fields.ts';
export type ActiveStatus = 'ACTIVE' | 'INACTIVE';
export type EmployeeStatus = 'ACTIVE' | 'ON_LEAVE' | 'RESIGNED';
export type EmployeeType = 'PROBATION' | 'OFFICIAL';
export type WorkType = 'FULL_TIME' | 'PART_TIME';
// Chế độ làm việc (chốt 17/12/2026): quyết định được chấm công ở đâu, không đổi cách tính công.
export type WorkMode = 'OFFICE' | 'REMOTE' | 'HYBRID';
export type MaritalStatus = 'SINGLE' | 'MARRIED' | 'OTHER';
export type EducationLevel = 'HIGH_SCHOOL' | 'VOCATIONAL' | 'COLLEGE' | 'BACHELOR' | 'MASTER' | 'DOCTOR' | 'OTHER';
export type AccountStatus = 'ACTIVE' | 'TEMP_LOCKED' | 'LOCKED';
// Loại gốc của đơn: mỗi loại gốc có cách xử lý riêng viết trong code; HR tạo loại đơn dựa trên một loại gốc.
export type { ApprovalType, RequestGroup };
// Trạng thái chung của mọi yêu cầu cần duyệt; bảng của ATT, LVO, REC dùng chung.
export type RequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED' | 'EXPIRED' | 'COMPLETED';
// Ghi vào yêu cầu khi duyệt, từ chối, hủy.
export interface Decision {
  deciderId?: number | null;
  decidedAt?: string;
  reason?: string | null;
}
// Người duyệt của một cấp: vị trí so với người gửi, một vai trò (ai giữ vai trò cũng được) hoặc một người cụ thể.
export type ApproverKind = 'MANAGER' | 'UPPER_MANAGER' | 'HEAD' | 'ROLE' | 'EMPLOYEE';
export interface ApproverRef {
  kind: ApproverKind;
  roleId?: number | null;
  employeeId?: number | null;
}
// ANY: một người duyệt là đủ; ALL: mọi người trong cấp cùng duyệt (song song);
// SEQUENCE: mọi người duyệt lần lượt theo thứ tự xếp (chủ dự án chốt 24/12/2026).
export type LevelMode = 'ANY' | 'ALL' | 'SEQUENCE';
// Rẽ nhánh (chốt 18/12/2026): cấp từ 2 trở đi có thể chỉ áp dụng khi số ngày nghỉ hoặc số tiền của đơn đạt ngưỡng.
export type ConditionField = 'days' | 'amount';
export interface LevelCondition {
  field: ConditionField;
  min: number;
}
// Số liệu của một đơn dùng để xét điều kiện; loại đơn không có số nào thì để trống.
export type RequestValues = Partial<Record<ConditionField, number>>;
export interface WorkflowLevel {
  mode: LevelMode;
  approvers: ApproverRef[];
  when?: LevelCondition;
}
// Chuỗi duyệt cũ (một người hoặc một nhóm mỗi cấp), chỉ còn dùng để chuyển sang danh mục quy trình.
export interface ApprovalStep {
  kind: 'MANAGER' | 'HEAD' | 'HR' | 'BOARD' | 'EMPLOYEE';
  employeeId?: number | null;
}
export type ApprovalAction = 'APPROVE' | 'REJECT' | 'REQUEST_INFO' | 'SUPPLEMENT' | 'CANCEL';
export type TransferStatus = 'PENDING' | 'APPLIED' | 'CANCELLED' | 'FAILED';
export type ContractType = 'PROBATION' | 'FIXED_TERM' | 'INDEFINITE';
export type ResignationRequest = typeof resignationRequests.$inferSelect;
export type ProposalRequest = typeof proposalRequests.$inferSelect;
export type HrServiceRequest = typeof hrServiceRequests.$inferSelect;
export type ProfileRequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';
export interface ProfileChange {
  field: string;
  oldValue: string | null;
  newValue: string | null;
}

export const company = pgTable('company', {
  id: integer('id').primaryKey(),
  name: text('name').notNull(),
  taxCode: text('tax_code'),
  address: text('address'),
  phone: text('phone'),
  email: text('email'),
  logoFileId: integer('logo_file_id'),
});

export const departments = pgTable('departments', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  parentId: integer('parent_id').references((): AnyPgColumn => departments.id),
  headEmployeeId: integer('head_employee_id'),
  description: text('description'),
  status: text('status').$type<ActiveStatus>().notNull().default('ACTIVE'),
});

export const positions = pgTable('positions', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
  description: text('description'),
  status: text('status').$type<ActiveStatus>().notNull().default('ACTIVE'),
});

export const employees = pgTable(
  'employees',
  {
    id: serial('id').primaryKey(),
    code: text('code').notNull().unique(),
    fullName: text('full_name').notNull(),
    gender: text('gender').notNull(),
    birthDate: day('birth_date').notNull(),
    nationalId: text('national_id').unique(),
    phone: text('phone').notNull(),
    workEmail: text('work_email').notNull().unique(),
    personalEmail: text('personal_email'),
    address: text('address'),
    joinDate: day('join_date').notNull(),
    employeeType: text('employee_type').$type<EmployeeType>().notNull().default('PROBATION'),
    officialDate: day('official_date'),
    workType: text('work_type').$type<WorkType>().notNull().default('FULL_TIME'),
    workMode: text('work_mode').$type<WorkMode>().notNull().default('OFFICE'),
    birthPlace: text('birth_place'),
    hometown: text('hometown'),
    nationality: text('nationality'),
    ethnicity: text('ethnicity'),
    maritalStatus: text('marital_status').$type<MaritalStatus>(),
    nationalIdDate: day('national_id_date'),
    nationalIdPlace: text('national_id_place'),
    permanentAddress: text('permanent_address'),
    emergencyName: text('emergency_name'),
    emergencyRelation: text('emergency_relation'),
    emergencyPhone: text('emergency_phone'),
    educationLevel: text('education_level').$type<EducationLevel>(),
    major: text('major'),
    school: text('school'),
    departmentId: integer('department_id').notNull().references(() => departments.id),
    positionId: integer('position_id').notNull().references(() => positions.id),
    managerId: integer('manager_id').references((): AnyPgColumn => employees.id),
    status: text('status').$type<EmployeeStatus>().notNull().default('ACTIVE'),
    leaveFrom: day('leave_from'),
    leaveTo: day('leave_to'),
    resignDate: day('resign_date'),
    resignReason: text('resign_reason'),
    avatarFileId: integer('avatar_file_id'),
    // Hồ sơ người đã nghỉ việc được HR ẩn danh khi hết thời hạn lưu (chủ dự án chốt 30/12/2026).
    anonymizedAt: at('anonymized_at'),
    createdAt: at('created_at').notNull(),
  },
  (t) => [index('idx_employees_manager').on(t.managerId), index('idx_employees_department').on(t.departmentId)],
);

// Đợt tạm nghỉ đã kết thúc; đợt đang nghỉ hoặc đã hẹn nằm ở employees.leaveFrom, leaveTo.
export const employeeSuspensions = pgTable(
  'employee_suspensions',
  {
    id: serial('id').primaryKey(),
    employeeId: integer('employee_id').notNull().references(() => employees.id),
    fromDate: day('from_date').notNull(),
    toDate: day('to_date').notNull(),
  },
  (t) => [index('idx_suspensions_employee').on(t.employeeId)],
);

export const employeeHistory = pgTable(
  'employee_history',
  {
    id: serial('id').primaryKey(),
    employeeId: integer('employee_id').notNull().references(() => employees.id),
    at: at('at').notNull(),
    actorName: text('actor_name').notNull(),
    field: text('field').notNull(),
    oldValue: text('old_value'),
    newValue: text('new_value'),
    effectiveDate: day('effective_date'),
    note: text('note'),
  },
  (t) => [index('idx_history_employee').on(t.employeeId)],
);

// endDate rỗng là không xác định thời hạn. Hai cờ giúp mỗi hợp đồng chỉ nhắc HR một lần cho mỗi mốc.
export const contracts = pgTable(
  'contracts',
  {
    id: serial('id').primaryKey(),
    employeeId: integer('employee_id').notNull().references(() => employees.id),
    number: text('number').notNull().unique(),
    type: text('type').$type<ContractType>().notNull(),
    signedDate: day('signed_date').notNull(),
    startDate: day('start_date').notNull(),
    endDate: day('end_date'),
    terminatedDate: day('terminated_date'),
    terminationReason: text('termination_reason'),
    // Lý do HR ghi khi hợp đồng vượt giới hạn của Bộ luật Lao động (chủ dự án chốt 30/12/2026).
    limitReason: text('limit_reason'),
    note: text('note'),
    fileId: integer('file_id'),
    noticeSent: boolean('notice_sent').notNull().default(false),
    expirySent: boolean('expiry_sent').notNull().default(false),
    createdBy: text('created_by').notNull(),
    createdAt: at('created_at').notNull(),
  },
  (t) => [index('idx_contracts_employee').on(t.employeeId)],
);

// CORE-05: nhân viên đề nghị sửa thông tin cá nhân; chỉ các trường thay đổi được lưu, HR duyệt rồi mới ghi vào hồ sơ.
export const profileRequests = pgTable(
  'profile_requests',
  {
    id: serial('id').primaryKey(),
    // Đề nghị gửi trước khi vào bộ duyệt (13/12/2026) không có mã và loại đơn.
    code: text('code').unique(),
    employeeId: integer('employee_id').notNull().references(() => employees.id),
    requestTypeId: integer('request_type_id').references(() => requestTypes.id),
    changes: jsonb('changes').$type<ProfileChange[]>().notNull(),
    note: text('note'),
    status: text('status').$type<ProfileRequestStatus>().notNull().default('PENDING'),
    decidedBy: text('decided_by'),
    decidedAt: at('decided_at'),
    decisionReason: text('decision_reason'),
    createdAt: at('created_at').notNull(),
  },
  (t) => [index('idx_profile_requests_employee').on(t.employeeId)],
);

export const transfers = pgTable('transfers', {
  id: serial('id').primaryKey(),
  employeeId: integer('employee_id').notNull().references(() => employees.id),
  departmentId: integer('department_id').references(() => departments.id),
  positionId: integer('position_id').references(() => positions.id),
  managerId: integer('manager_id').references(() => employees.id),
  changeManager: boolean('change_manager').notNull().default(false),
  effectiveDate: day('effective_date').notNull(),
  reason: text('reason').notNull(),
  status: text('status').$type<TransferStatus>().notNull().default('PENDING'),
  error: text('error'),
  createdBy: text('created_by').notNull(),
  createdAt: at('created_at').notNull(),
});

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  employeeId: integer('employee_id').unique().references(() => employees.id),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  status: text('status').$type<AccountStatus>().notNull().default('ACTIVE'),
  mustChangePassword: boolean('must_change_password').notNull().default(true),
  failedAttempts: integer('failed_attempts').notNull().default(0),
  lockedUntil: at('locked_until'),
  lastLoginAt: at('last_login_at'),
  language: text('language').$type<Language>().notNull().default('vi'),
  createdAt: at('created_at').notNull(),
});

export const passwordHistory = pgTable('password_history', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').notNull().references(() => users.id),
  passwordHash: text('password_hash').notNull(),
  at: at('at').notNull(),
});

export const passwordResets = pgTable('password_resets', {
  tokenHash: text('token_hash').primaryKey(),
  userId: integer('user_id').notNull().references(() => users.id),
  expiresAt: at('expires_at').notNull(),
  usedAt: at('used_at'),
});

export const sessions = pgTable(
  'sessions',
  {
    tokenHash: text('token_hash').primaryKey(),
    userId: integer('user_id').notNull().references(() => users.id),
    createdAt: at('created_at').notNull(),
    lastSeenAt: at('last_seen_at').notNull(),
  },
  (t) => [index('idx_sessions_user').on(t.userId)],
);

export const roles = pgTable('roles', {
  id: serial('id').primaryKey(),
  code: text('code').unique(),
  name: text('name').notNull().unique(),
  description: text('description'),
  isSystem: boolean('is_system').notNull().default(false),
});

export const userRoles = pgTable(
  'user_roles',
  {
    userId: integer('user_id').notNull().references(() => users.id),
    roleId: integer('role_id').notNull().references(() => roles.id),
  },
  (t) => [primaryKey({ columns: [t.userId, t.roleId] })],
);

export const rolePermissions = pgTable(
  'role_permissions',
  {
    roleId: integer('role_id').notNull().references(() => roles.id, { onDelete: 'cascade' }),
    functionKey: text('function_key').notNull(),
    canView: boolean('can_view').notNull().default(false),
    canCreate: boolean('can_create').notNull().default(false),
    canUpdate: boolean('can_update').notNull().default(false),
    canDelete: boolean('can_delete').notNull().default(false),
    canApprove: boolean('can_approve').notNull().default(false),
    scope: text('scope').$type<Scope>().notNull().default('SELF'),
  },
  (t) => [primaryKey({ columns: [t.roleId, t.functionKey] })],
);

// Chuỗi duyệt cũ theo loại gốc; từ 13/12/2026 chỉ đọc một lần để tạo quy trình mặc định trong danh mục.
export const approvalPolicies = pgTable('approval_policies', {
  requestType: text('request_type').$type<ApprovalType>().primaryKey(),
  steps: jsonb('steps').$type<ApprovalStep[]>().notNull(),
});

// Quy trình duyệt (chủ dự án chốt 13/12/2026): tối đa 5 cấp đi lần lượt, mỗi cấp nhiều người duyệt.
// Mỗi dòng thuộc đúng một loại đơn hoặc loại nghỉ (chốt 24/12/2026), tên chỉ để đọc nhật ký nên không cần duy nhất.
export const approvalWorkflows = pgTable('approval_workflows', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  description: text('description'),
  levels: jsonb('levels').$type<WorkflowLevel[]>().notNull(),
  // Quy trình mặc định của một loại gốc: dùng cho đơn cũ và loại đơn chưa chọn quy trình, không xóa được.
  defaultFor: text('default_for').$type<ApprovalType>().unique(),
});

// Danh mục loại đơn ngoài loại nghỉ (loại nghỉ ở bảng leave_types của LVO vì có thuộc tính riêng).
export const requestTypes = pgTable('request_types', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull().unique(),
  base: text('base').$type<ApprovalType>().notNull(),
  workflowId: integer('workflow_id')
    .notNull()
    .references(() => approvalWorkflows.id),
  description: text('description'),
  status: text('status').$type<ActiveStatus>().notNull().default('ACTIVE'),
  isSystem: boolean('is_system').notNull().default(false),
});

// Phiên bản form của loại đơn (chủ dự án chốt 18/12/2026): chỉ thêm, không sửa, không xóa. Phiên bản lớn nhất là bản đang dùng.
// binding: tham số effect -> key trường; effectConfig: cấu hình của effect theo loại đơn (vd. OT trả lương hay nghỉ bù).
export const requestTypeVersions = pgTable(
  'request_type_versions',
  {
    id: serial('id').primaryKey(),
    requestTypeId: integer('request_type_id')
      .notNull()
      .references(() => requestTypes.id),
    version: integer('version').notNull(),
    form: jsonb('form').$type<FormSchema>().notNull(),
    binding: jsonb('binding').$type<Binding>().notNull().default({}),
    effectConfig: jsonb('effect_config').$type<Record<string, string>>().notNull().default({}),
    createdByName: text('created_by_name').notNull(),
    createdAt: at('created_at').notNull(),
  },
  (t) => [unique('uq_request_type_version').on(t.requestTypeId, t.version)],
);

// Nội dung các trường thêm của từng đơn, chụp lại lúc gửi; dùng chung cho mọi loại đơn như nhật ký duyệt.
export const requestValues = pgTable(
  'request_values',
  {
    requestType: text('request_type').$type<ApprovalType>().notNull(),
    requestId: integer('request_id').notNull(),
    fields: jsonb('fields').$type<FieldValue[]>().notNull(),
    // Phiên bản form lúc gửi đơn; đơn tạo bằng trường cũ không có.
    versionId: integer('version_id').references(() => requestTypeVersions.id),
  },
  (t) => [primaryKey({ columns: [t.requestType, t.requestId] })],
);

// Nhật ký duyệt từng cấp và yêu cầu bổ sung, dùng chung cho mọi loại đơn của ATT, LVO.
export const approvalActions = pgTable(
  'approval_actions',
  {
    id: serial('id').primaryKey(),
    requestType: text('request_type').$type<ApprovalType>().notNull(),
    requestId: integer('request_id').notNull(),
    level: integer('level').notNull(),
    action: text('action').$type<ApprovalAction>().notNull(),
    actorEmployeeId: integer('actor_employee_id'),
    actorName: text('actor_name').notNull(),
    note: text('note'),
    // Phần người duyệt của cấp mà lượt duyệt này hoàn thành; null là lượt cũ (mỗi cấp một người).
    slots: jsonb('slots').$type<string[]>(),
    at: at('at').notNull(),
  },
  (t) => [index('idx_approval_actions_request').on(t.requestType, t.requestId)],
);

// Đơn đề xuất (chủ dự án chốt 18/12/2026): chỉ duyệt, không tác động gì sau đó. Số tiền, file là trường của loại đơn.
export const proposalRequests = pgTable('proposal_requests', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  employeeId: integer('employee_id').notNull().references(() => employees.id),
  requestTypeId: integer('request_type_id').references(() => requestTypes.id),
  title: text('title').notNull(),
  reason: text('reason').notNull(),
  status: text('status').$type<RequestStatus>().notNull().default('PENDING'),
  deciderId: integer('decider_id'),
  decidedAt: at('decided_at'),
  decisionReason: text('decision_reason'),
  createdAt: at('created_at').notNull(),
});

// Yêu cầu dịch vụ nhân sự (chủ dự án chốt 22/12/2026): giấy xác nhận, thiết bị, tài khoản...; HR duyệt là xong. Chi tiết là trường của loại đơn.
export const hrServiceRequests = pgTable('hr_service_requests', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  employeeId: integer('employee_id').notNull().references(() => employees.id),
  requestTypeId: integer('request_type_id').references(() => requestTypes.id),
  title: text('title').notNull(),
  reason: text('reason').notNull(),
  status: text('status').$type<RequestStatus>().notNull().default('PENDING'),
  deciderId: integer('decider_id'),
  decidedAt: at('decided_at'),
  decisionReason: text('decision_reason'),
  createdAt: at('created_at').notNull(),
});

// Đơn xin nghỉ việc (chủ dự án chốt 19/11/2026): nhân viên gửi, duyệt nhiều cấp như các đơn khác; duyệt xong HR cho nghỉ việc ở hồ sơ thì đơn Hoàn thành.
export const resignationRequests = pgTable('resignation_requests', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  employeeId: integer('employee_id').notNull().references(() => employees.id),
  // Loại đơn trong danh mục; null là loại hệ thống của loại gốc (đơn tạo trước khi có danh mục).
  requestTypeId: integer('request_type_id').references(() => requestTypes.id),
  lastDate: day('last_date').notNull(),
  reason: text('reason').notNull(),
  status: text('status').$type<RequestStatus>().notNull().default('PENDING'),
  deciderId: integer('decider_id'),
  decidedAt: at('decided_at'),
  decisionReason: text('decision_reason'),
  createdAt: at('created_at').notNull(),
});

// HOME-01: bảng tin nội bộ do HR đăng. departmentIds rỗng là gửi cả công ty; chọn phòng ban thì gồm cả phòng con.
export const announcements = pgTable('announcements', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  body: text('body').notNull(),
  pinned: boolean('pinned').notNull().default(false),
  departmentIds: jsonb('department_ids').$type<number[]>().notNull(),
  visibleUntil: day('visible_until'),
  // Trang trong ứng dụng mà tin dẫn tới, vd. văn bản vừa đăng ở Tài liệu công ty.
  link: text('link'),
  createdBy: text('created_by').notNull(),
  createdAt: at('created_at').notNull(),
  updatedAt: at('updated_at'),
});

export const announcementReads = pgTable(
  'announcement_reads',
  {
    announcementId: integer('announcement_id').notNull().references(() => announcements.id, { onDelete: 'cascade' }),
    userId: integer('user_id').notNull().references(() => users.id),
    readAt: at('read_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.announcementId, t.userId] })],
);

export type Employee = typeof employees.$inferSelect;
export type Announcement = typeof announcements.$inferSelect;
export type User = typeof users.$inferSelect;
export type Transfer = typeof transfers.$inferSelect;
export type Contract = typeof contracts.$inferSelect;
export type ProfileRequest = typeof profileRequests.$inferSelect;

// Tài liệu công ty: nội quy, quy chế, quy định... HR tải lên, mọi người xem. AGT-03 đọc phiên bản đang hiệu lực để trả lời
// (chủ dự án chốt 18/11/2026: văn bản nằm ở CORE thay cho agt_documents; AGT chỉ giữ đoạn văn và vector).
export const companyDocuments = pgTable('company_documents', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  category: text('category').notNull(),
  number: text('number'),
  description: text('description'),
  status: text('status').$type<ActiveStatus>().notNull().default('ACTIVE'),
  createdBy: text('created_by').notNull(),
  createdAt: at('created_at').notNull(),
  updatedAt: at('updated_at'),
});

// Sửa đổi văn bản là thêm phiên bản mới, bản cũ giữ lại để tra cứu.
export const companyDocumentVersions = pgTable(
  'company_document_versions',
  {
    id: serial('id').primaryKey(),
    documentId: integer('document_id').notNull().references(() => companyDocuments.id, { onDelete: 'cascade' }),
    version: integer('version').notNull(),
    fileId: integer('file_id').notNull(),
    effectiveDate: day('effective_date').notNull(),
    note: text('note'),
    uploadedBy: text('uploaded_by').notNull(),
    createdAt: at('created_at').notNull(),
  },
  (t) => [unique('company_document_version_once').on(t.documentId, t.version)],
);

export type CompanyDocument = typeof companyDocuments.$inferSelect;
export type CompanyDocumentVersion = typeof companyDocumentVersions.$inferSelect;
