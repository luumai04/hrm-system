import { z } from 'zod';
import { controller, idParam, optionalId, optionalText, parse } from '../../../shared/http.ts';
import { layoutSchema } from '../../core/index.ts';
import type { LeaveTypeService } from '../services/leave-type.service.ts';

const typeSchema = z
  .object({
    code: z.string().trim().min(1, 'Vui lòng nhập mã ký hiệu.').max(5, 'Mã ký hiệu tối đa 5 ký tự.'),
    name: z.string().trim().min(1, 'Vui lòng nhập tên loại nghỉ.').max(100),
    paid: z.boolean(),
    deductAnnual: z.boolean(),
    countsAsWork: z.boolean().default(false),
    remoteWork: z.boolean().default(false),
    requirePunch: z.boolean().default(false),
    allowHalfDay: z.boolean().default(true),
    noticeDays: z.coerce.number().int().min(0).max(30).default(1),
    backdateDays: z.coerce.number().int().min(0).max(30).default(0),
    maxDays: z.coerce.number().min(0.5).max(365).nullish().transform((v) => v ?? null),
    requireAttachment: z.boolean().default(false),
    workflowId: optionalId,
    fields: layoutSchema,
    description: optionalText(500),
  })
  // BR-LVO-01.
  .refine((v) => v.paid || !v.deductAnnual, { message: 'Chỉ loại có lương mới được trừ phép năm.' })
  .refine((v) => !v.countsAsWork || (v.paid && !v.deductAnnual), { message: 'Loại tính là đi làm phải có lương và không trừ phép năm.' })
  // Hai tùy chọn chấm công chỉ có nghĩa với loại tính là đi làm.
  .transform((v) => (v.countsAsWork ? v : { ...v, remoteWork: false, requirePunch: false }));

const statusSchema = z.object({ status: z.enum(['ACTIVE', 'INACTIVE']) });

export function createLeaveTypeController({ types }: { types: LeaveTypeService }) {
  return controller({
    async list(req, res) {
      res.json(await types.list(req.user));
    },
    async create(req, res) {
      res.status(201).json(await types.create(req.user, parse(typeSchema, req.body)));
    },
    async update(req, res) {
      res.json(await types.update(req.user, idParam(req), parse(typeSchema, req.body)));
    },
    async setStatus(req, res) {
      res.json(await types.setStatus(req.user, idParam(req), parse(statusSchema, req.body).status));
    },
  });
}

export type LeaveTypeController = ReturnType<typeof createLeaveTypeController>;
