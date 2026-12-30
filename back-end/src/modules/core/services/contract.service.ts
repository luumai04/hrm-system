import { t } from '../../../shared/i18n/index.ts';
import { SYSTEM, type Actor } from '../../../shared/actor.ts';
import { audit } from '../../../shared/audit.ts';
import { diffDays, dmy, today } from '../../../shared/clock.ts';
import { tx } from '../../../shared/db.ts';
import { fail, notFound } from '../../../shared/errors.ts';
import { ATTACHMENT, checkFiles, deleteFile, saveFile, type UploadedFile } from '../../../shared/files.ts';
import type { Notifier } from '../../../shared/notifier.ts';
import { setting } from '../../../shared/settings.ts';
import { assertInScope, inScope, scopeWhere } from './access.ts';
import * as repo from '../models/contract.repo.ts';
import * as employees from '../models/employee.repo.ts';
import { contractsOverlap, contractStatus, contractWarnings } from '../models/policy.ts';
import { employees as employeesTable, type Contract, type ContractType } from '../models/schema.ts';

export interface ContractInput {
  employeeId: number;
  number: string;
  type: ContractType;
  signedDate: string;
  startDate: string;
  endDate: string | null;
  note: string | null;
  limitReason?: string | null;
}

type ContractRow = Awaited<ReturnType<typeof repo.listContracts>>[number];

const CONTRACT_FILE = { types: ATTACHMENT.types, maxMb: 10 };
const period = (c: Pick<Contract, 'startDate' | 'endDate'>) => t('{startDate} đến {endDate}', { startDate: dmy(c.startDate), endDate: c.endDate ? dmy(c.endDate) : t('không thời hạn') });

export type ContractService = ReturnType<typeof createContractService>;

