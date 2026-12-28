import { t } from '../../../shared/i18n/index.ts';
import { SYSTEM, type Actor } from '../../../shared/actor.ts';
import { audit } from '../../../shared/audit.ts';
import { dmy, today } from '../../../shared/clock.ts';
import { tx } from '../../../shared/db.ts';
import { fail, notFound } from '../../../shared/errors.ts';
import type { EventBus } from '../../../shared/events.ts';
import { saveFile, type UploadedFile } from '../../../shared/files.ts';
import type { Notifier } from '../../../shared/notifier.ts';
import { nextSeq } from '../../../shared/sequence.ts';
import { setting } from '../../../shared/settings.ts';
import { createStateMachine } from '../../../shared/state-machine.ts';
import { assertInScope, has, actsAsHr, inScope, scopeWhere, seesEverything } from './access.ts';
import * as accounts from '../models/account.repo.ts';
import * as contracts from '../models/contract.repo.ts';
import * as repo from '../models/employee.repo.ts';
import * as org from '../models/org.repo.ts';
import * as resignations from '../models/resignation.repo.ts';
import { celebrations, profileGaps, seniority } from '../models/policy.ts';
import type { AttendancePort } from '../ports.ts';
import { employees as employeesTable, type Employee, type EmployeeStatus, type Transfer } from '../models/schema.ts';

const BASIC_FIELDS = ['id', 'code', 'fullName', 'workEmail', 'departmentId', 'departmentName', 'positionId', 'positionName', 'status', 'avatarFileId'] as const;

export const FIELD_LABELS: Partial<Record<keyof repo.ProfileInput, string>> = {
  fullName: 'Họ và tên',
  gender: 'Giới tính',
  birthDate: 'Ngày sinh',
  nationalId: 'Số CCCD',
  phone: 'Số điện thoại',
  workEmail: 'Email công ty',
  personalEmail: 'Email cá nhân',
  address: 'Địa chỉ hiện tại',
  joinDate: 'Ngày vào làm',
  employeeType: 'Loại nhân viên',
  officialDate: 'Ngày chính thức',
  workType: 'Loại hình làm việc',
  workMode: 'Hình thức làm việc',
  birthPlace: 'Nơi sinh',
  hometown: 'Quê quán',
  nationality: 'Quốc tịch',
  ethnicity: 'Dân tộc',
  maritalStatus: 'Tình trạng hôn nhân',
  nationalIdDate: 'Ngày cấp CCCD',
  nationalIdPlace: 'Nơi cấp CCCD',
  permanentAddress: 'Địa chỉ thường trú',
  emergencyName: 'Người liên hệ khẩn cấp',
  emergencyRelation: 'Quan hệ',
  emergencyPhone: 'SĐT liên hệ khẩn cấp',
  educationLevel: 'Trình độ',
  major: 'Chuyên ngành',
  school: 'Trường',
};

const STATUS_LABELS: Record<EmployeeStatus, string> = { ACTIVE: 'Đang làm việc', ON_LEAVE: 'Tạm nghỉ', RESIGNED: 'Đã nghỉ việc' };

export type StatusChange =
  | { action: 'SUSPEND'; from: string; to: string; reason: string }
  | { action: 'RESUME'; reason?: string }
  | { action: 'RESIGN'; date: string; reason: string; headReplacementId: number | null; managerReplacementId: number | null }
  | { action: 'REHIRE'; reason: string };

// CORE mục 6.6.
const statusMachine = createStateMachine<EmployeeStatus, StatusChange['action']>(
  'Nhân viên',
  {
    SUSPEND: { from: ['ACTIVE'], to: 'ON_LEAVE' },
    RESUME: { from: ['ON_LEAVE'], to: 'ACTIVE' },
    RESIGN: { from: ['ACTIVE', 'ON_LEAVE'], to: 'RESIGNED' },
    REHIRE: { from: ['RESIGNED'], to: 'ACTIVE' },
  },
  STATUS_LABELS,
);

interface Deps {
  attendance: AttendancePort;
  events: EventBus;
  notifier: Notifier;
}

export type EmployeeService = ReturnType<typeof createEmployeeService>;

