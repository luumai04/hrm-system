import { t } from '../../../shared/i18n/index.ts';
import type { Actor, Scope } from '../../../shared/actor.ts';
import { audit } from '../../../shared/audit.ts';
import { tx } from '../../../shared/db.ts';
import { fail, forbidden, notFound } from '../../../shared/errors.ts';
import type { Notifier } from '../../../shared/notifier.ts';
import { hasRole } from './access.ts';
import * as repo from '../models/account.repo.ts';
import { hashPassword, tempPassword, type AuthService } from './auth.service.ts';
import { FUNCTIONS } from '../models/catalog.ts';
import * as employees from '../models/employee.repo.ts';

export { AUDIT_GROUP_KEYS } from '../models/account.repo.ts';

export async function createUser(values: { employeeId?: number | null; email: string; password: string; mustChange?: boolean; roleIds: number[] }) {
  const passwordHash = hashPassword(values.password);
  const id = await repo.insertUser({ employeeId: values.employeeId ?? null, email: values.email, passwordHash, mustChange: values.mustChange ?? true });
  await repo.addPasswordHistory(id, passwordHash);
  await repo.replaceUserRoles(id, values.roleIds);
  return id;
}

// Tên hiển thị của chức năng trong bảng phân quyền và các trang nhật ký.
export const functionName = (key: string) => t(FUNCTIONS.find((fn) => fn.key === key)?.name ?? key);

// Loại đối tượng trong nhật ký thao tác: phần lớn trùng mã chức năng, bảng này cho loại không trùng hoặc cần tên ngắn hơn.
const objectTypeName = (type: string) =>
  ({
    employee: t('Nhân viên'),
    user: t('Tài khoản'),
    role: t('Vai trò'),
    department: t('Phòng ban'),
    position: t('Chức danh'),
    company: t('Thông tin công ty'),
    settings: t('Cấu hình'),
    'core.contract': t('Hợp đồng'),
    'rec.candidate': t('Hồ sơ ứng viên'),
    'rec.pipeline': t('Hồ sơ ứng viên'),
    'aie.evaluation': t('Đánh giá AI'),
    'aie.question': t('Câu hỏi phỏng vấn'),
    'aie.interview_summary': t('Tổng hợp phỏng vấn'),
    'aie.talent': t('Kho hồ sơ'),
  })[type] ?? functionName(type);

export interface PermissionInput {
  key: string;
  view: boolean;
  create: boolean;
  update: boolean;
  delete: boolean;
  approve: boolean;
  scope: Scope;
}

