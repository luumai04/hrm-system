import { z } from 'zod';
import { checkFiles } from '../../../shared/files.ts';
import { controller, idParam, optionalId, optionalText, parse, queryOf } from '../../../shared/http.ts';
import type { ActiveStatus } from '../models/schema.ts';
import type { createOrgService } from '../services/org.service.ts';

const departmentSchema = z.object({
  name: z.string().trim().min(1, 'Vui lòng nhập tên phòng ban.').max(100),
  parentId: optionalId,
  headEmployeeId: optionalId,
  description: optionalText(500),
});
const newDepartmentSchema = departmentSchema.extend({
  code: z.string().regex(/^[A-Za-z0-9]{2,10}$/, 'Mã phòng ban gồm 2 đến 10 ký tự chữ hoặc số.'),
});
const positionSchema = z.object({ name: z.string().trim().min(1, 'Vui lòng nhập tên chức danh.').max(100), description: optionalText(500) });
const statusSchema = z.object({ status: z.enum(['ACTIVE', 'INACTIVE']) });
const companySchema = z.object({
  name: z.string().trim().min(1, 'Vui lòng nhập tên công ty.').max(200),
  taxCode: optionalText(20),
  address: optionalText(255),
  phone: optionalText(20),
  email: optionalText(100),
});

// Tổ chức: thông tin công ty, cây phòng ban, chức danh.
export function createOrgController({ org }: { org: ReturnType<typeof createOrgService> }) {
  return controller({
    async tree(req, res) {
      res.json(await org.tree({ includeInactive: req.query.inactive === '1' }));
    },
    async company(_req, res) {
      res.json(await org.company());
    },
    async updateCompany(req, res) {
      res.json(await org.updateCompany(req.user, parse(companySchema, req.body)));
    },
    async updateLogo(req, res) {
      checkFiles([req.file!], { types: ['image/jpeg', 'image/png', 'image/svg+xml'], maxMb: 1 });
      res.json(await org.updateLogo(req.user, req.file!));
    },

    async listDepartments(req, res) {
      res.json(await org.listDepartments(queryOf(req).status as ActiveStatus | undefined));
    },
    async createDepartment(req, res) {
      res.status(201).json(await org.createDepartment(req.user, parse(newDepartmentSchema, req.body)));
    },
    async updateDepartment(req, res) {
      res.json(await org.updateDepartment(req.user, idParam(req), parse(departmentSchema, req.body)));
    },
    async setDepartmentStatus(req, res) {
      res.json(await org.setDepartmentStatus(req.user, idParam(req), parse(statusSchema, req.body).status));
    },

    async removeDepartment(req, res) {
      await org.removeDepartment(req.user, idParam(req));
      res.status(204).end();
    },

    async listPositions(req, res) {
      res.json(await org.listPositions(queryOf(req).status as ActiveStatus | undefined));
    },
    async createPosition(req, res) {
      res.status(201).json(await org.createPosition(req.user, parse(positionSchema, req.body)));
    },
    async updatePosition(req, res) {
      res.json(await org.updatePosition(req.user, idParam(req), parse(positionSchema, req.body)));
    },
    async setPositionStatus(req, res) {
      res.json(await org.setPositionStatus(req.user, idParam(req), parse(statusSchema, req.body).status));
    },

    async removePosition(req, res) {
      await org.removePosition(req.user, idParam(req));
      res.status(204).end();
    },
  });
}

export type OrgController = ReturnType<typeof createOrgController>;
