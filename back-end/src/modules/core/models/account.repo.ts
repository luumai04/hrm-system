import { and, asc, count, desc, eq, gte, ilike, inArray, isNull, lte, ne, not, notInArray, notLike, or, sql } from 'drizzle-orm';
import type { Permission } from '../../../shared/actor.ts';
import { nowStr } from '../../../shared/clock.ts';
import { db, first } from '../../../shared/db.ts';
import type { Language } from '../../../shared/i18n/index.ts';
import type { Directory, Recipient } from '../../../shared/notifier.ts';
import { auditLogs, notifications } from '../../../shared/schema.ts';
import { contracts, departments, employees, passwordHistory, passwordResets, positions, rolePermissions, roles, sessions, userRoles, users, type AccountStatus } from './schema.ts';

export const findUser = (id: number) => first(db().select().from(users).where(eq(users.id, id)));
export const findUserByEmail = (email: string) => first(db().select().from(users).where(eq(users.email, email.toLowerCase())));
export const findUserByEmployee = (employeeId: number) => first(db().select().from(users).where(eq(users.employeeId, employeeId)));

export async function insertUser(values: { employeeId: number | null; email: string; passwordHash: string; mustChange: boolean }) {
  const [row] = await db()
    .insert(users)
    .values({
      employeeId: values.employeeId,
      email: values.email.toLowerCase(),
      passwordHash: values.passwordHash,
      mustChangePassword: values.mustChange,
      createdAt: nowStr(),
    })
    .returning({ id: users.id });
  return row.id;
}

export const setUserEmail = (employeeId: number, email: string) => db().update(users).set({ email: email.toLowerCase() }).where(eq(users.employeeId, employeeId));
export const setUserStatus = (id: number, status: AccountStatus) =>
  db().update(users).set({ status, failedAttempts: 0, lockedUntil: null }).where(eq(users.id, id));
export const setFailedAttempts = (id: number, failedAttempts: number) => db().update(users).set({ failedAttempts }).where(eq(users.id, id));
export const tempLockUser = (id: number, failedAttempts: number, lockedUntil: string) =>
  db().update(users).set({ status: 'TEMP_LOCKED', failedAttempts, lockedUntil }).where(eq(users.id, id));
export const markLogin = (id: number) => db().update(users).set({ failedAttempts: 0, lastLoginAt: nowStr() }).where(eq(users.id, id));
export const setPassword = (id: number, passwordHash: string, mustChangePassword: boolean) =>
  db().update(users).set({ passwordHash, mustChangePassword, status: 'ACTIVE', failedAttempts: 0, lockedUntil: null }).where(eq(users.id, id));

export const setLanguage = (id: number, language: Language) => db().update(users).set({ language }).where(eq(users.id, id));

export const addPasswordHistory = (userId: number, passwordHash: string) => db().insert(passwordHistory).values({ userId, passwordHash, at: nowStr() });
export const recentPasswords = async (userId: number, limit: number) =>
  (await db().select({ hash: passwordHistory.passwordHash }).from(passwordHistory).where(eq(passwordHistory.userId, userId)).orderBy(desc(passwordHistory.id)).limit(limit)).map((r) => r.hash);

export const insertReset = (tokenHash: string, userId: number, expiresAt: string) => db().insert(passwordResets).values({ tokenHash, userId, expiresAt });
export const findReset = (tokenHash: string) => first(db().select().from(passwordResets).where(eq(passwordResets.tokenHash, tokenHash)));
export const useReset = (tokenHash: string) => db().update(passwordResets).set({ usedAt: nowStr() }).where(eq(passwordResets.tokenHash, tokenHash));

export const findSession = (tokenHash: string) => first(db().select().from(sessions).where(eq(sessions.tokenHash, tokenHash)));
export const insertSession = (tokenHash: string, userId: number) => db().insert(sessions).values({ tokenHash, userId, createdAt: nowStr(), lastSeenAt: nowStr() });
export const touchSession = (tokenHash: string) => db().update(sessions).set({ lastSeenAt: nowStr() }).where(eq(sessions.tokenHash, tokenHash));
export const deleteSession = (tokenHash: string) => db().delete(sessions).where(eq(sessions.tokenHash, tokenHash));
export const deleteUserSessions = (userId: number, exceptHash?: string) =>
  db().delete(sessions).where(and(eq(sessions.userId, userId), exceptHash ? ne(sessions.tokenHash, exceptHash) : undefined));

