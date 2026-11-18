import { z } from 'zod';
import { controller, id, idParam, parse, queryOf } from '../../../shared/http.ts';
import type { InterviewSummaryService } from '../services/interview-summary.service.ts';

// Không truyền vòng là tổng hợp mọi vòng.
const scopeSchema = z.object({ interviewId: id.nullish().transform((v) => v ?? null) });

// AIE-05: tổng hợp phiếu phỏng vấn của một hồ sơ.
export function createInterviewSummaryController({ summaries }: { summaries: InterviewSummaryService }) {
  return controller({
    async get(req, res) {
      res.json(await summaries.get(req.user, idParam(req), parse(scopeSchema, queryOf(req)).interviewId));
    },
    async generate(req, res) {
      res.json(await summaries.generate(req.user, idParam(req), parse(scopeSchema, req.body ?? {}).interviewId));
    },
  });
}

export type InterviewSummaryController = ReturnType<typeof createInterviewSummaryController>;
