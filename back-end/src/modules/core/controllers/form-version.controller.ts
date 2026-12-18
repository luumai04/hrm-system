import { z } from 'zod';
import { controller, idParam, parse } from '../../../shared/http.ts';
import type { ApprovalType } from '../models/schema.ts';
import { APPROVAL_TYPES } from '../services/approval.ts';
import type { FormVersionService } from '../services/form-version.service.ts';

const saveSchema = z.object({
  form: z.unknown(),
  binding: z.record(z.string(), z.string()).default({}),
  effectConfig: z.record(z.string(), z.string()).default({}),
});

const baseSchema = z.enum(Object.keys(APPROVAL_TYPES) as [ApprovalType, ...ApprovalType[]]);
const versionParam = (value: string | string[] | undefined) => parse(z.coerce.number().int().min(1), value);

// Form của loại đơn: phiên bản hiện tại, lịch sử, lưu mới, khôi phục.
export function createFormVersionController({ formVersions }: { formVersions: FormVersionService }) {
  return controller({
    async current(req, res) {
      res.json(await formVersions.current(idParam(req)));
    },
    // Form mặc định và tham số effect của một đơn gốc, cho màn thêm loại đơn.
    async template(req, res) {
      res.json(await formVersions.templateOf(parse(baseSchema, req.params.base)));
    },
    async effect(req, res) {
      res.json(await formVersions.effectOf(idParam(req)));
    },
    async list(req, res) {
      res.json(await formVersions.history(idParam(req)));
    },
    async get(req, res) {
      res.json(await formVersions.get(idParam(req), versionParam(req.params.version)));
    },
    async save(req, res) {
      res.json(await formVersions.save(req.user, idParam(req), parse(saveSchema, req.body)));
    },
    async restore(req, res) {
      res.json(await formVersions.restore(req.user, idParam(req), versionParam(req.params.version)));
    },
  });
}
export type FormVersionController = ReturnType<typeof createFormVersionController>;
