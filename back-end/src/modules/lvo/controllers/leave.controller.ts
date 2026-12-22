import { z } from 'zod';
import { controller, dateStr, id, idParam, optionalId, parse, queryOf } from '../../../shared/http.ts';
import type { RequestStatus } from '../../core/index.ts';
import type { LeaveService } from '../services/leave.service.ts';

const session = z.enum(['ALL', 'AM', 'PM']).default('ALL');
const leaveSchema = z.object({
  typeId: id,
  fromDate: dateStr,
  toDate: dateStr,
  firstSession: session,
  lastSession: session,
});
// Tạo đơn: câu trả lời theo phiên bản form của loại nghỉ; HR tạo hộ thì có người nghỉ và có thể duyệt luôn.
const newLeaveSchema = z.object({ typeId: id, answers: z.record(z.string(), z.unknown()), employeeId: optionalId, autoApprove: z.boolean().default(false) });
const previewSchema = leaveSchema.extend({ reason: z.string().default(''), employeeId: optionalId });

// Đơn nghỉ: xem trước số ngày, danh sách, lịch nghỉ, tạo (HR tạo hộ được), chi tiết. Duyệt nằm ở approval.controller.ts.
export function createLeaveController({ leaves }: { leaves: LeaveService }) {
  return controller({
    async preview(req, res) {
      const { employeeId, ...input } = parse(previewSchema, req.body);
      res.json(await leaves.preview(req.user, input, employeeId));
    },
    async list(req, res) {
      const q = queryOf(req);
      res.json(
        await leaves.list(req.user, {
          year: Number(q.year) || undefined,
          from: q.from ? parse(dateStr, q.from) : undefined,
          status: q.status as RequestStatus | undefined,
          typeId: Number(q.typeId) || undefined,
          departmentId: Number(q.departmentId) || undefined,
        }),
      );
    },
    async calendar(req, res) {
      const q = queryOf(req);
      res.json(await leaves.calendar(req.user, parse(dateStr, q.from), parse(dateStr, q.to)));
    },
    async create(req, res) {
      const { employeeId, autoApprove, ...input } = parse(newLeaveSchema, req.body);
      res.status(201).json(await leaves.create(req.user, input, { employeeId, autoApprove }));
    },
    async detail(req, res) {
      res.json(await leaves.detail(req.user, idParam(req)));
    },
  });
}

export type LeaveController = ReturnType<typeof createLeaveController>;
