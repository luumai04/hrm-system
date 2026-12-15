import { z } from 'zod';
import { defineTool } from '../../../shared/agent-tool.ts';
import { id } from '../../../shared/http.ts';
import type { createReviewService } from '../services/review.service.ts';

// AIE mục 9.4: chỉ đọc kết quả. Trợ lý không được chạy lại, điều chỉnh hay xác nhận kết quả.
// Service tự áp quy tắc xem: Manager chỉ thấy lượt đã xác nhận, Interviewer không thấy gì.
export function createAieTools({ review }: { review: ReturnType<typeof createReviewService> }) {
  return [
    defineTool({
      name: 'get_ranking',
      description: 'Bảng xếp hạng AI của một vị trí (jobId): hạng, điểm, số tiêu chí đạt, cảnh báo tiêu chí bắt buộc, tóm tắt ứng viên. Kết quả AI chỉ để tham khảo, HR quyết định.',
      kind: 'READ',
      fn: 'aie.result',
      action: 'view',
      input: z.object({ jobId: id }),
      async run(actor, { jobId }) {
        return (await review.ranking(actor, jobId)).map((r) => ({ rank: r.rank, applicationId: r.applicationId, fullName: r.fullName, stage: r.stage, status: r.status, score: r.score, matched: r.matched, total: r.total, warnings: r.warnings, profileSummary: r.profileSummary }));
      },
    }),
    defineTool({
      name: 'get_evaluation_explanation',
      description: 'Giải thích kết quả đánh giá AI của một hồ sơ (applicationId): điểm, điểm mạnh, điểm yếu, tiêu chí chưa đạt, lý do và bằng chứng từng tiêu chí.',
      kind: 'READ',
      fn: 'aie.result',
      action: 'view',
      input: z.object({ applicationId: id }),
      async run(actor, { applicationId }) {
        const detail = await review.detail(actor, applicationId);
        const evaluation = detail.evaluation;
        return {
          note: detail.note,
          status: detail.status,
          score: evaluation?.finalScore ?? null,
          summary: evaluation?.summary ?? null,
          profileSummary: detail.document?.profileSummary ?? null,
          criteria: detail.results.map((r) => ({ name: r.name, kind: r.kind, weight: r.weight, level: r.finalLevel, adjustedByHr: r.finalLevel !== r.aiLevel, reason: r.reason, evidence: r.evidence })),
          strengths: detail.explanation.strengths.map((r) => r.name),
          weaknesses: detail.explanation.weaknesses.map((r) => r.name),
          unmet: detail.explanation.unmet.map((r) => r.name),
        };
      },
    }),
  ];
}
