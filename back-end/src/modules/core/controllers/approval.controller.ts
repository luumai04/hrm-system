import { z } from 'zod';
import type { Actor } from '../../../shared/actor.ts';
import { controller, idParam, noteSchema, parse } from '../../../shared/http.ts';

const decisionSchema = z.object({ reason: z.string().trim().max(500).optional() });

// Hành động duyệt chung của mọi loại đơn (createApprovalFlow); mỗi module gắn controller này vào đường dẫn đơn của mình.
// Hủy kèm lý do tùy chọn (đơn nghỉ, Onsite, xin nghỉ việc hỏi lý do).
interface Flow {
  approve(actor: Actor, id: number): Promise<unknown>;
  reject(actor: Actor, id: number, reason: string): Promise<unknown>;
  cancel(actor: Actor, id: number, reason: string | null): Promise<unknown>;
  requestInfo(actor: Actor, id: number, note: string): Promise<unknown>;
  supplement(actor: Actor, id: number, note: string): Promise<unknown>;
  trail(actor: Actor, id: number): Promise<unknown>;
}

export function createApprovalController(flow: Flow) {
  return controller({
    async approve(req, res) {
      res.json(await flow.approve(req.user, idParam(req)));
    },
    async reject(req, res) {
      res.json(await flow.reject(req.user, idParam(req), parse(decisionSchema, req.body).reason ?? ''));
    },
    async cancel(req, res) {
      res.json(await flow.cancel(req.user, idParam(req), parse(decisionSchema, req.body ?? {}).reason ?? null));
    },
    async requestInfo(req, res) {
      res.json(await flow.requestInfo(req.user, idParam(req), parse(noteSchema, req.body).note));
    },
    async supplement(req, res) {
      res.json(await flow.supplement(req.user, idParam(req), parse(noteSchema, req.body).note));
    },
    async trail(req, res) {
      res.json(await flow.trail(req.user, idParam(req)));
    },
  });
}

export type ApprovalController = ReturnType<typeof createApprovalController>;
