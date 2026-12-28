import { t } from '../../../shared/i18n/index.ts';
import { buildWorkbook, readRows } from '../../../shared/adapters/spreadsheet.ts';
import type { Actor } from '../../../shared/actor.ts';
import { audit } from '../../../shared/audit.ts';
import { tx } from '../../../shared/db.ts';
import { AppError, fail } from '../../../shared/errors.ts';
import { has } from './access.ts';
import * as accountsRepo from '../models/account.repo.ts';
import type { createAccountService } from './account.service.ts';
import * as employees from '../models/employee.repo.ts';
import type { EmployeeService } from './employee.service.ts';
import { newEmployeeSchema } from '../models/employee.validation.ts';
import * as org from '../models/org.repo.ts';

const MAX_ROWS = 1000;

type Kind = 'date' | 'phone' | 'nationalId';
interface Column {
  key: string;
  header: string;
  kind?: Kind;
  // Nhãn tiếng Việt trong file → mã lưu trong hệ thống, giống nhãn trên form.
  values?: Record<string, string>;
}

// Mỗi giá trị nhận cả tiếng Việt lẫn tiếng Anh, vì tệp mẫu tải về theo ngôn ngữ của người nhập.
const GENDERS = { nam: 'Nam', nữ: 'Nữ', khác: 'Khác', male: 'Nam', female: 'Nữ', other: 'Khác' };
const EMPLOYEE_TYPES = { 'thử việc': 'PROBATION', 'chính thức': 'OFFICIAL', probation: 'PROBATION', permanent: 'OFFICIAL' };
const WORK_TYPES = { 'toàn thời gian': 'FULL_TIME', 'bán thời gian': 'PART_TIME', 'full-time': 'FULL_TIME', 'part-time': 'PART_TIME' };
const WORK_MODES = { 'tại văn phòng': 'OFFICE', 'từ xa': 'REMOTE', 'at the office': 'OFFICE', remote: 'REMOTE', hybrid: 'HYBRID' };
const MARITAL = { 'độc thân': 'SINGLE', 'đã kết hôn': 'MARRIED', khác: 'OTHER', single: 'SINGLE', married: 'MARRIED', other: 'OTHER' };
const EDUCATION = { thpt: 'HIGH_SCHOOL', 'trung cấp': 'VOCATIONAL', 'cao đẳng': 'COLLEGE', 'đại học': 'BACHELOR', 'thạc sĩ': 'MASTER', 'tiến sĩ': 'DOCTOR', khác: 'OTHER', 'high school': 'HIGH_SCHOOL', 'vocational diploma': 'VOCATIONAL', college: 'COLLEGE', bachelor: 'BACHELOR', master: 'MASTER', doctorate: 'DOCTOR', other: 'OTHER' };

// Thứ tự cột của file mẫu; đọc theo vị trí như import chấm công.
const COLUMNS: Column[] = [
  { key: 'fullName', header: 'Họ và tên *' },
  { key: 'gender', header: 'Giới tính * (Nam/Nữ/Khác)', values: GENDERS },
  { key: 'birthDate', header: 'Ngày sinh * (dd/mm/yyyy)', kind: 'date' },
  { key: 'phone', header: 'Số điện thoại *', kind: 'phone' },
  { key: 'workEmail', header: 'Email công ty *' },
  { key: 'joinDate', header: 'Ngày vào làm * (dd/mm/yyyy)', kind: 'date' },
  { key: 'departmentCode', header: 'Mã phòng ban *' },
  { key: 'positionName', header: 'Chức danh *' },
  { key: 'managerCode', header: 'Mã NV quản lý trực tiếp' },
  { key: 'employeeType', header: 'Loại nhân viên (Thử việc/Chính thức)', values: EMPLOYEE_TYPES },
  { key: 'officialDate', header: 'Ngày chính thức', kind: 'date' },
  { key: 'workType', header: 'Loại hình làm việc (Toàn thời gian/Bán thời gian)', values: WORK_TYPES },
  { key: 'nationalId', header: 'Số CCCD', kind: 'nationalId' },
  { key: 'nationalIdDate', header: 'Ngày cấp CCCD', kind: 'date' },
  { key: 'nationalIdPlace', header: 'Nơi cấp CCCD' },
  { key: 'personalEmail', header: 'Email cá nhân' },
  { key: 'address', header: 'Địa chỉ hiện tại' },
  { key: 'permanentAddress', header: 'Địa chỉ thường trú' },
  { key: 'birthPlace', header: 'Nơi sinh' },
  { key: 'hometown', header: 'Quê quán' },
  { key: 'nationality', header: 'Quốc tịch' },
  { key: 'ethnicity', header: 'Dân tộc' },
  { key: 'maritalStatus', header: 'Tình trạng hôn nhân (Độc thân/Đã kết hôn/Khác)', values: MARITAL },
  { key: 'emergencyName', header: 'Người liên hệ khẩn cấp' },
  { key: 'emergencyRelation', header: 'Quan hệ' },
  { key: 'emergencyPhone', header: 'SĐT liên hệ khẩn cấp', kind: 'phone' },
  { key: 'educationLevel', header: 'Trình độ (THPT/Trung cấp/Cao đẳng/Đại học/Thạc sĩ/Tiến sĩ/Khác)', values: EDUCATION },
  { key: 'major', header: 'Chuyên ngành' },
  { key: 'school', header: 'Trường' },
  // Cột thêm sau đặt ở cuối để file mẫu đã điền trước đó không bị lệch.
  { key: 'workMode', header: 'Hình thức làm việc (Tại văn phòng/Từ xa/Hybrid)', values: WORK_MODES },
];