export function createAccountService({ notifier, auth }: { notifier: Notifier; auth: AuthService }) {
  const isAdminAccount = async (userId: number) => (await repo.roleCodesOfUser(userId)).includes('ADMIN');

  // HR không đụng được tài khoản có vai trò Admin (CORE mục 2.2).
  async function assertManageable(actor: Actor, userId: number) {
    if (!hasRole(actor, 'ADMIN') && (await isAdminAccount(userId))) forbidden();
  }

  // BR-CORE-20: luôn còn ít nhất một System Admin hoạt động.
  async function assertKeepsAdmin(userId: number) {
    if ((await isAdminAccount(userId)) && !(await repo.countOtherActiveAdmins(userId))) {
      fail('VALIDATION', 'Hệ thống phải luôn có ít nhất 1 tài khoản System Admin hoạt động.');
    }
  }

  async function list(query: Parameters<typeof repo.listAccounts>[0]) {
    const { rows, total } = await repo.listAccounts(query);
    return { total, rows: await Promise.all(rows.map(async (r) => ({ ...r, roleIds: await repo.roleIdsOfUser(r.id) }))) };
  }

  async function create(actor: Actor, { employeeId, roleIds }: { employeeId: number; roleIds: number[] }) {
    const employee = (await employees.findEmployee(employeeId)) ?? notFound('Nhân viên');
    if (employee.status === 'RESIGNED') fail('VALIDATION', 'Không tạo tài khoản cho nhân viên đã nghỉ việc.');
    if (await repo.findUserByEmployee(employeeId)) fail('VALIDATION', 'Nhân viên đã có tài khoản.');
    if (!roleIds.length) fail('VALIDATION', 'Tài khoản phải có ít nhất 1 vai trò.');
    // Ban giám đốc thấy mọi dữ liệu nhạy cảm nên cũng chỉ Admin được gán, như vai trò Admin.
    if ((await repo.roleCodes(roleIds)).some((code) => code === 'ADMIN' || code === 'BOARD') && !hasRole(actor, 'ADMIN')) forbidden();
    const password = tempPassword();
    const id = await tx(async () => {
      const userId = await createUser({ employeeId, email: employee.workEmail, password, roleIds });
      await audit(actor, 'Tạo tài khoản', 'user', userId, null, { employeeId, roleIds });
      await notifier.toEmployees([employeeId], () => ({
        code: 'NTF-CORE-01',
        title: t('Tài khoản Onroll của bạn đã được tạo'),
        body: t('Tên đăng nhập: {workEmail}. Mật khẩu tạm: {password}. Bạn cần đổi mật khẩu ở lần đăng nhập đầu.', { workEmail: employee.workEmail, password }),
        email: true,
      }));
      return userId;
    });
    return { id, tempPassword: notifier.mailLive() ? undefined : password };
  }

  async function resetPassword(actor: Actor, id: number) {
    const user = (await repo.findUser(id)) ?? notFound('Tài khoản');
    await assertManageable(actor, id);
    if (user.status === 'LOCKED') fail('VALIDATION', 'Tài khoản đang bị khóa, hãy mở khóa trước.');
    await audit(actor, 'Đặt lại mật khẩu', 'user', id);
    return { resetLink: (await auth.issueReset(id)) ?? undefined };
  }

  async function setLock(actor: Actor, id: number, lock: boolean) {
    if (!(await repo.findUser(id))) notFound('Tài khoản');
    await assertManageable(actor, id);
    if (id === actor.id) fail('VALIDATION', 'Bạn không thể tự khóa tài khoản của mình.');
    if (lock) await assertKeepsAdmin(id);
    await tx(async () => {
      await repo.setUserStatus(id, lock ? 'LOCKED' : 'ACTIVE');
      if (lock) await repo.deleteUserSessions(id);
      await audit(actor, lock ? 'Khóa tài khoản' : 'Mở khóa tài khoản', 'user', id);
    });
  }

  async function setRoles(actor: Actor, id: number, roleIds: number[]) {
    if (id === actor.id) fail('VALIDATION', 'Không ai được tự sửa vai trò của chính mình.');
    if (!(await repo.findUser(id))) notFound('Tài khoản');
    if (!roleIds.length) fail('VALIDATION', 'Tài khoản phải có ít nhất 1 vai trò.');
    const adminRole = (await repo.findRoleByCode('ADMIN'))!;
    if (!roleIds.includes(adminRole.id)) await assertKeepsAdmin(id);
    const before = await repo.roleIdsOfUser(id);
    await tx(async () => {
      await repo.replaceUserRoles(id, roleIds);
      await repo.deleteUserSessions(id);
      await audit(actor, 'Gán vai trò', 'user', id, before, roleIds);
    });
  }

  async function createRole(actor: Actor, { name, description, copyFromId }: { name: string; description: string | null; copyFromId: number | null }) {
    if (await repo.roleNameTaken(name)) fail('VALIDATION', 'Tên vai trò đã tồn tại.');
    return tx(async () => {
      const id = await repo.insertRole(name, description);
      if (copyFromId) await repo.copyPermissions(id, copyFromId);
      await audit(actor, 'Tạo vai trò', 'role', id, null, { name, copyFromId });
      return repo.findRole(id);
    });
  }

  async function updateRole(actor: Actor, id: number, { name, description }: { name: string; description: string | null }) {
    const role = (await repo.findRole(id)) ?? notFound('Vai trò');
    if (role.isSystem) fail('VALIDATION', 'Không đổi tên vai trò hệ thống.');
    if (await repo.roleNameTaken(name, id)) fail('VALIDATION', 'Tên vai trò đã tồn tại.');
    await repo.updateRole(id, name, description);
    await audit(actor, 'Sửa vai trò', 'role', id, role, { name, description });
    return repo.findRole(id);
  }

  async function deleteRole(actor: Actor, id: number) {
    const role = (await repo.findRole(id)) ?? notFound('Vai trò');
    if (role.isSystem) fail('VALIDATION', 'Không xóa được vai trò hệ thống.');
    if (await repo.roleAccountCount(id)) fail('VALIDATION', 'Vai trò còn tài khoản được gán.');
    await repo.deleteRole(id);
    await audit(actor, 'Xóa vai trò', 'role', id, role);
  }

  async function permissions(id: number) {
    const rows = new Map((await repo.permissionRows(id)).map((r) => [r.functionKey, r]));
    return FUNCTIONS.map((fn) => {
      const row = rows.get(fn.key);
      return {
        key: fn.key,
        name: t(fn.name),
        actions: fn.actions,
        view: row?.canView ?? false,
        create: row?.canCreate ?? false,
        update: row?.canUpdate ?? false,
        delete: row?.canDelete ?? false,
        approve: row?.canApprove ?? false,
        scope: row?.scope ?? ('SELF' as Scope),
      };
    });
  }

  async function setPermissions(actor: Actor, id: number, items: PermissionInput[]) {
    const role = (await repo.findRole(id)) ?? notFound('Vai trò');
    // System Admin luôn toàn quyền (chủ dự án chốt 13/12/2026), cũng tránh khóa hệ thống (CORE mục 2.3).
    if (role.code === 'ADMIN') fail('VALIDATION', 'System Admin luôn có toàn quyền hệ thống, không sửa được quyền của vai trò này.');
    if (hasRole(actor, role.code)) fail('VALIDATION', 'Không ai được tự sửa quyền của vai trò mình đang giữ.');
    const before = await permissions(id);
    await tx(async () => {
      await repo.deletePermissions(id, []);
      for (const item of items) {
        // BR-CORE-22: có quyền ghi hoặc duyệt thì tự có quyền xem.
        const view = item.view || item.create || item.update || item.delete || item.approve;
        if (view) await repo.insertPermission(id, item.key, { ...item, view });
      }
      await audit(actor, 'Sửa quyền vai trò', 'role', id, before, items);
    });
    return permissions(id);
  }

  // Danh mục chức năng để màn phân quyền dựng ma trận.
  const functions = () => FUNCTIONS.map(({ key, name, actions }) => ({ key, name: t(name), actions }));

  async function auditLog(filter: Parameters<typeof repo.listAudit>[0]) {
    const { rows, total } = await repo.listAudit(filter);
    const names = await repo.auditObjectNames(rows);
    return { total, rows: rows.map((r) => ({ ...r, objectTypeName: objectTypeName(r.objectType), objectName: names.get(`${r.objectType}:${r.objectId}`) ?? null })) };
  }

  // Thông báo trong ứng dụng của người đang đăng nhập.
  const notifications = (actor: Actor) => repo.notificationsOf(actor.id!);
  const readAllNotifications = (actor: Actor) => repo.markAllNotificationsRead(actor.id!);
  const readNotification = (actor: Actor, id: number) => repo.markNotificationRead(id, actor.id!);

  return {
    list,
    create,
    resetPassword,
    setLock,
    setRoles,
    listRoles: repo.listRoles,
    createRole,
    updateRole,
    deleteRole,
    functions,
    permissions,
    setPermissions,
    audit: auditLog,
    notifications,
    readAllNotifications,
    readNotification,
  };
}