const roleNames = sql<string | null>`(SELECT string_agg(r.name, ', ') FROM ${userRoles} ur JOIN ${roles} r ON r.id = ur.role_id WHERE ur.user_id = ${users.id})`;

export async function listAccounts({ q, status, limit, offset }: { q?: string; status?: AccountStatus; limit: number; offset: number }) {
  const where = and(
    status ? eq(users.status, status) : undefined,
    q ? or(ilike(users.email, `%${q}%`), ilike(employees.fullName, `%${q}%`)) : undefined,
  );
  const [{ total }] = await db().select({ total: count() }).from(users).leftJoin(employees, eq(employees.id, users.employeeId)).where(where);
  const rows = await db()
    .select({
      id: users.id,
      email: users.email,
      status: users.status,
      employeeId: users.employeeId,
      lastLoginAt: users.lastLoginAt,
      lockedUntil: users.lockedUntil,
      employeeCode: employees.code,
      fullName: employees.fullName,
      roleNames,
    })
    .from(users)
    .leftJoin(employees, eq(employees.id, users.employeeId))
    .where(where)
    .orderBy(asc(users.id))
    .limit(limit)
    .offset(offset);
  return { rows, total };
}

export const roleIdsOfUser = async (userId: number) =>
  (await db().select({ id: userRoles.roleId }).from(userRoles).where(eq(userRoles.userId, userId))).map((r) => r.id);
export const roleCodesOfUser = async (userId: number) =>
  (await db().select({ code: roles.code }).from(roles).innerJoin(userRoles, eq(userRoles.roleId, roles.id)).where(eq(userRoles.userId, userId)))
    .flatMap((r) => (r.code ? [r.code] : []));
export const roleCodes = async (ids: number[]) =>
  (await db().select({ code: roles.code }).from(roles).where(inArray(roles.id, ids))).flatMap((r) => (r.code ? [r.code] : []));

export async function replaceUserRoles(userId: number, roleIds: number[]) {
  await db().delete(userRoles).where(eq(userRoles.userId, userId));
  if (roleIds.length) await db().insert(userRoles).values([...new Set(roleIds)].map((roleId) => ({ userId, roleId })));
}

export async function countOtherActiveAdmins(userId: number) {
  const [{ n }] = await db()
    .select({ n: count() })
    .from(users)
    .innerJoin(userRoles, eq(userRoles.userId, users.id))
    .innerJoin(roles, eq(roles.id, userRoles.roleId))
    .where(and(eq(roles.code, 'ADMIN'), eq(users.status, 'ACTIVE'), ne(users.id, userId)));
  return n;
}

export const listRoles = () =>
  db()
    .select({
      id: roles.id,
      code: roles.code,
      name: roles.name,
      description: roles.description,
      isSystem: roles.isSystem,
      accountCount: sql<number>`(SELECT count(*)::int FROM ${userRoles} ur WHERE ur.role_id = ${roles.id})`,
    })
    .from(roles)
    .orderBy(desc(roles.isSystem), asc(roles.name));

export const findRole = (id: number) => first(db().select().from(roles).where(eq(roles.id, id)));
export const findRoleByCode = (code: string) => first(db().select().from(roles).where(eq(roles.code, code)));
export const roleNameTaken = async (name: string, exceptId?: number) =>
  Boolean(await first(db().select({ id: roles.id }).from(roles).where(and(sql`lower(${roles.name}) = lower(${name})`, exceptId ? ne(roles.id, exceptId) : undefined))));
