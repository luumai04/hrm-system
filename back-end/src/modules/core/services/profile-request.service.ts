import type { Actor } from '../../../shared/actor.ts';
import { audit } from '../../../shared/audit.ts';
import { tx } from '../../../shared/db.ts';
import { fail, forbidden, notFound } from '../../../shared/errors.ts';
import { ATTACHMENT, checkFiles, filesOf, saveFile, type UploadedFile } from '../../../shared/files.ts';
import type { Notifier } from '../../../shared/notifier.ts';
import { createStateMachine } from '../../../shared/state-machine.ts';
import { assertInScope, employeeIdOf, has, scopeWhere } from './access.ts';
import * as employees from '../models/employee.repo.ts';
import { FIELD_LABELS, type EmployeeService } from './employee.service.ts';
import { profileChanges, type PersonalField } from '../models/policy.ts';
import * as repo from '../models/profile-request.repo.ts';
import { employees as employeesTable, type ProfileChange, type ProfileRequestStatus } from '../models/schema.ts';

const FN = 'core.profile_request';
const FILE_OWNER = 'profile-request';

const machine = createStateMachine<ProfileRequestStatus, 'APPROVE' | 'REJECT' | 'CANCEL'>(
  'Đề nghị cập nhật hồ sơ',
  {
    APPROVE: { from: ['PENDING'], to: 'APPROVED' },
    REJECT: { from: ['PENDING'], to: 'REJECTED' },
    CANCEL: { from: ['PENDING'], to: 'CANCELLED' },
  },
  { PENDING: 'Chờ duyệt', APPROVED: 'Đã duyệt', REJECTED: 'Từ chối', CANCELLED: 'Đã hủy' },
);

type PersonalValues = Partial<Record<PersonalField, string | null>>;
type Row = Awaited<ReturnType<typeof repo.listRequests>>[number];

const labelOf = (field: string) => FIELD_LABELS[field as keyof typeof FIELD_LABELS] ?? field;
const fieldList = (changes: ProfileChange[]) => changes.map((c) => labelOf(c.field)).join(', ');
const valuesOf = (changes: ProfileChange[]) => Object.fromEntries(changes.map((c) => [c.field, c.newValue]));

export type ProfileRequestService = ReturnType<typeof createProfileRequestService>;

// CORE-05 (chủ dự án chốt, khác CORE mục 10 câu 1): nhân viên đề nghị, HR duyệt 1 cấp, không qua chuỗi duyệt Đơn từ.
export function createProfileRequestService({ employeeService, notifier }: { employeeService: EmployeeService; notifier: Notifier }) {
  const shape = async ({ request, ...rest }: Row) => ({
    ...request,
    ...rest,
    changes: request.changes.map((c) => ({ ...c, label: labelOf(c.field) })),
    files: await filesOf(FILE_OWNER, request.id),
  });

  async function list(actor: Actor, filter: { employeeId?: number; status?: ProfileRequestStatus }) {
    if (filter.employeeId) await assertInScope(actor, FN, filter.employeeId);
    const rows = await repo.listRequests(await scopeWhere(actor, FN, employeesTable.id), filter);
    return Promise.all(rows.map(shape));
  }

  const one = async (id: number) => shape((await repo.findRequestView(id))!);
  const load = async (id: number) => (await repo.findRequest(id)) ?? notFound('Đề nghị cập nhật hồ sơ');

  async function create(actor: Actor, values: PersonalValues, note: string | null, files: UploadedFile[]) {
    const employeeId = employeeIdOf(actor);
    checkFiles(files, ATTACHMENT, 'File minh chứng là JPG, PNG hoặc PDF, tối đa 3 file, mỗi file 5 MB.');
    const employee = (await employees.findEmployee(employeeId)) ?? notFound('Nhân viên');
    if (await repo.pendingOf(employeeId)) fail('VALIDATION', 'Bạn đang có một đề nghị chờ HR duyệt. Hãy chờ kết quả hoặc hủy đề nghị đó trước.');
    const changes = profileChanges(employee, values);
    if (!changes.length) fail('VALIDATION', 'Bạn chưa thay đổi thông tin nào.');
    await employeeService.assertPersonalChanges(employee, valuesOf(changes));
    return tx(async () => {
      const id = await repo.insertRequest(employeeId, changes, note);
      for (const file of files) await saveFile(actor, file, FILE_OWNER, id);
      await audit(actor, 'Đề nghị cập nhật hồ sơ', FN, id, null, { changes, note });
      await notifier.toRole('HR', { code: 'NTF-CORE-06', title: `${employee.fullName} đề nghị cập nhật hồ sơ`, body: `Thay đổi: ${fieldList(changes)}.`, link: `/nhan-vien/${employeeId}` });
      return one(id);
    });
  }

  function assertDecider(actor: Actor, employeeId: number) {
    if (actor.employeeId === employeeId) forbidden('Không ai được tự duyệt đề nghị của chính mình.');
  }

  const approve = (actor: Actor, id: number) =>
    tx(async () => {
      const request = await load(id);
      const status = machine.next(request.status, 'APPROVE');
      assertDecider(actor, request.employeeId);
      await employeeService.applyPersonalChanges(actor, request.employeeId, valuesOf(request.changes), 'Theo đề nghị của nhân viên');
      await repo.decide(id, status, actor.name);
      await audit(actor, 'Duyệt đề nghị cập nhật hồ sơ', FN, id, request.status, { status });
      await notifier.toEmployees([request.employeeId], { code: 'NTF-CORE-07', title: 'Đề nghị cập nhật hồ sơ đã được duyệt', body: `Đã cập nhật: ${fieldList(request.changes)}.`, link: '/ho-so' });
      return one(id);
    });

  function reject(actor: Actor, id: number, reason: string) {
    if (!reason.trim()) fail('VALIDATION', 'Từ chối bắt buộc nhập lý do.');
    return tx(async () => {
      const request = await load(id);
      const status = machine.next(request.status, 'REJECT');
      assertDecider(actor, request.employeeId);
      await repo.decide(id, status, actor.name, reason);
      await audit(actor, 'Từ chối đề nghị cập nhật hồ sơ', FN, id, request.status, { status, reason });
      await notifier.toEmployees([request.employeeId], { code: 'NTF-CORE-07', title: 'Đề nghị cập nhật hồ sơ bị từ chối', body: reason, link: '/ho-so' });
      return one(id);
    });
  }

  async function cancel(actor: Actor, id: number) {
    const request = await load(id);
    if (request.employeeId !== actor.employeeId) forbidden('Chỉ người gửi được hủy đề nghị.');
    const status = machine.next(request.status, 'CANCEL');
    await repo.decide(id, status, actor.name);
    await audit(actor, 'Hủy đề nghị cập nhật hồ sơ', FN, id, request.status, { status });
    return one(id);
  }

  // Hộp việc cần duyệt của HR (home). Đề nghị của chính người xem lọc ở home.
  const pending = async () =>
    (await repo.listPending()).map(({ request, employeeName, employeeCode }) => ({ ...request, employeeName, employeeCode, fields: fieldList(request.changes) }));

  // File minh chứng: người gửi và người duyệt mới mở được (thường là ảnh CCCD).
  const canReadFile = async (actor: Actor, requestId: number) => {
    const request = await repo.findRequest(requestId);
    return Boolean(request) && (request!.employeeId === actor.employeeId || has(actor, FN, 'approve'));
  };

  return { list, create, approve, reject, cancel, pending, canReadFile };
}
