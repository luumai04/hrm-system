import { z } from 'zod';
import { t } from '../../../shared/i18n/index.ts';
import { fail } from '../../../shared/errors.ts';
import { checkFiles } from '../../../shared/files.ts';
import { controller, dateStr, id, idParam, optionalId, pageOf, parse, queryOf, reason, sendExcel } from '../../../shared/http.ts';
import { newEmployeeSchema, profileSchema } from '../models/employee.validation.ts';
import type { EmployeeStatus, EmployeeType, WorkType } from '../models/schema.ts';
import type { EmployeeImportService } from '../services/employee-import.service.ts';
import type { EmployeeService } from '../services/employee.service.ts';
import type { OffboardingService } from '../services/offboarding.service.ts';

const transferSchema = z.object({
  departmentId: optionalId,
  positionId: optionalId,
  managerId: optionalId,
  changeManager: z.boolean().default(false),
  effectiveDate: dateStr,
  reason,
});

const statusChangeSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('SUSPEND'), from: dateStr, to: dateStr, reason }),
  z.object({ action: z.literal('RESUME'), reason: reason.optional() }),
  z.object({ action: z.literal('RESIGN'), date: dateStr, reason, headReplacementId: optionalId, managerReplacementId: optionalId }),
  z.object({ action: z.literal('CANCEL_SUSPEND'), reason: reason.optional() }),
  z.object({ action: z.literal('CANCEL_RESIGN'), reason }),
  z.object({ action: z.literal('REHIRE'), joinDate: dateStr, reason }),
]);

const bulkManagerSchema = z.object({
  employeeIds: z.array(id).min(1, 'Chọn ít nhất 1 nhân viên.'),
  managerId: id,
  effectiveDate: dateStr,
  reason,
});

const importOptionsSchema = z.object({ createAccounts: z.enum(['true', 'false']).default('true') });

const IMPORT_MAX_MB = 5;

function checkImportFile(file: Express.Multer.File | undefined) {
  if (!file) fail('FILE', 'Vui lòng chọn tệp.');
  if (!/\.(xlsx|csv)$/i.test(file.originalname) || file.size > IMPORT_MAX_MB * 1024 * 1024) fail('FILE', t('Tệp phải là .xlsx hoặc .csv, tối đa {IMPORT_MAX_MB} MB.', { IMPORT_MAX_MB }));
  return { buffer: file.buffer, name: file.originalname };
}

// Hồ sơ nhân viên, điều chuyển, đổi trạng thái; CORE-06 nhập hồ sơ từ Excel.
export function createEmployeeController({ employees, imports, offboarding }: { employees: EmployeeService; imports: EmployeeImportService; offboarding: OffboardingService }) {
  return controller({
    async resignationSummary(req, res) {
      res.json(await offboarding.resignationSummary(idParam(req), parse(dateStr, queryOf(req).date)));
    },
    async anonymize(req, res) {
      await offboarding.anonymize(req.user, idParam(req));
      res.json({ ok: true });
    },

    async importTemplate(_req, res) {
      sendExcel(res, 'mau-nhap-nhan-vien.xlsx', await imports.template());
    },
    async previewImport(req, res) {
      res.json(await imports.preview(checkImportFile(req.file)));
    },
    async commitImport(req, res) {
      const { createAccounts } = parse(importOptionsSchema, req.body);
      res.json(await imports.commit(req.user, checkImportFile(req.file), createAccounts === 'true'));
    },

    async pick(req, res) {
      const { q, status } = queryOf(req);
      res.json(await employees.pick(req.user, q, status as EmployeeStatus | undefined));
    },
    async headcount(req, res) {
      res.json(await employees.headcount(req.user));
    },
    async reportingLines(req, res) {
      res.json(await employees.reportingLines(req.user));
    },
    async list(req, res) {
      const q = queryOf(req);
      res.json(
        await employees.list(req.user, {
          ...pageOf(q),
          q: q.q,
          departmentId: Number(q.departmentId) || undefined,
          positionId: Number(q.positionId) || undefined,
          status: q.status as EmployeeStatus | undefined,
          employeeType: q.employeeType as EmployeeType | undefined,
          workType: q.workType as WorkType | undefined,
        }),
      );
    },
    async create(req, res) {
      res.status(201).json(await employees.create(req.user, parse(newEmployeeSchema, req.body)));
    },
    async bulkAssignManager(req, res) {
      res.json(await employees.bulkAssignManager(req.user, parse(bulkManagerSchema, req.body)));
    },
    async detail(req, res) {
      res.json(await employees.detail(req.user, idParam(req)));
    },
    async update(req, res) {
      res.json(await employees.update(req.user, idParam(req), parse(profileSchema, req.body)));
    },
    async changeStatus(req, res) {
      res.json(await employees.changeStatus(req.user, idParam(req), parse(statusChangeSchema, req.body)));
    },
    async updateAvatar(req, res) {
      checkFiles([req.file], { types: ['image/jpeg', 'image/png'], maxMb: 2 });
      res.json(await employees.updateAvatar(req.user, idParam(req), req.file!));
    },
    async updateMyAvatar(req, res) {
      if (!req.file) fail('FILE', 'Hãy chọn một ảnh JPG hoặc PNG.');
      checkFiles([req.file], { types: ['image/jpeg', 'image/png'], maxMb: 2 });
      res.json(await employees.updateMyAvatar(req.user, req.file!));
    },
    async history(req, res) {
      res.json(await employees.history(req.user, idParam(req)));
    },

    async listTransfers(req, res) {
      res.json(await employees.listTransfers(idParam(req)));
    },
    async createTransfer(req, res) {
      res.status(201).json(await employees.createTransfer(req.user, idParam(req), parse(transferSchema, req.body)));
    },
    async cancelTransfer(req, res) {
      await employees.cancelTransfer(req.user, idParam(req));
      res.json({ ok: true });
    },
  });
}

export type EmployeeController = ReturnType<typeof createEmployeeController>;
