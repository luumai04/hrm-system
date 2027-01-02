import { createHash } from 'node:crypto';
import { inArray, type SQL } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import type { Action, Actor, Permission, Scope } from '../../../shared/actor.ts';
import { minutesBetween, nowStr } from '../../../shared/clock.ts';
import { forbidden } from '../../../shared/errors.ts';
import { setting } from '../../../shared/settings.ts';
import * as accounts from '../models/account.repo.ts';
import * as employees from '../models/employee.repo.ts';
import * as org from '../models/org.repo.ts';
import { INTERVIEWER_FUNCTIONS } from '../models/catalog.ts';
import type { User } from '../models/schema.ts';
import type { InterviewPort } from '../ports.ts';

const ACTIONS: Action[] = ['view', 'create', 'update', 'delete', 'approve'];
const COLUMNS = { view: 'canView', create: 'canCreate', update: 'canUpdate', delete: 'canDelete', approve: 'canApprove' } as const;
const SCOPE_RANK: Record<Scope, number> = { SELF: 1, TEAM: 2, DEPT: 3, ALL: 4 };

export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

// Gán khi dựng module CORE; loadActor được gọi từ nhiều nơi nên không nhận port qua tham số.
let interviews: InterviewPort;
export const useInterviewPort = (port: InterviewPort) => {
  interviews = port;
};

// Đọc mới ở mỗi request để đổi quyền có hiệu lực ngay (BR-CORE-21).
// Nhiều vai trò: hợp quyền, phạm vi lấy rộng nhất (CORE mục 2.1).
async function loadPermissions({ id, employeeId }: User) {
  const perms: Record<string, Permission> = {};
  const rows = await accounts.permissionRowsOfUser(id);
  const byAssignment = (row: (typeof rows)[number]) => row.scope === 'SELF' && INTERVIEWER_FUNCTIONS.includes(row.functionKey);
  const isInterviewer = employeeId !== null && rows.some(byAssignment) && (await interviews.isInterviewer(employeeId));
  for (const row of rows) {
    if (byAssignment(row) && !isInterviewer) continue;
    const p = (perms[row.functionKey] ??= { view: false, create: false, update: false, delete: false, approve: false, scope: null });
    for (const action of ACTIONS) p[action] ||= row[COLUMNS[action]];
    if (!p.scope || SCOPE_RANK[row.scope] > SCOPE_RANK[p.scope]) p.scope = row.scope;
  }
  return perms;
}

export async function loadActor(user: User, ip: string | null = null): Promise<Actor> {
  const employee = user.employeeId ? await employees.findLite(user.employeeId) : null;
  return {
    id: user.id,
    email: user.email,
    employeeId: user.employeeId,
    departmentId: employee?.departmentId ?? null,
    name: employee?.fullName ?? user.email,
    mustChangePassword: user.mustChangePassword,
    language: user.language,
    roles: await accounts.roleCodesOfUser(user.id),
    perms: await loadPermissions(user),
    ip,
  };
}

// Phiên còn hạn thì gia hạn và trả người dùng; quá thời gian không thao tác thì xóa phiên (core.session_idle).
// null: không có phiên hợp lệ. actor null: phiên còn nhưng tài khoản không còn.
export async function resumeSession(hash: string, ip: string | null) {
  const row = await accounts.findSession(hash);
  if (!row) return null;
  if (minutesBetween(row.lastSeenAt, nowStr()) > setting('core.session_idle')) {
    await accounts.deleteSession(hash);
    return null;
  }
  await accounts.touchSession(hash);
  const user = await accounts.findUser(row.userId);
  return { actor: user ? await loadActor(user, ip) : null };
}

export const has = (actor: Actor, fn: string, action: Action = 'view') => Boolean(actor.perms[fn]?.[action]);
export const hasRole = (actor: Actor, code: string | null) => code !== null && actor.roles.includes(code);
// Việc dành cho HR; System Admin toàn quyền nên làm được như HR (chủ dự án chốt 13/12/2026).
export const actsAsHr = (actor: Actor) => hasRole(actor, 'HR') || hasRole(actor, 'ADMIN');
// Ai được đọc đủ dữ liệu nhạy cảm. Ban giám đốc chỉ đọc, nên chỗ có thao tác sửa kiểm tra riêng actsAsHr.
export const seesEverything = (actor: Actor) => actsAsHr(actor) || hasRole(actor, 'BOARD');

export function assertCan(actor: Actor, fn: string, action: Action = 'view') {
  if (!has(actor, fn, action)) forbidden();
}

export function employeeIdOf(actor: Actor): number {
  return actor.employeeId ?? forbidden('Tài khoản này không gắn với nhân viên.');
}

export async function departmentTree(departmentId: number) {
  const ids = [departmentId];
  for (let i = 0; i < ids.length; i += 1) ids.push(...(await org.departmentChildren(ids[i])));
  return ids;
}

export const actorDepartmentIds = async (actor: Actor): Promise<number[]> => (actor.departmentId ? departmentTree(actor.departmentId) : []);

// null nghĩa là toàn hệ thống. Team và Phòng ban luôn kèm chính người dùng.
export async function scopeIds(actor: Actor, fn: string): Promise<number[] | null> {
  const scope = actor.perms[fn]?.scope;
  if (scope === 'ALL') return null;
  if (!actor.employeeId) return [];
  if (scope === 'TEAM') return [actor.employeeId, ...(await employees.teamIds(actor.employeeId))];
  if (scope === 'DEPT') return employees.idsInDepartments(await actorDepartmentIds(actor));
  return [actor.employeeId];
}

export async function scopeWhere(actor: Actor, fn: string, column: AnyPgColumn): Promise<SQL | undefined> {
  const ids = await scopeIds(actor, fn);
  return ids ? inArray(column, ids) : undefined;
}

export async function inScope(actor: Actor, fn: string, employeeId: number) {
  const ids = await scopeIds(actor, fn);
  return ids === null || ids.includes(employeeId);
}

export async function assertInScope(actor: Actor, fn: string, employeeId: number) {
  if (!(await inScope(actor, fn, employeeId))) forbidden();
}

// Người duyệt = Quản lý trực tiếp; không có quản lý thì HR duyệt; không ai tự duyệt của mình.
export async function assertCanApprove(actor: Actor, fn: string, employeeId: number) {
  if (actor.employeeId === employeeId) forbidden('Không ai được tự duyệt yêu cầu của chính mình.');
  const employee = await employees.findLite(employeeId);
  const allowed = employee?.managerId ? employee.managerId === actor.employeeId && has(actor, fn, 'approve') : actsAsHr(actor);
  if (!allowed) forbidden();
}

export async function isApproverOf(actor: Actor, fn: string, employeeId: number) {
  if (actor.employeeId === employeeId) return false;
  const employee = await employees.findLite(employeeId);
  return employee?.managerId ? employee.managerId === actor.employeeId && has(actor, fn, 'approve') : actsAsHr(actor);
}