export async function insertRole(name: string, description: string | null) {
  const [row] = await db().insert(roles).values({ name, description }).returning({ id: roles.id });
  return row.id;
}
export const updateRole = (id: number, name: string, description: string | null) => db().update(roles).set({ name, description }).where(eq(roles.id, id));
export const deleteRole = (id: number) => db().delete(roles).where(eq(roles.id, id));
export const roleAccountCount = async (id: number) => (await db().select({ n: count() }).from(userRoles).where(eq(userRoles.roleId, id)))[0].n;
export const upsertSystemRole = (role: { code: string; name: string; description: string }) =>
  db().insert(roles).values({ ...role, isSystem: true }).onConflictDoUpdate({ target: roles.code, set: { description: role.description } });
export const systemRoles = () => db().select({ id: roles.id, code: roles.code }).from(roles).where(eq(roles.isSystem, true));

export const permissionRows = (roleId: number) => db().select().from(rolePermissions).where(eq(rolePermissions.roleId, roleId));
export const permissionRowsOfUser = (userId: number) =>
  db()
    .select({ row: rolePermissions })
    .from(rolePermissions)
    .innerJoin(userRoles, eq(userRoles.roleId, rolePermissions.roleId))
    .where(eq(userRoles.userId, userId))
    .then((rows) => rows.map((r) => r.row));
export async function copyPermissions(toRoleId: number, fromRoleId: number) {
  const rows = await permissionRows(fromRoleId);
  if (rows.length) await db().insert(rolePermissions).values(rows.map((r) => ({ ...r, roleId: toRoleId })));
}
export const deletePermissions = (roleId: number, keepKeys: string[]) =>
  db().delete(rolePermissions).where(and(eq(rolePermissions.roleId, roleId), keepKeys.length ? notInArray(rolePermissions.functionKey, keepKeys) : undefined));
export function insertPermission(roleId: number, functionKey: string, p: Permission & { scope: NonNullable<Permission['scope']> }, keepExisting = false) {
  const insert = db().insert(rolePermissions).values({
    roleId,
    functionKey,
    canView: p.view,
    canCreate: p.create,
    canUpdate: p.update,
    canDelete: p.delete,
    canApprove: p.approve,
    scope: p.scope,
  });
  return keepExisting ? insert.onConflictDoNothing() : insert;
}
// Đặt lại toàn bộ quyền của một vai trò (System Admin luôn đủ quyền, kể cả chức năng mới thêm).
export async function replacePermissions(roleId: number, items: { key: string; grant: Permission & { scope: NonNullable<Permission['scope']> } }[]) {
  await deletePermissions(roleId, []);
  for (const { key, grant } of items) await insertPermission(roleId, key, grant);
}

// Nhóm thao tác để lọc nhật ký. Đăng nhập đứng riêng vì chiếm phần lớn số dòng.
const isLogin = ilike(auditLogs.action, 'Đăng nhập%');
const SYSTEM_TYPES = ['user', 'role', 'settings', 'company'];
const AUDIT_GROUPS = {
  login: isLogin,
  people: and(or(ilike(auditLogs.objectType, 'core.%'), notLike(auditLogs.objectType, '%.%')), notInArray(auditLogs.objectType, SYSTEM_TYPES)),
  attendance: ilike(auditLogs.objectType, 'att.%'),
  leave: ilike(auditLogs.objectType, 'lvo.%'),
  recruitment: ilike(auditLogs.objectType, 'rec.%'),
  ai: or(ilike(auditLogs.objectType, 'aie.%'), ilike(auditLogs.objectType, 'agt.%')),
  system: and(inArray(auditLogs.objectType, SYSTEM_TYPES), not(isLogin)),
};
export type AuditGroup = keyof typeof AUDIT_GROUPS;
export const AUDIT_GROUP_KEYS = Object.keys(AUDIT_GROUPS) as [AuditGroup, ...AuditGroup[]];