export function createContractService({ notifier }: { notifier: Notifier }) {
  // Trạng thái tính từ ngày tháng nên không lưu; xét cả hợp đồng nối tiếp của cùng người nên cần đủ các dòng của họ.
  function withStatus(rows: ContractRow[]) {
    const byEmployee = Map.groupBy(rows, (r) => r.employeeId);
    const now = today();
    return rows.map((r) => {
      // Có ngày nghỉ việc là không cần ký tiếp nữa, kể cả khi ngày đó chưa tới.
      const settled = Boolean(r.resignDate) || byEmployee.get(r.employeeId)!.some((other) => other.startDate > r.startDate);
      return { ...r, status: contractStatus(r, now, setting('contract.notice_days'), settled), daysLeft: r.endDate ? diffDays(now, r.endDate) : null };
    });
  }

  // Ghi chú, lý do vượt giới hạn chỉ HR và Ban giám đốc thấy; nhân viên không nhận được, kể cả trên hợp đồng của mình.
  const forViewer = (actor: Actor, rows: ContractRow[]) => withStatus(rows).map((r) => (actor.perms['core.contract']?.scope === 'ALL' ? r : { ...r, note: null, limitReason: null }));

  const list = async (actor: Actor) => forViewer(actor, await repo.listContracts(await scopeWhere(actor, 'core.contract', employeesTable.id)));

  async function ofEmployee(actor: Actor, employeeId: number) {
    await assertInScope(actor, 'core.contract', employeeId);
    return forViewer(actor, await repo.listContracts(undefined, employeeId));
  }

  async function assertValid(input: ContractInput, current?: Contract) {
    const employee = (await employees.findEmployee(input.employeeId)) ?? notFound('Nhân viên');
    if (input.type === 'INDEFINITE' && input.endDate) fail('VALIDATION', 'Hợp đồng không xác định thời hạn không có ngày hết hạn.');
    if (input.type !== 'INDEFINITE' && !input.endDate) fail('VALIDATION', 'Vui lòng nhập ngày hết hạn.');
    if (input.endDate && input.endDate < input.startDate) fail('VALIDATION', 'Ngày hết hạn phải từ ngày hiệu lực trở đi.');
    if (input.startDate < employee.joinDate) fail('VALIDATION', t('Ngày hiệu lực phải từ ngày vào làm {joinDate} trở đi.', { joinDate: dmy(employee.joinDate) }));
    if (await repo.findByNumber(input.number, current?.id)) fail('VALIDATION', t('Số hợp đồng {number} đã tồn tại.', { number: input.number }));
    const others = (await repo.contractsOf(input.employeeId)).filter((c) => c.id !== current?.id);
    const clash = others.find((c) => contractsOverlap(c, { ...input, terminatedDate: current?.terminatedDate ?? null }));
    if (clash) fail('VALIDATION', t('Trùng thời gian với hợp đồng {number} ({clash}).', { number: clash.number, clash: period(clash) }));
    // Vượt giới hạn của Bộ luật Lao động thì HR ghi lý do mới lưu được (chủ dự án chốt 30/12/2026). Hợp đồng của lần làm trước khi tuyển lại không tính.
    const earlier = others.filter((c) => c.startDate >= employee.joinDate && c.startDate < input.startDate);
    const warnings = contractWarnings(input, earlier, setting('contract.probation_days'));
    if (warnings.length && !input.limitReason) fail('CONTRACT_LIMIT', t('{warnings} Hãy ghi lý do để lưu.', { warnings: warnings.join(' ') }));
    return warnings.length ? input : { ...input, limitReason: null };
  }

  // Hợp đồng không phải thử việc có hiệu lực thì hồ sơ thành Chính thức (quyết định của chủ dự án), vì Loại nhân viên quyết định quyền dùng phép năm.
  async function promote(actor: Actor, c: Pick<Contract, 'employeeId' | 'number' | 'type' | 'startDate'>) {
    if (c.type === 'PROBATION' || c.startDate > today()) return;
    const employee = (await employees.findEmployee(c.employeeId))!;
    if (employee.employeeType !== 'PROBATION') return;
    await employees.updateEmployee(c.employeeId, { employeeType: 'OFFICIAL', officialDate: c.startDate });
    await employees.insertHistory({ employeeId: c.employeeId, actorName: actor.name, field: 'Loại nhân viên', oldValue: 'Thử việc', newValue: 'Chính thức', effectiveDate: c.startDate, note: `Theo hợp đồng ${c.number}` });
  }

  async function storeFile(actor: Actor, employeeId: number, file?: UploadedFile) {
    if (!file) return null;
    return saveFile(actor, file, 'contract', employeeId);
  }

  async function create(actor: Actor, form: ContractInput, file?: UploadedFile) {
    if (file) checkFiles([file], CONTRACT_FILE);
    const input = await assertValid(form);
    return tx(async () => {
      const row = await repo.insertContract({ ...input, fileId: await storeFile(actor, input.employeeId, file), createdBy: actor.name });
      await promote(actor, row);
      await audit(actor, 'Tạo hợp đồng', 'core.contract', row.id, null, input);
      return row;
    });
  }

  async function update(actor: Actor, id: number, form: ContractInput, file?: UploadedFile) {
    const current = (await repo.findContract(id)) ?? notFound('Hợp đồng');
    if (file) checkFiles([file], CONTRACT_FILE);
    const input = await assertValid(form, current);
    return tx(async () => {
      const fileId = (await storeFile(actor, input.employeeId, file)) ?? current.fileId;
      // Đổi ngày hết hạn là mốc mới nên phải nhắc lại từ đầu.
      const moved = input.endDate !== current.endDate;
      await repo.updateContract(id, { ...input, fileId, ...(moved ? { noticeSent: false, expirySent: false } : {}) });
      if (file && current.fileId) await deleteFile(current.fileId);
      await promote(actor, { ...input });
      await audit(actor, 'Sửa hợp đồng', 'core.contract', id, current, input);
      return repo.findContract(id);
    });
  }

  async function terminate(actor: Actor, id: number, { date, reason }: { date: string; reason: string }) {
    const current = (await repo.findContract(id)) ?? notFound('Hợp đồng');
    if (current.terminatedDate) fail('VALIDATION', 'Hợp đồng này đã chấm dứt.');
    if (date < current.startDate || (current.endDate && date > current.endDate)) fail('VALIDATION', t('Ngày chấm dứt phải trong thời hạn hợp đồng ({current}).', { current: period(current) }));
    await tx(async () => {
      await repo.updateContract(id, { terminatedDate: date, terminationReason: reason });
      await audit(actor, 'Chấm dứt hợp đồng', 'core.contract', id, null, { date, reason });
    });
    return repo.findContract(id);
  }

  async function remove(actor: Actor, id: number) {
    const current = (await repo.findContract(id)) ?? notFound('Hợp đồng');
    await tx(async () => {
      await repo.deleteContract(id);
      await audit(actor, 'Xóa hợp đồng', 'core.contract', id, current, null);
      if (current.fileId) await deleteFile(current.fileId);
    });
  }

  const summaryOf = (rows: ContractRow[]) => rows.map((r) => `${r.fullName} (${r.endDate ? dmy(r.endDate) : ''})`).join(', ');

  // Việc 00:00 của System. Gộp một thông báo mỗi lần chạy để HR không nhận hàng loạt email khi nhiều hợp đồng cùng đến hạn.
  async function runDailyJobs() {
    const rows = withStatus(await repo.listContracts(undefined));
    const expiring = rows.filter((r) => r.status === 'EXPIRING' && !r.noticeSent);
    const expired = rows.filter((r) => r.status === 'EXPIRED' && !r.expirySent);
    await tx(async () => {
      for (const r of rows) if (r.terminatedDate === null) await promote(SYSTEM, r);
      for (const r of expiring) await repo.updateContract(r.id, { noticeSent: true });
      for (const r of expired) await repo.updateContract(r.id, { expirySent: true });
      if (expiring.length) await notifier.toRole('HR', () => ({ code: 'NTF-CORE-CONTRACT', title: t('{n} hợp đồng sắp hết hạn', { n: expiring.length }), body: summaryOf(expiring), link: '/hop-dong', email: true }));
      if (expired.length) await notifier.toRole('HR', () => ({ code: 'NTF-CORE-CONTRACT', title: t('{n} hợp đồng đã hết hạn, chưa ký mới', { n: expired.length }), body: summaryOf(expired), link: '/hop-dong', email: true }));
    });
  }

  return { list, ofEmployee, create, update, terminate, remove, runDailyJobs, canReadFile: (actor: Actor, employeeId: number) => inScope(actor, 'core.contract', employeeId) };
}
