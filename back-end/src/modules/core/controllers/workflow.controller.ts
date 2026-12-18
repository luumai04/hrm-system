import { z } from 'zod';
import { controller, id, idParam, optionalText, parse, queryOf } from '../../../shared/http.ts';
import { FIELD_TYPES } from '../models/request-fields.ts';
import type { ApprovalType } from '../models/schema.ts';
import { requestPeople, uploadRequestFiles } from '../services/request-form.ts';
import { APPROVAL_TYPES } from '../services/approval.ts';
import { MAX_LEVELS, type WorkflowService } from '../services/workflow.service.ts';

// Offer duyệt theo quy trình mặc định của nó, không phải loại đơn nhân viên tạo.
const baseSchema = z.enum(Object.keys(APPROVAL_TYPES).filter((t) => t !== 'offer') as [ApprovalType, ...ApprovalType[]]);
const approverSchema = z.object({
  kind: z.enum(['MANAGER', 'UPPER_MANAGER', 'HEAD', 'ROLE', 'EMPLOYEE']),
  roleId: id.nullish(),
  employeeId: id.nullish(),
});
const conditionSchema = z.object({ field: z.enum(['days', 'amount']), min: z.coerce.number().positive('Ngưỡng của điều kiện phải lớn hơn 0.') });
const workflowSchema = z.object({
  name: z.string().trim().min(1, 'Vui lòng nhập tên quy trình.').max(100),
  description: optionalText(300),
  levels: z
    .array(z.object({ mode: z.enum(['ANY', 'ALL']), approvers: z.array(approverSchema), when: conditionSchema.nullish().transform((v) => v ?? undefined) }))
    .min(1, `Quy trình duyệt có từ 1 đến ${MAX_LEVELS} cấp.`)
    .max(MAX_LEVELS, `Quy trình duyệt có từ 1 đến ${MAX_LEVELS} cấp.`),
});
export const layoutSchema = z
  .array(
    z.union([
      z.object({ system: z.string().min(1).max(40) }),
      z.object({
        key: z.string().regex(/^[a-z0-9_]{1,40}$/i),
        label: z.string().trim().min(1, 'Vui lòng nhập tên trường.').max(100),
        type: z.enum(FIELD_TYPES),
        required: z.boolean().default(false),
        options: z.array(z.string().max(100)).optional(),
      }),
    ]),
    'Cấu hình trường không hợp lệ.',
  )
  .max(40)
  .optional();
const typeSchema = z.object({
  fields: layoutSchema,
  form: z.object({ form: z.unknown(), binding: z.record(z.string(), z.string()).default({}), effectConfig: z.record(z.string(), z.string()).default({}) }).optional(),
  code: z.string().trim().min(1, 'Vui lòng nhập mã loại đơn.').max(20).toUpperCase(),
  name: z.string().trim().min(1, 'Vui lòng nhập tên loại đơn.').max(100),
  base: baseSchema,
  workflowId: id,
  description: optionalText(300),
  status: z.enum(['ACTIVE', 'INACTIVE']).default('ACTIVE'),
});

// Danh mục quy trình duyệt và loại đơn.
export function createWorkflowController({ workflows }: { workflows: WorkflowService }) {
  return controller({
    async list(_req, res) {
      res.json(await workflows.listWorkflows());
    },
    async create(req, res) {
      res.status(201).json(await workflows.saveWorkflow(req.user, null, parse(workflowSchema, req.body)));
    },
    async update(req, res) {
      res.json(await workflows.saveWorkflow(req.user, idParam(req), parse(workflowSchema, req.body)));
    },
    async remove(req, res) {
      await workflows.deleteWorkflow(req.user, idParam(req));
      res.status(204).end();
    },
    async types(_req, res) {
      res.json(await workflows.listTypes());
    },
    // Form tạo đơn: các loại đang dùng, lọc theo loại gốc nếu có.
    async activeTypes(req, res) {
      res.json(await workflows.activeTypes(parse(baseSchema.optional(), queryOf(req).base)));
    },
    // Vai trò để chọn làm người duyệt; HR thiết lập quy trình không cần quyền quản lý vai trò.
    async roles(_req, res) {
      res.json(await workflows.roles());
    },
    async people(req, res) {
      res.json(await requestPeople(req.user));
    },
    async uploadFiles(req, res) {
      res.status(201).json(await uploadRequestFiles(req.user, (req.files ?? []) as Express.Multer.File[]));
    },
    async createType(req, res) {
      res.status(201).json(await workflows.saveType(req.user, null, parse(typeSchema, req.body)));
    },
    async updateType(req, res) {
      res.json(await workflows.saveType(req.user, idParam(req), parse(typeSchema, req.body)));
    },
  });
}

export type WorkflowController = ReturnType<typeof createWorkflowController>;
