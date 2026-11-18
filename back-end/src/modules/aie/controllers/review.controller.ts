import { z } from 'zod';
import { controller, id, idParam, parse, queryOf, reason } from '../../../shared/http.ts';
import type { Pipeline } from '../services/pipeline.service.ts';
import type { createReviewService } from '../services/review.service.ts';

const adjustSchema = z.object({ level: z.enum(['EXCEEDS', 'MEETS', 'PARTIAL', 'NOT_MET', 'UNKNOWN']), reason: z.string().max(500, 'Lý do tối đa 500 ký tự.').optional() });
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày không hợp lệ.');
const qualitySchema = z.object({ jobId: id.nullish().transform((v) => v ?? null), from: day.nullish().transform((v) => v ?? null), to: day.nullish().transform((v) => v ?? null) });
const compareSchema = z.preprocess((v) => String(v).split(','), z.array(id));

interface Deps {
  pipeline: Pipeline;
  review: ReturnType<typeof createReviewService>;
}

// Kết quả AI cho HR: xếp hạng theo tin, so sánh, chi tiết, chạy lại, chỉnh mức đáp ứng, xác nhận.
export function createReviewController({ pipeline, review }: Deps) {
  return controller({
    async ranking(req, res) {
      res.json(await review.ranking(req.user, idParam(req)));
    },
    async runJob(req, res) {
      res.json(await pipeline.rerunJob(req.user, idParam(req), parse(z.object({ onlyNew: z.boolean().optional() }), req.body ?? {}).onlyNew));
    },
    async suggestCriteria(req, res) {
      res.json(await pipeline.suggestCriteria(idParam(req)));
    },
    async compare(req, res) {
      res.json(await review.compare(req.user, parse(compareSchema, queryOf(req).ids ?? '')));
    },
    async quality(req, res) {
      res.json(await review.quality(req.user, parse(qualitySchema, queryOf(req))));
    },
    async detail(req, res) {
      res.json(await review.detail(req.user, idParam(req)));
    },
    async runApplication(req, res) {
      res.json(await pipeline.rerun(req.user, idParam(req)));
    },
    async adjust(req, res) {
      const input = parse(adjustSchema, req.body);
      res.json(await review.adjust(req.user, idParam(req), input.level, input.reason));
    },
    async confirm(req, res) {
      res.json(await review.confirm(req.user, idParam(req)));
    },
    async reopen(req, res) {
      res.json(await review.reopen(req.user, idParam(req), parse(z.object({ reason }), req.body).reason));
    },
  });
}

export type ReviewController = ReturnType<typeof createReviewController>;