export async function listAudit({ q, from, to, group, limit, offset }: { q?: string; from?: string; to?: string; group?: AuditGroup; limit: number; offset: number }) {
  const where = and(
    q ? or(ilike(auditLogs.action, `%${q}%`), ilike(auditLogs.actorName, `%${q}%`), ilike(auditLogs.objectType, `%${q}%`)) : undefined,
    from ? gte(auditLogs.at, `${from} 00:00:00`) : undefined,
    to ? lte(auditLogs.at, `${to} 23:59:59`) : undefined,
    group && AUDIT_GROUPS[group],
  );
  const [{ total }] = await db().select({ total: count() }).from(auditLogs).where(where);
  return { total, rows: await db().select().from(auditLogs).where(where).orderBy(desc(auditLogs.id)).limit(limit).offset(offset) };
}

// Tên đối tượng trong nhật ký, chỉ với bảng của CORE; đối tượng đã xóa hoặc của module khác thì không có tên.
const AUDIT_NAMES: Record<string, (ids: number[]) => Promise<{ id: number; name: string }[]>> = {
  employee: (ids) => db().select({ id: employees.id, name: employees.fullName }).from(employees).where(inArray(employees.id, ids)),
  user: (ids) => db().select({ id: users.id, name: users.email }).from(users).where(inArray(users.id, ids)),
  role: (ids) => db().select({ id: roles.id, name: roles.name }).from(roles).where(inArray(roles.id, ids)),
  department: (ids) => db().select({ id: departments.id, name: departments.name }).from(departments).where(inArray(departments.id, ids)),
  position: (ids) => db().select({ id: positions.id, name: positions.name }).from(positions).where(inArray(positions.id, ids)),
  'core.contract': (ids) => db().select({ id: contracts.id, name: contracts.number }).from(contracts).where(inArray(contracts.id, ids)),
};
export async function auditObjectNames(rows: { objectType: string; objectId: string | null }[]) {
  const names = new Map<string, string>();
  for (const [type, find] of Object.entries(AUDIT_NAMES)) {
    const ids = [...new Set(rows.filter((r) => r.objectType === type).map((r) => Number(r.objectId)).filter(Number.isInteger))].filter(Boolean);
    if (ids.length) for (const { id, name } of await find(ids)) names.set(`${type}:${id}`, name);
  }
  return names;
}

export async function notificationsOf(userId: number) {
  const [{ unread }] = await db().select({ unread: count() }).from(notifications).where(and(eq(notifications.userId, userId), isNull(notifications.readAt)));
  return { unread, rows: await db().select().from(notifications).where(eq(notifications.userId, userId)).orderBy(desc(notifications.id)).limit(30) };
}
export const markAllNotificationsRead = (userId: number) =>
  db().update(notifications).set({ readAt: nowStr() }).where(and(eq(notifications.userId, userId), isNull(notifications.readAt)));
export const markNotificationRead = (id: number, userId: number) =>
  db().update(notifications).set({ readAt: nowStr() }).where(and(eq(notifications.id, id), eq(notifications.userId, userId)));

const recipient = { id: users.id, email: users.email, language: users.language };
const clean = (ids: (number | null | undefined)[]) => [...new Set(ids.filter((v): v is number => Boolean(v)))];

export const directory: Directory = {
  byUserIds: (ids): Promise<Recipient[]> => db().select(recipient).from(users).where(inArray(users.id, clean(ids))),
  byEmployeeIds: (ids): Promise<Recipient[]> => db().select(recipient).from(users).where(inArray(users.employeeId, clean(ids))),
  byRole: (code): Promise<Recipient[]> =>
    db()
      .select(recipient)
      .from(users)
      .innerJoin(userRoles, eq(userRoles.userId, users.id))
      .innerJoin(roles, eq(roles.id, userRoles.roleId))
      .where(and(eq(roles.code, code), eq(users.status, 'ACTIVE'))),
};

// Trang Tổng quan của System Admin.
export const accountStatusCounts = () => db().select({ status: users.status, n: count() }).from(users).groupBy(users.status);
export const activeEmployeesWithoutAccount = async () =>
  (
    await db()
      .select({ n: count() })
      .from(employees)
      .leftJoin(users, eq(users.employeeId, employees.id))
      .where(and(ne(employees.status, 'RESIGNED'), isNull(users.id)))
  )[0].n;
