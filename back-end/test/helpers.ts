import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { closeDb, openDb } from '../src/shared/db.ts';
import { AppError } from '../src/shared/errors.ts';
import { loadSettings } from '../src/shared/settings.ts';
import { createContainer, type Container } from '../src/container.ts';
import { findUserByEmail, loadActor } from '../src/modules/core/index.ts';
import type { Actor } from '../src/shared/actor.ts';
import * as approvalRepo from '../src/modules/core/models/approval.repo.ts';
import type { ApprovalType, ApproverRef, LevelMode, WorkflowLevel } from '../src/modules/core/models/schema.ts';
import { defaultWorkflowId } from '../src/modules/core/services/approval.ts';
import * as leaveRepo from '../src/modules/lvo/models/leave.repo.ts';

process.env.BCRYPT_COST = '4';
process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'hrm-test-'));

// Mặc định chạy PGlite trong bộ nhớ. TEST_DATABASE_URL trỏ tới server thật thì xóa sạch schema trước mỗi file test,
// nên chỉ cho phép với database có đuôi _test để không bao giờ đụng dữ liệu thật.
async function testDatabaseUrl() {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) return 'pglite://';
  assert.match(new URL(url).pathname, /_test$/, 'TEST_DATABASE_URL phải trỏ tới database có đuôi _test');
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  await client.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public; DROP SCHEMA IF EXISTS drizzle CASCADE;');
  await client.end();
  return url;
}

export async function boot() {
  await openDb(await testDatabaseUrl());
  await loadSettings();
  const container = createContainer();
  await container.seed();
  return container;
}

export { closeDb };

export const expectCode = (code: string, fn: () => Promise<unknown>) =>
  assert.rejects(fn, (error: AppError) => {
    assert.equal(error.code, code, `Mong đợi ${code}, nhận ${error.code}: ${error.message}`);
    return true;
  });

export async function actorOf(email: string): Promise<Actor> {
  return loadActor((await findUserByEmail(email))!);
}

export const SYSTEM_HR: Actor = {
  id: null,
  name: 'HR kiểm thử',
  ip: null,
  email: 'hr@test.vn',
  employeeId: null,
  departmentId: null,
  mustChangePassword: false,
  language: 'vi',
  roles: ['HR'],
  perms: {},
};

let counter = 0;

export const employeeInput = (departmentId: number, positionId: number, overrides: Record<string, unknown> = {}) => {
  counter += 1;
  return {
    fullName: `Nhân viên ${counter}`,
    gender: 'Nam',
    birthDate: '1995-05-20',
    nationalId: null,
    phone: '0901234567',
    workEmail: `nv${counter}@test.vn`,
    personalEmail: null,
    address: null,
    joinDate: '2024-01-02',
    employeeType: 'OFFICIAL' as const,
    departmentId,
    positionId,
    managerId: null,
    ...overrides,
  };
};

// Tạo sẵn phòng ban, chức danh và 3 tài khoản HR / Manager / Employee.
export async function orgFixture(container: Container) {
  const { org, employees, accounts } = container.modules.core.services;
  const roles = await accounts.listRoles();
  const roleId = (code: string) => roles.find((r) => r.code === code)!.id;
  const department = (await org.createDepartment(SYSTEM_HR, { code: 'KT', name: 'Kỹ thuật', parentId: null, headEmployeeId: null, description: null }))!;
  const position = (await org.createPosition(SYSTEM_HR, { name: 'Lập trình viên', description: null }))!;

  async function person(email: string, role: string, overrides: Record<string, unknown> = {}) {
    const employee = await employees.create(SYSTEM_HR, employeeInput(department.id, position.id, { workEmail: email, ...overrides }));
    const { id } = await accounts.create({ ...SYSTEM_HR, roles: ['ADMIN'] }, { employeeId: employee.id, roleIds: [roleId(role), roleId('EMPLOYEE')] });
    await accounts.resetPassword({ ...SYSTEM_HR, roles: ['ADMIN'] }, id);
    return employee;
  }

  const hr = await person('hr@test.vn', 'HR');
  const manager = await person('manager@test.vn', 'MANAGER');
  const staff = await person('staff@test.vn', 'EMPLOYEE', { managerId: manager.id });
  return { department, position, hr, manager, staff, person, roleId };
}

// Quy trình duyệt: đặt các cấp của quy trình mặc định cho một loại gốc.
export const roleIdOf = async (code: string) => (await approvalRepo.roleList()).find((r) => r.code === code)!.id;
export const level = (mode: LevelMode, ...approvers: ApproverRef[]): WorkflowLevel => ({ mode, approvers });
// Đặt cùng một quy trình cho mọi loại của đơn gốc (mỗi loại có quy trình riêng từ 24/12/2026), kể cả quy trình mặc định.
export async function setDefaultLevels(type: ApprovalType, levels: WorkflowLevel[]) {
  const owned = type === 'leave' ? (await leaveRepo.listTypes()).map((t) => t.workflowId) : (await approvalRepo.listRequestTypes()).filter((t) => t.base === type).map((t) => t.workflowId);
  for (const id of new Set([await defaultWorkflowId(type), ...owned.filter((w): w is number => w !== null)])) {
    const row = (await approvalRepo.findWorkflow(id))!;
    await approvalRepo.updateWorkflow(id, { name: row.name, description: row.description, levels });
  }
}

