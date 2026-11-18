import { z } from 'zod';
import { controller, dateStr, id, idParam, optionalText, parse, queryOf, reason } from '../../../shared/http.ts';
import { newEmployeeSchema } from '../../core/index.ts';
import type { OfferService } from '../services/offer.service.ts';
import type { PipelineService } from '../services/pipeline.service.ts';

const moveSchema = z.object({ to: z.enum(['NEW', 'SCREENING', 'INTERVIEW', 'OFFER', 'HIRED']), reason: z.string().trim().optional() });
const concludeSchema = z.object({ stage: z.enum(['REJECTED', 'WITHDRAWN']), reason, note: optionalText(1000) });
const reportSchema = z.object({ from: dateStr, to: dateStr, jobId: id.optional() });

// Quy trình tuyển: Kanban, chuyển giai đoạn, loại / rút, chuyển thành nhân viên; REC-07 báo cáo hiệu quả.
export function createPipelineController({ pipeline, offers }: { pipeline: PipelineService; offers: OfferService }) {
  return controller({
    async board(req, res) {
      res.json(await pipeline.board(req.user, idParam(req)));
    },
    async move(req, res) {
      const body = parse(moveSchema, req.body);
      res.json(await pipeline.move(req.user, idParam(req), body.to, body.reason));
    },
    async conclude(req, res) {
      res.json(await pipeline.conclude(req.user, idParam(req), parse(concludeSchema, req.body)));
    },
    async reopen(req, res) {
      res.json(await pipeline.reopen(req.user, idParam(req), parse(z.object({ reason }), req.body).reason));
    },
    async prefill(req, res) {
      const id = idParam(req);
      // REC-06: ngày vào làm lấy theo thư mời nhận việc ứng viên đã nhận.
      const joinDate = await offers.acceptedStartDate(id);
      res.json({ ...(await pipeline.prefill(id)), ...(joinDate ? { joinDate } : {}) });
    },
    async convert(req, res) {
      res.status(201).json(await pipeline.convert(req.user, idParam(req), parse(newEmployeeSchema, req.body)));
    },
    async report(req, res) {
      res.json(await pipeline.report(parse(reportSchema, queryOf(req))));
    },
  });
}

export type PipelineController = ReturnType<typeof createPipelineController>;