export function createEmployeeService({ attendance, events, notifier }: Deps) {
  function visibleFields(actor: Actor, row: repo.EmployeeView): Partial<repo.EmployeeView> {
    const full = seesEverything(actor) || actor.employeeId === row.id || row.managerId === actor.employeeId;
    return full ? row : Object.fromEntries(BASIC_FIELDS.map((f) => [f, row[f]]));
  }

  async function list(actor: Actor, filter: repo.EmployeeFilter) {
    const { rows, total } = await repo.listEmployees(await scopeWhere(actor, 'core.employee', employeesTable.id), filter);
    return { total, rows: rows.map((r) => visibleFields(actor, r)) };
  }

  // HOME-04 và trợ lý: mọi người xem được sinh nhật (chỉ ngày/tháng), kỷ niệm năm làm việc của cả công ty.
  async function monthCelebrations(month?: string) {
    return celebrations(await repo.celebrationRows(), today(), month);
  }

  // Danh sách rút gọn cho ô chọn nhân viên trong các form.
  async function pick(actor: Actor, q?: string, status: EmployeeStatus = 'ACTIVE') {
    const everyone = seesEverything(actor);
    return repo.pickEmployees(everyone ? undefined : await scopeWhere(actor, 'core.employee', employeesTable.id), q, status);
  }

  async function detail(actor: Actor, id: number) {
    const row = (await repo.findEmployeeView(id)) ?? notFound('Nhân viên');
    await assertInScope(actor, 'core.employee', id);
    const account = await accounts.findUserByEmployee(id);
    const visible = visibleFields(actor, row);
    const full = 'joinDate' in visible;
    return {
      ...visible,
      seniority: full ? seniority(row.joinDate, row.resignDate && row.resignDate < today() ? row.resignDate : today()) : null,
      profileGaps: actsAsHr(actor) ? profileGaps(row) : null,
      account: has(actor, 'core.account') && account ? { id: account.id, status: account.status } : null,
      pendingTransfers: has(actor, 'core.assignment') ? (await repo.listTransfers(id)).filter((item) => item.status === 'PENDING') : [],
    };
  }

  const logHistory = (actor: Actor, employeeId: number, field: string, oldValue?: string | null, newValue?: string | null, effectiveDate?: string | null, note?: string | null) =>
    repo.insertHistory({ employeeId, actorName: actor.name, field, oldValue, newValue, effectiveDate, note });

  async function assertUnique(data: repo.ProfileInput, id?: number) {
    const email = await repo.findByWorkEmail(data.workEmail, id);
    if (email) fail('MSG-CORE-03', t('Email công ty đã được dùng cho nhân viên {code}.', { code: email.code }));
    const nid = data.nationalId ? await repo.findByNationalId(data.nationalId, id) : undefined;
    if (nid) fail('MSG-CORE-03', t('Số CCCD đã được dùng cho nhân viên {code}.', { code: nid.code }));
  }

  function assertDates(data: repo.ProfileInput) {
    const latest = `${Number(data.joinDate.slice(0, 4)) - 15}${data.joinDate.slice(4)}`;
    if (data.birthDate > latest) fail('VALIDATION', 'Nhân viên phải đủ 15 tuổi tính đến ngày vào làm.');
    if (data.officialDate && data.officialDate < data.joinDate) fail('VALIDATION', 'Ngày chính thức phải từ ngày vào làm trở đi.');
  }

  async function assertActiveOrg(departmentId: number | null, positionId: number | null) {
    if (departmentId && (await org.findDepartment(departmentId))?.status !== 'ACTIVE') fail('VALIDATION', 'Phòng ban đã chọn không còn hoạt động.');
    if (positionId && (await org.findPosition(positionId))?.status !== 'ACTIVE') fail('VALIDATION', 'Chức danh đã chọn không còn hoạt động.');
  }

  // BR-CORE-10: quản lý đang làm việc, khác chính nhân viên, không tạo vòng lặp.
  async function assertManager(employeeId: number | null, managerId: number | null) {
    if (!managerId) return;
    const manager = await repo.findLite(managerId);
    if (!manager || manager.status !== 'ACTIVE') fail('VALIDATION', 'Quản lý trực tiếp phải là nhân viên đang làm việc.');
    if (managerId === employeeId) fail('MSG-CORE-04', 'Nhân viên không thể là quản lý của chính mình.');
    if (!employeeId) return;
    for (let current = manager.managerId; current; current = (await repo.findLite(current))?.managerId ?? null) {
      if (current === employeeId) fail('MSG-CORE-04', t('Không thể chọn: {fullName} đang là cấp dưới của nhân viên này.', { fullName: manager.fullName }));
    }
  }

  async function assertEffectiveDate(employee: Employee, date: string) {
    if (date < employee.joinDate) fail('VALIDATION', 'Ngày hiệu lực phải từ ngày vào làm trở đi.');
    if (await attendance.isDateClosed(date)) fail('MSG-CORE-08', t('Kỳ công chứa ngày {date} đã chốt, không thể áp dụng.', { date: dmy(date) }));
  }

  const nextCode = async () => `${setting<string>('core.code_prefix')}${String(await nextSeq('employee')).padStart(setting('core.code_digits'), '0')}`;

  // Kiểm tra trước khi tạo; import Excel gọi riêng ở bước xem trước. Trả về quản lý trực tiếp đã tính mặc định (BR-CORE-10).
  async function validateNew(data: repo.NewEmployeeInput) {
    await assertUnique(data);
    assertDates(data);
    await assertActiveOrg(data.departmentId, data.positionId);
    const managerId = data.managerId ?? (await org.findDepartment(data.departmentId))?.headEmployeeId ?? null;
    await assertManager(null, managerId);
    return managerId;
  }

  async function create(actor: Actor, data: repo.NewEmployeeInput) {
    const managerId = await validateNew(data);
    return tx(async () => {
      const code = await nextCode();
      const id = await repo.insertEmployee(code, { ...data, managerId });
      await logHistory(actor, id, 'Tiếp nhận', null, code, data.joinDate);
      await audit(actor, 'Tạo nhân viên', 'employee', id, null, { ...data, code });
      await events.emit('employee.changed', { employeeId: id });
      return (await repo.findEmployeeView(id))!;
    });
  }

  async function update(actor: Actor, id: number, data: repo.ProfileInput) {
    const before = (await repo.findEmployee(id)) ?? notFound('Nhân viên');
    if (before.status === 'RESIGNED') fail('VALIDATION', 'Không sửa được hồ sơ nhân viên đã nghỉ việc.');
    await assertUnique(data, id);
    assertDates(data);
    if (data.joinDate !== before.joinDate && (await attendance.hasAttendanceData(id))) {
      fail('VALIDATION', 'Ngày vào làm chỉ sửa được khi nhân viên chưa có dữ liệu chấm công.');
    }
    return tx(async () => {
      await repo.updateEmployee(id, { ...data, workEmail: data.workEmail.toLowerCase() });
      for (const [field, label] of Object.entries(FIELD_LABELS) as [keyof repo.ProfileInput, string][]) {
        if ((before[field] ?? null) !== (data[field] ?? null)) await logHistory(actor, id, label, before[field], data[field]);
      }
      // BR-CORE-15: tên đăng nhập đi theo email công ty.
      if (before.workEmail !== data.workEmail) await accounts.setUserEmail(id, data.workEmail);
      await audit(actor, 'Sửa nhân viên', 'employee', id, before, data);
      if (data.joinDate !== before.joinDate) await events.emit('employee.changed', { employeeId: id });
      return repo.findEmployeeView(id);
    });
  }

  // CORE-05: kiểm tra phần nhân viên tự đề nghị sửa như khi HR sửa hồ sơ (BR-CORE-08, đủ 15 tuổi).
  async function assertPersonalChanges(employee: Employee, values: Partial<repo.ProfileInput>) {
    if (employee.status === 'RESIGNED') fail('VALIDATION', 'Không sửa được hồ sơ nhân viên đã nghỉ việc.');
    const nid = values.nationalId ? await repo.findByNationalId(values.nationalId, employee.id) : undefined;
    if (nid) fail('MSG-CORE-03', t('Số CCCD đã được dùng cho nhân viên {code}.', { code: nid.code }));
    assertDates({ ...employee, ...values });
  }

  // Ghi đề nghị đã duyệt vào hồ sơ; trường HR đã tự sửa đúng giá trị mới thì bỏ qua.
  async function applyPersonalChanges(actor: Actor, employeeId: number, values: Partial<repo.ProfileInput>, note: string) {
    const before = (await repo.findEmployee(employeeId)) ?? notFound('Nhân viên');
    await assertPersonalChanges(before, values);
    const fields = (Object.keys(values) as (keyof repo.ProfileInput)[]).filter((field) => (before[field] ?? null) !== (values[field] ?? null));
    await repo.updateEmployee(employeeId, Object.fromEntries(fields.map((field) => [field, values[field]])));
    for (const field of fields) await logHistory(actor, employeeId, FIELD_LABELS[field] ?? field, before[field], values[field], null, note);
    await audit(actor, 'Sửa nhân viên', 'employee', employeeId, before, values);
  }

  async function updateAvatar(actor: Actor, id: number, file: UploadedFile) {
    if (!(await repo.findLite(id))) notFound('Nhân viên');
    await repo.updateEmployee(id, { avatarFileId: await saveFile(actor, file, 'avatar', id) });
    return repo.findEmployeeView(id);
  }

  // Nhân viên tự đổi ảnh đại diện của mình, lưu ngay, không qua duyệt (chủ dự án chốt 13/12/2026).
  async function updateMyAvatar(actor: Actor, file: UploadedFile) {
    if (!actor.employeeId) fail('VALIDATION', 'Tài khoản chưa gắn hồ sơ nhân viên nên không có ảnh đại diện.');
    return updateAvatar(actor, actor.employeeId, file);
  }

  async function history(actor: Actor, id: number) {
    await assertInScope(actor, 'core.history', id);
    return repo.listHistory(id);
  }

  // Mỗi trường điều chuyển: có áp dụng không, cột nào và tên hiển thị trong lịch sử.
  const TRANSFER_FIELDS = [
    {
      label: 'Phòng ban',
      column: 'departmentId',
      applies: (item: Transfer) => Boolean(item.departmentId),
      name: async (id: number) => (await org.findDepartment(id))?.name,
    },
    {
      label: 'Chức danh',
      column: 'positionId',
      applies: (item: Transfer) => Boolean(item.positionId),
      name: async (id: number) => (await org.findPosition(id))?.name,
    },
    {
      label: 'Quản lý trực tiếp',
      column: 'managerId',
      applies: (item: Transfer) => item.changeManager,
      name: async (id: number) => (await repo.findLite(id))?.fullName,
    },
  ] as const;

  async function applyTransfer(actor: Actor, item: Transfer) {
    const employee = (await repo.findEmployee(item.employeeId))!;
    for (const field of TRANSFER_FIELDS) {
      const value = item[field.column];
      const previous = employee[field.column];
      if (!field.applies(item) || previous === value) continue;
      await repo.updateEmployee(item.employeeId, { [field.column]: value });
      const oldName = previous ? await field.name(previous) : null;
      const newName = value ? await field.name(value) : null;
      await logHistory(actor, item.employeeId, field.label, oldName, newName, item.effectiveDate, item.reason);
    }
    await repo.setTransferStatus(item.id, 'APPLIED');
    await notifier.toEmployees([item.employeeId, employee.managerId, item.managerId], () => ({
      code: 'NTF-CORE-02',
      title: t('Điều chuyển có hiệu lực'),
      body: t('{fullName} được điều chuyển từ {effectiveDate}.', { fullName: employee.fullName, effectiveDate: dmy(item.effectiveDate) }),
    }));
  }

  async function createTransfer(actor: Actor, employeeId: number, data: repo.TransferInput) {
    const employee = (await repo.findEmployee(employeeId)) ?? notFound('Nhân viên');
    if (employee.status === 'RESIGNED') fail('VALIDATION', 'Không thể điều chuyển nhân viên đã nghỉ việc.');
    await assertActiveOrg(data.departmentId, data.positionId);
    if (data.changeManager) await assertManager(employeeId, data.managerId);
    await assertEffectiveDate(employee, data.effectiveDate);
    return tx(async () => {
      const id = await repo.insertTransfer(employeeId, data, actor.name);
      await audit(actor, 'Điều chuyển nhân viên', 'employee', employeeId, null, data);
      if (data.effectiveDate <= today()) await applyTransfer(actor, (await repo.findTransfer(id))!);
      return repo.findTransfer(id);
    });
  }

  async function cancelTransfer(actor: Actor, id: number) {
    const transfer = (await repo.findTransfer(id)) ?? notFound('Điều chuyển');
    if (transfer.status !== 'PENDING' || transfer.effectiveDate <= today()) fail('VALIDATION', 'Chỉ hủy được điều chuyển chưa đến ngày hiệu lực.');
    await repo.setTransferStatus(id, 'CANCELLED');
    await audit(actor, 'Hủy điều chuyển', 'employee', transfer.employeeId, null, { transferId: id });
  }

  function bulkAssignManager(actor: Actor, input: { employeeIds: number[]; managerId: number; effectiveDate: string; reason: string }) {
    return tx(async () => {
      for (const employeeId of input.employeeIds) {
        await createTransfer(actor, employeeId, {
          departmentId: null,
          positionId: null,
          managerId: input.managerId,
          changeManager: true,
          effectiveDate: input.effectiveDate,
          reason: input.reason,
        });
      }
      return { count: input.employeeIds.length };
    });
  }

  async function finishResignation(actor: Actor, employee: Employee, date: string, reason: string | null) {
    await repo.updateEmployee(employee.id, { status: 'RESIGNED' });
    await logHistory(actor, employee.id, 'Trạng thái', STATUS_LABELS[employee.status], STATUS_LABELS.RESIGNED, date, reason);
    const user = await accounts.findUserByEmployee(employee.id);
    if (user) {
      await accounts.setUserStatus(user.id, 'LOCKED');
      await accounts.deleteUserSessions(user.id);
    }
    await endContracts(actor, employee.id, date);
    await events.emit('employee.resigned', { employeeId: employee.id, date });
  }

  // Hợp đồng đang hiệu lực kết thúc đúng ngày nghỉ việc; hợp đồng tự hết hạn đúng ngày đó thì không cần.
  async function endContracts(actor: Actor, employeeId: number, date: string) {
    for (const c of await contracts.contractsOf(employeeId)) {
      if (c.terminatedDate || c.startDate > date || (c.endDate && c.endDate <= date)) continue;
      const reason = 'Nhân viên nghỉ việc';
      await contracts.updateContract(c.id, { terminatedDate: date, terminationReason: reason });
      await audit(actor, 'Chấm dứt hợp đồng', 'core.contract', c.id, null, { date, reason });
    }
  }

  // BR-CORE-12: phải chỉ định người thay thế trước khi cho nghỉ việc.
  async function handOver(actor: Actor, employee: Employee, headReplacementId: number | null, managerReplacementId: number | null) {
    const headOf = await org.departmentsHeadedBy(employee.id);
    const reports = await repo.directReports(employee.id);
    if ((headOf.length && !headReplacementId) || (reports.length && !managerReplacementId)) {
      fail('MSG-CORE-05', t('Nhân viên đang quản lý {n} người. Hãy chọn người thay thế trước.', { n: reports.length }));
    }
    if (headReplacementId && headOf.length) await org.replaceHead(employee.id, headReplacementId);
    for (const report of reports) {
      await assertManager(report.id, managerReplacementId);
      await repo.updateEmployee(report.id, { managerId: managerReplacementId });
      await logHistory(actor, report.id, 'Quản lý trực tiếp', employee.fullName, (await repo.findLite(managerReplacementId!))?.fullName, today(), 'Thay người quản lý nghỉ việc');
    }
  }

  // Mỗi hành động một xử lý; thêm hành động mới là thêm một mục.
  const STATUS_ACTIONS: { [A in StatusChange['action']]: (actor: Actor, employee: Employee, data: Extract<StatusChange, { action: A }>) => Promise<void> } = {
    async SUSPEND(actor, employee, data) {
      await repo.updateEmployee(employee.id, { status: 'ON_LEAVE', leaveFrom: data.from, leaveTo: data.to });
      await logHistory(actor, employee.id, 'Trạng thái', STATUS_LABELS.ACTIVE, STATUS_LABELS.ON_LEAVE, data.from, data.reason);
    },
    async RESUME(actor, employee, data) {
      await repo.updateEmployee(employee.id, { status: 'ACTIVE', leaveFrom: null, leaveTo: null });
      await logHistory(actor, employee.id, 'Trạng thái', STATUS_LABELS.ON_LEAVE, STATUS_LABELS.ACTIVE, today(), data.reason);
    },
    async RESIGN(actor, employee, data) {
      if (data.date < employee.joinDate) fail('VALIDATION', 'Ngày nghỉ việc phải từ ngày vào làm trở đi.');
      await handOver(actor, employee, data.headReplacementId, data.managerReplacementId);
      await repo.updateEmployee(employee.id, { resignDate: data.date, resignReason: data.reason });
      await resignations.settleOnResign(employee.id);
      // Ngày nghỉ từ hôm nay trở đi: vẫn làm việc đến hết ngày đó (CORE mục 6.3).
      if (data.date < today()) await finishResignation(actor, employee, data.date, data.reason);
    },
    async REHIRE(actor, employee, data) {
      await repo.updateEmployee(employee.id, { status: 'ACTIVE', resignDate: null, resignReason: null });
      await logHistory(actor, employee.id, 'Trạng thái', STATUS_LABELS.RESIGNED, STATUS_LABELS.ACTIVE, today(), data.reason);
    },
  };

  async function changeStatus(actor: Actor, id: number, data: StatusChange) {
    const employee = (await repo.findEmployee(id)) ?? notFound('Nhân viên');
    statusMachine.next(employee.status, data.action);
    return tx(async () => {
      await (STATUS_ACTIONS[data.action] as (a: Actor, e: Employee, d: StatusChange) => Promise<void>)(actor, employee, data);
      await audit(actor, 'Đổi trạng thái nhân viên', 'employee', id, employee.status, data);
      await events.emit('employee.changed', { employeeId: id });
      return repo.findEmployeeView(id);
    });
  }

  // Hồ sơ chưa đủ để vận hành (chủ dự án chốt 19/11/2026): chưa có tài khoản, hợp đồng đang hiệu lực, quản lý trực tiếp.
  // Người thuộc Ban giám đốc không có cấp trên nên không bị tính thiếu quản lý. Lịch làm việc thuộc ATT, do home ghép thêm.
  async function setupGaps() {
    const [people, withContract, board] = await Promise.all([repo.listForSetup(), contracts.employeeIdsWithLiveContract(today()), repo.employeeIdsWithRole('BOARD')]);
    const hasContract = new Set(withContract);
    const isBoard = new Set(board);
    return people.map(({ hasAccount, managerId, ...p }) => ({ ...p, noAccount: !hasAccount, noContract: !hasContract.has(p.id), noManager: !managerId && !isBoard.has(p.id) }));
  }

  // Việc 00:00 của System.
  async function runDailyJobs() {
    for (const transfer of await repo.dueTransfers(today())) {
      try {
        await tx(async () => {
          await assertActiveOrg(transfer.departmentId, transfer.positionId);
          if (transfer.changeManager) await assertManager(transfer.employeeId, transfer.managerId);
          await applyTransfer(SYSTEM, transfer);
        });
      } catch (error) {
        const message = (error as Error).message;
        await repo.setTransferStatus(transfer.id, 'FAILED', message);
        await notifier.toRole('HR', () => ({ code: 'NTF-CORE-03', title: t('Điều chuyển không áp dụng được'), body: message, email: true }));
      }
    }
    for (const employee of await repo.dueResignations(today())) {
      await tx(async () => {
        await finishResignation(SYSTEM, employee, employee.resignDate!, employee.resignReason);
        await events.emit('employee.changed', { employeeId: employee.id });
      });
    }
    for (const employee of await repo.endedSuspensions(today())) {
      await repo.updateEmployee(employee.id, { status: 'ACTIVE', leaveFrom: null, leaveTo: null });
      await logHistory(SYSTEM, employee.id, 'Trạng thái', STATUS_LABELS.ON_LEAVE, STATUS_LABELS.ACTIVE, today(), 'Hết thời gian tạm nghỉ');
    }
  }

  return {
    list,
    monthCelebrations,
    pick,
    detail,
    validateNew,
    create,
    update,
    assertPersonalChanges,
    applyPersonalChanges,
    updateAvatar,
    updateMyAvatar,
    history,
    changeStatus,
    setupGaps,
    createTransfer,
    cancelTransfer,
    bulkAssignManager,
    listTransfers: repo.listTransfers,
    headcount: async (actor: Actor) => repo.headcount(await scopeWhere(actor, 'core.employee', employeesTable.id)),
    reportingLines: async (actor: Actor) => repo.reportingLines(await scopeWhere(actor, 'core.employee', employeesTable.id)),
    canReadFile: (actor: Actor, id: number) => inScope(actor, 'core.employee', id),
    runDailyJobs,
  };
}