// Gửi đơn xin nghỉ việc bằng loại hệ thống: ngày nghỉ việc, lý do và các trường thêm là câu trả lời theo form.
export async function sendResignation(core: Awaited<ReturnType<typeof boot>>['modules']['core']['services'], actor: Actor, lastDate: string, reason: string, extra: Record<string, unknown> = {}) {
  const type = (await core.workflows.listTypes()).find((t) => t.base === 'resignation' && t.isSystem)!;
  return core.resignations.create(actor, { requestTypeId: type.id, answers: { lastDate, reason, ...extra } });
}

// Gửi đơn đi muộn, về sớm bằng loại hệ thống (hoặc loại chỉ định): các trường là câu trả lời theo form mặc định.
export async function sendLateEarly(
  c: Awaited<ReturnType<typeof boot>>,
  actor: Actor,
  input: { date: string; shiftId: number; kind: 'LATE' | 'EARLY'; minutes: number; reason: string },
  requestTypeId?: number,
) {
  const id = requestTypeId ?? (await c.modules.core.services.workflows.listTypes()).find((t) => t.base === 'late-early' && t.isSystem)!.id;
  return c.modules.att.services.lateEarly.create(actor, { requestTypeId: id, answers: input });
}

// Gửi đơn điều chỉnh chấm công bằng loại hệ thống (hoặc loại chỉ định): các trường là câu trả lời theo form mặc định.
export async function sendAdjustment(
  c: Awaited<ReturnType<typeof boot>>,
  actor: Actor,
  input: { date: string; shiftId: number; kind: 'IN' | 'OUT' | 'BOTH'; checkIn?: string | null; checkOut?: string | null; reason: string },
  requestTypeId?: number,
) {
  const id = requestTypeId ?? (await c.modules.core.services.workflows.listTypes()).find((t) => t.base === 'adjustment' && t.isSystem)!.id;
  const answers = Object.fromEntries(Object.entries(input).filter(([, v]) => v !== null && v !== undefined));
  return c.modules.att.services.adjustments.create(actor, { requestTypeId: id, answers });
}

// Gửi đơn đổi ca bằng loại hệ thống (hoặc loại chỉ định): các ngày đổi và mẫu khung giờ mới là câu trả lời theo form mặc định.
export async function sendShiftChange(
  c: Awaited<ReturnType<typeof boot>>,
  actor: Actor,
  input: { dates: string[]; dayTemplateId: number; reason: string },
  requestTypeId?: number,
) {
  const id = requestTypeId ?? (await c.modules.core.services.workflows.listTypes()).find((t) => t.base === 'shift-change' && t.isSystem)!.id;
  return c.modules.att.services.shiftChanges.create(actor, { requestTypeId: id, answers: input });
}

// Gửi đơn OT bằng loại hệ thống (hoặc loại chỉ định): các trường là câu trả lời theo form mặc định; employeeIds là tạo cho nhân viên.
export async function sendOt(
  c: Awaited<ReturnType<typeof boot>>,
  actor: Actor,
  input: { date: string; startTime: string; endTime: string; reason: string; employeeIds?: number[]; makeupDate?: string },
  requestTypeId?: number,
) {
  const id = requestTypeId ?? (await c.modules.core.services.workflows.listTypes()).find((t) => t.base === 'ot' && t.isSystem)!.id;
  return c.modules.att.services.ot.create(actor, { requestTypeId: id, answers: input });
}

// Gửi yêu cầu Onsite bằng loại hệ thống (hoặc loại chỉ định): từ ngày, đến ngày gộp thành trường khoảng ngày; extra là các trường HR thêm.
export async function sendOnsite(
  c: Awaited<ReturnType<typeof boot>>,
  actor: Actor,
  input: { kind: 'CUSTOMER' | 'CONFERENCE' | 'TRAINING'; title: string; locationId: number; fromDate: string; toDate: string; purpose: string; memberIds?: number[] },
  requestTypeId?: number,
  extra: Record<string, unknown> = {},
) {
  const id = requestTypeId ?? (await c.modules.core.services.workflows.listTypes()).find((t) => t.base === 'onsite' && t.isSystem)!.id;
  const { fromDate, toDate, ...rest } = input;
  return (await c.modules.lvo.services.onsite.create(actor, { requestTypeId: id, answers: { ...rest, period: { from: fromDate, to: toDate }, ...extra } })).created;
}
