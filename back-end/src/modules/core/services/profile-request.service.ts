import { t } from '../../../shared/i18n/index.ts';
import type { Actor } from '../../../shared/actor.ts';
import { audit } from '../../../shared/audit.ts';
import { tx } from '../../../shared/db.ts';
import { fail, forbidden, notFound } from '../../../shared/errors.ts';
import { ATTACHMENT, checkFiles, filesOf, saveFile, type UploadedFile } from '../../../shared/files.ts';
import type { Notifier } from '../../../shared/notifier.ts';
import { requestCode } from '../../../shared/sequence.ts';
import { employeeIdOf, inScope, scopeWhere } from './access.ts';
import { createApprovalFlow, requestTypeFor } from './approval.ts';
import * as employees from '../models/employee.repo.ts';
import { FIELD_LABELS, type EmployeeService } from './employee.service.ts';
import { profileChanges, type PersonalField } from '../models/policy.ts';
import * as repo from '../models/profile-request.repo.ts';
import { employees as employeesTable, type ProfileChange, type ProfileRequest, type ProfileRequestStatus } from '../models/schema.ts';

const FN = 'core.profile_request';
const FILE_OWNER = 'profile-request';

type PersonalValues = Partial<Record<PersonalField, string | null>>;
type Row = Awaited<ReturnType<typeof repo.listRequests>>[number];

const labelOf = (field: string) => FIELD_LABELS[field as keyof typeof FIELD_LABELS] ?? field;
const fieldList = (changes: ProfileChange[]) => changes.map((c) => t(labelOf(c.field))).join(', ');
const valuesOf = (changes: ProfileChange[]) => Object.fromEntries(changes.map((c) => [c.field, c.newValue]));

export type ProfileRequestService = ReturnType<typeof createProfileRequestService>;

// CORE-05: nhân viên đề nghị sửa thông tin cá nhân. Từ 13/12/2026 là một loại đơn của nhóm Đơn nhân sự, đi qua quy trình duyệt
// như các đơn khác; quy trình mặc định chỉ có cấp HR (chủ dự án chốt).
export function createProfileRequestService({ employeeService, notifier }: { employeeService: EmployeeService; notifier: Notifier }) {
  const result = (r: ProfileRequest, title: string, body: () => string) => notifier.toEmployees([r.employeeId], () => ({ code: 'NTF-CORE-07', title, body: body(), link: '/ho-so' }));

  const flow = createApprovalFlow<ProfileRequest>(
    {
      type: 'profile',
      fn: FN,
      title: 'Đề nghị cập nhật hồ sơ',
      find: repo.findRequest,
      setStatus: async (id, status, d) =>
        repo.setStatus(id, status as ProfileRequestStatus, { ...d, deciderName: d.deciderId ? ((await employees.findLite(d.deciderId))?.fullName ?? null) : null }),
      assertOpen: async () => {},
      canCancel: (actor, r) => actor.employeeId === r.employeeId && r.status === 'PENDING',
      pending: async (ids) =>
        (await repo.pendingFor(ids)).map(({ request, employeeName, employeeCode }) => ({
          id: request.id,
          employeeId: request.employeeId,
          code: request.code ?? employeeCode,
          employeeName,
          title: t('Cập nhật hồ sơ'),
          detail: t('Thay đổi: {changes}', { changes: fieldList(request.changes) }),
          reason: request.note,
          createdAt: request.createdAt,
          link: `/nhan-vien/${request.employeeId}`,
        })),
      async afterApprove(r, actor) {
        await employeeService.applyPersonalChanges(actor, r.employeeId, valuesOf(r.changes), 'Theo đề nghị của nhân viên');
        await result(r, 'Đề nghị cập nhật hồ sơ đã được duyệt', () => t('Đã cập nhật: {changes}.', { changes: fieldList(r.changes) }));
      },
      async afterReject(r, _actor, reason) {
        await result(r, 'Đề nghị cập nhật hồ sơ bị từ chối', () => reason);
      },
    },
    notifier,
  );

  const shape = (actor: Actor) => async ({ request, ...rest }: Row) => ({
    ...request,
    ...rest,
    changes: request.changes.map((c) => ({ ...c, label: labelOf(c.field) })),
    files: await filesOf(FILE_OWNER, request.id),
    canDecide: request.status === 'PENDING' && (await flow.isCurrentApprover(actor, request)),
  });

  async function list(actor: Actor, filter: { employeeId?: number; status?: ProfileRequestStatus }) {
    // Ngoài phạm vi dữ liệu thì chỉ thấy đề nghị đang đến lượt mình duyệt, vd. Ban giám đốc duyệt khi không còn HR nào duyệt được.
    if (filter.employeeId && !(await inScope(actor, FN, filter.employeeId))) {
      return (await Promise.all((await repo.listRequests(undefined, filter)).map(shape(actor)))).filter((r) => r.canDecide);
    }
    const rows = await repo.listRequests(await scopeWhere(actor, FN, employeesTable.id), filter);
    return Promise.all(rows.map(shape(actor)));
  }

  const one = async (actor: Actor, id: number) => shape(actor)((await repo.findRequestView(id))!);

  async function create(actor: Actor, values: PersonalValues, note: string | null, files: UploadedFile[]) {
    const employeeId = employeeIdOf(actor);
    checkFiles(files, ATTACHMENT, 'Tệp minh chứng là JPG, PNG hoặc PDF, tối đa 3 tệp, mỗi tệp 5 MB.');
    const employee = (await employees.findEmployee(employeeId)) ?? notFound('Nhân viên');
    if (await repo.pendingOf(employeeId)) fail('VALIDATION', 'Bạn đang có một đề nghị chờ duyệt. Hãy chờ kết quả hoặc hủy đề nghị đó trước.');
    const changes = profileChanges(employee, values);
    if (!changes.length) fail('VALIDATION', 'Bạn chưa thay đổi thông tin nào.');
    await employeeService.assertPersonalChanges(employee, valuesOf(changes));
    return tx(async () => {
      const row = await repo.insertRequest({ code: await requestCode('HS'), employeeId, requestTypeId: await requestTypeFor('profile', null), changes, note });
      for (const file of files) await saveFile(actor, file, FILE_OWNER, row.id);
      await audit(actor, 'Đề nghị cập nhật hồ sơ', FN, row.id, null, { changes, note });
      await flow.notifySubmitted(row, () => ({ code: 'NTF-CORE-06', title: t('{fullName} đề nghị cập nhật hồ sơ', { fullName: employee.fullName }), body: t('Thay đổi: {changes}.', { changes: fieldList(changes) }), link: `/nhan-vien/${employeeId}` }));
      return one(actor, row.id);
    });
  }

  // File minh chứng: người gửi và người duyệt mới mở được (thường là ảnh CCCD).
  const canReadFile = async (actor: Actor, requestId: number) => {
    const request = await repo.findRequest(requestId);
    return Boolean(request) && flow.canView(actor, request!);
  };

  return { ...flow, list, create, canReadFile };
}