const label = (column: Column) => t(column.header).replace(/ \*.*$| \(.*$/, '');
const pad = (n: string) => n.padStart(2, '0');

// Ô ngày từ Excel đến dạng ISO, ô gõ tay dạng dd/mm/yyyy. undefined là sai định dạng.
function toDate(text: string): string | null | undefined {
  if (!text) return null;
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(text);
  const vn = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text);
  const date = iso ? `${iso[1]}-${iso[2]}-${iso[3]}` : vn ? `${vn[3]}-${pad(vn[2])}-${pad(vn[1])}` : null;
  if (!date) return undefined;
  const parsed = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(date) ? date : undefined;
}

// Excel lưu số điện thoại, CCCD dạng số thì mất số 0 đầu; bù lại cho đúng độ dài.
const toPhone = (text: string) => (/^\d{9}$/.test(text) ? `0${text}` : text);
const toNationalId = (text: string) => (/^\d{10,11}$/.test(text) ? text.padStart(12, '0') : text);

interface ParsedRow {
  line: number;
  fullName: string;
  workEmail: string;
  input: Parameters<EmployeeService['create']>[1] | null;
  error: string | null;
}

export type EmployeeImportService = ReturnType<typeof createEmployeeImportService>;

// CORE-06 (chủ dự án chốt, khác CORE mục 10 câu 2): như import chấm công BR-ATT-09, dòng lỗi bỏ qua, dòng hợp lệ vẫn nhập.
export function createEmployeeImportService({ employeeService, accounts }: { employeeService: EmployeeService; accounts: ReturnType<typeof createAccountService> }) {
  async function template() {
    const departments = await org.listDepartments('ACTIVE');
    const positions = await org.listPositions('ACTIVE');
    const lookups = Array.from({ length: Math.max(departments.length, positions.length) }, (_, i) => [departments[i]?.code ?? null, departments[i]?.name ?? null, positions[i]?.name ?? null]);
    return buildWorkbook(
      t('Nhân viên@@menu'),
      COLUMNS.map((c) => t(c.header)),
      [],
      [{ name: t('Danh mục'), header: [t('Mã phòng ban'), t('Tên phòng ban'), t('Chức danh')], rows: lookups }],
    );
  }

  // Lỗi đầu tiên của dòng: định dạng ô, danh mục, trùng trong file, rồi tới quy tắc như khi tạo một người (BR-CORE-07..10).
  async function parseFile(file: { buffer: Buffer; name: string }) {
    const rows = await readRows(file.buffer, file.name);
    if (!rows.length) fail('FILE', t('Tệp chưa có dòng nhân viên nào.'));
    if (rows.length > MAX_ROWS) fail('FILE', t('Tệp tối đa {MAX_ROWS} dòng.', { MAX_ROWS }));
    const departments = new Map((await org.listDepartments('ACTIVE')).map((d) => [d.code.toUpperCase(), d.id]));
    const positions = new Map((await org.listPositions('ACTIVE')).map((p) => [p.name.toLowerCase(), p.id]));
    const seenEmail = new Set<string>();
    const seenNid = new Set<string>();
    const parsed: ParsedRow[] = [];

    for (const [index, cells] of rows.entries()) {
      const raw: Record<string, string | null> = {};
      let error: string | null = null;
      for (const [i, column] of COLUMNS.entries()) {
        const text = (cells[i] ?? '').normalize('NFC').trim();
        if (!text && column.header.includes('*')) error ??= t('Thiếu {column}', { column: label(column) });
        if (column.kind === 'date') {
          const date = toDate(text);
          if (date === undefined) error ??= t('{column} sai định dạng dd/mm/yyyy', { column: label(column) });
          raw[column.key] = date ?? null;
        } else if (column.values) {
          const code = text ? column.values[text.toLowerCase() as keyof typeof column.values] : null;
          if (code === undefined) error ??= t('{column} không hợp lệ: {text}', { column: label(column), text });
          raw[column.key] = code ?? null;
        } else {
          raw[column.key] = (column.kind === 'phone' ? toPhone(text) : column.kind === 'nationalId' ? toNationalId(text) : text) || null;
        }
      }
      const row: ParsedRow = { line: index + 2, fullName: raw.fullName ?? '', workEmail: (raw.workEmail ?? '').toLowerCase(), input: null, error };
      parsed.push(row);
      if (row.error) continue;

      const departmentId = departments.get((raw.departmentCode ?? '').toUpperCase());
      const positionId = positions.get((raw.positionName ?? '').toLowerCase());
      const manager = raw.managerCode ? await employees.findEmployeeByCode(raw.managerCode) : undefined;
      if (!departmentId) row.error = t('Mã phòng ban không tồn tại hoặc đã ngừng hoạt động: {departmentCode}', { departmentCode: raw.departmentCode ?? t('(trống)') });
      else if (!positionId) row.error = t('Chức danh không tồn tại hoặc đã ngừng hoạt động: {positionName}', { positionName: raw.positionName ?? t('(trống)') });
      else if (raw.managerCode && !manager) row.error = t('Mã NV quản lý không tồn tại: {managerCode}', { managerCode: raw.managerCode });
      if (row.error) continue;

      const { departmentCode: _d, positionName: _p, managerCode: _m, ...profile } = raw;
      const result = newEmployeeSchema.safeParse({ ...profile, employeeType: profile.employeeType ?? undefined, workType: profile.workType ?? undefined, workMode: profile.workMode ?? undefined, departmentId, positionId, managerId: manager?.id ?? null });
      if (!result.success) {
        row.error = result.error.issues[0].message;
        continue;
      }
      if (seenEmail.has(result.data.workEmail)) row.error = t('Email công ty trùng với một dòng phía trên');
      else if (result.data.nationalId && seenNid.has(result.data.nationalId)) row.error = t('Số CCCD trùng với một dòng phía trên');
      seenEmail.add(result.data.workEmail);
      if (result.data.nationalId) seenNid.add(result.data.nationalId);
      if (row.error) continue;
      try {
        await employeeService.validateNew(result.data);
        row.input = result.data;
      } catch (e) {
        if (!(e instanceof AppError)) throw e;
        row.error = e.message;
      }
    }
    return parsed;
  }

  const errorsOf = (rows: ParsedRow[]) => rows.filter((r) => r.error).map(({ line, fullName, error }) => ({ line, fullName, error: error! }));

  async function preview(file: { buffer: Buffer; name: string }) {
    const rows = await parseFile(file);
    const valid = rows.filter((r) => r.input).map(({ line, fullName, workEmail }) => ({ line, fullName, workEmail }));
    return { total: rows.length, okCount: valid.length, errorCount: rows.length - valid.length, valid, errors: errorsOf(rows) };
  }

  // Mỗi dòng một transaction: dòng lỗi lúc nhập (vd. vừa có người tạo trùng email) không làm hỏng các dòng khác.
  async function commit(actor: Actor, file: { buffer: Buffer; name: string }, createAccounts: boolean) {
    if (createAccounts && !has(actor, 'core.account', 'create')) fail('FORBIDDEN', 'Bạn không có quyền tạo tài khoản, hãy bỏ chọn "Tạo tài khoản".', 403);
    const employeeRole = createAccounts ? (await accountsRepo.findRoleByCode('EMPLOYEE'))! : null;
    const rows = await parseFile(file);
    const created: { line: number; code: string; fullName: string; workEmail: string; tempPassword?: string }[] = [];
    for (const row of rows) {
      if (!row.input) continue;
      try {
        const done = await tx(async () => {
          const employee = await employeeService.create(actor, row.input!);
          const account = employeeRole ? await accounts.create(actor, { employeeId: employee.id, roleIds: [employeeRole.id] }) : null;
          return { line: row.line, code: employee.code, fullName: employee.fullName, workEmail: employee.workEmail, tempPassword: account?.tempPassword };
        });
        created.push(done);
      } catch (e) {
        if (!(e instanceof AppError)) throw e;
        row.error = e.message;
      }
    }
    await audit(actor, 'Nhập nhân viên', 'employee', null, null, { fileName: file.name, created: created.length, errors: rows.length - created.length });
    return { total: rows.length, created, errors: errorsOf(rows) };
  }

  return { template, preview, commit };
}
