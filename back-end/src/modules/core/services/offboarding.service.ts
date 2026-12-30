import { t } from '../../../shared/i18n/index.ts';
import type { Actor } from '../../../shared/actor.ts';
import { audit } from '../../../shared/audit.ts';
import { addMonths, diffDays, dmy, nowStr, today } from '../../../shared/clock.ts';
import { tx } from '../../../shared/db.ts';
import { fail, notFound } from '../../../shared/errors.ts';
import type { EventBus } from '../../../shared/events.ts';
import { deleteFile, filesOf } from '../../../shared/files.ts';
import type { Notifier } from '../../../shared/notifier.ts';
import { firstTime } from '../../../shared/once.ts';
import { setting } from '../../../shared/settings.ts';
import * as accounts from '../models/account.repo.ts';
import * as contracts from '../models/contract.repo.ts';
import * as employees from '../models/employee.repo.ts';
import { PERSONAL_FIELDS, resignNoticeDays } from '../models/policy.ts';
import * as resignations from '../models/resignation.repo.ts';
import * as repo from '../models/retention.repo.ts';
import type { LeavePort } from '../ports.ts';
import { FIELD_LABELS } from './employee.service.ts';

export type OffboardingService = ReturnType<typeof createOffboardingService>;

const BLANK = 'Đã ẩn danh';

// Việc quanh lúc nghỉ việc và sau đó (chủ dự án chốt 30/12/2026): số ngày báo trước, phép chưa nghỉ, thời hạn lưu hồ sơ.
export function createOffboardingService({ leave, events, notifier }: { leave: LeavePort; events: EventBus; notifier: Notifier }) {
  // Chỉ cảnh báo, không chặn. Ngày báo trước tính từ lúc gửi đơn xin nghỉ việc, không có đơn thì từ hôm nay.
  async function resignationSummary(employeeId: number, date: string) {
    const employee = (await employees.findEmployee(employeeId)) ?? notFound('Nhân viên');
    if (date < employee.joinDate) fail('VALIDATION', 'Ngày nghỉ việc phải từ ngày vào làm trở đi.');
    const contract = (await contracts.contractsOf(employeeId)).find((c) => !c.terminatedDate && c.startDate <= today() && (!c.endDate || c.endDate >= today()));
    const request = (await resignations.openOf(employeeId)).at(-1);
    const noticedFrom = request ? request.createdAt.slice(0, 10) : today();
    const required = contract ? resignNoticeDays(contract) : null;
    const given = Math.max(0, diffDays(noticedFrom, date));
    return { required, given, noticedFrom, short: required !== null && given < required, leaveLeft: await leave.leftOnResign(employeeId, date) };
  }

  const expiredBefore = () => addMonths(today(), -setting<number>('core.retention_months'));

  // Điều 25 Luật 91/2025/QH15: chấm dứt hợp đồng thì phải xóa dữ liệu, trừ thời hạn lưu theo luật hoặc thỏa thuận. HR tự bấm từng hồ sơ.
  function anonymize(actor: Actor, id: number) {
    return tx(async () => {
      const employee = (await employees.findEmployee(id)) ?? notFound('Nhân viên');
      if (employee.anonymizedAt) fail('VALIDATION', 'Hồ sơ này đã ẩn danh.');
      if (employee.status !== 'RESIGNED' || employee.resignDate! >= expiredBefore()) {
        fail('VALIDATION', t('Chỉ ẩn danh hồ sơ của người đã nghỉ việc quá {n} tháng.', { n: setting('core.retention_months') }));
      }
      const user = await accounts.findUserByEmployee(id);
      const { profiles, fileIds } = await repo.eraseRequests(id, BLANK);
      const owned = [...(await filesOf('avatar', id)), ...(await filesOf('contract', id)), ...(user ? await filesOf('request-field', user.id) : [])];
      for (const requestId of profiles) owned.push(...(await filesOf('profile-request', requestId)));
      await repo.clearContracts(id);
      await repo.clearAudit(id);
      await repo.clearHistory(id, [...PERSONAL_FIELDS, 'workEmail' as const].map((field) => FIELD_LABELS[field]!));
      const email = `an-danh-${id}@an-danh.invalid`;
      if (user) await accounts.setUserEmail(id, email);
      await employees.updateEmployee(id, {
        ...Object.fromEntries(PERSONAL_FIELDS.map((field) => [field, null])),
        // Các cột bắt buộc: giữ giới tính, năm sinh cho thống kê, phần còn lại để trống.
        fullName: BLANK,
        gender: employee.gender,
        birthDate: `${employee.birthDate.slice(0, 4)}-01-01`,
        phone: '',
        workEmail: email,
        resignReason: null,
        avatarFileId: null,
        anonymizedAt: nowStr(),
      });
      await events.emit('employee.anonymized', { employeeId: id });
      await audit(actor, 'Ẩn danh hồ sơ nhân viên', 'employee', id);
      for (const fileId of new Set([...owned.map((f) => f.id), ...fileIds])) await deleteFile(fileId);
    });
  }

  // Mỗi hồ sơ nhắc một lần, gộp chung một thông báo mỗi lần chạy.
  async function remindExpired() {
    const due: Awaited<ReturnType<typeof repo.resignedBefore>> = [];
    for (const row of await repo.resignedBefore(expiredBefore())) if (await firstTime(`retention:${row.id}:${row.resignDate}`)) due.push(row);
    if (!due.length) return;
    await notifier.toRole('HR', () => ({
      code: 'NTF-CORE-12',
      title: t('{n} hồ sơ đã hết thời hạn lưu', { n: due.length }),
      body: due.map((r) => `${r.fullName} (${r.code}, ${dmy(r.resignDate!)})`).join(', '),
      link: due.length === 1 ? `/nhan-vien/${due[0].id}` : '/nhan-vien?status=RESIGNED',
    }));
  }

  return { resignationSummary, anonymize, remindExpired, expiredBefore };
}
