import { z } from 'zod';
import { addDays, today } from '../../../shared/clock.ts';
import { controller, dateStr, id, idParam, optionalText, parse, queryOf, reason } from '../../../shared/http.ts';
import type { InterviewService } from '../services/interview.service.ts';
import type { ScorecardService } from '../services/scorecard.service.ts';

const suggestSchema = z.object({
  interviewerIds: z.array(id).min(1, 'Chọn ít nhất 1 người phỏng vấn.'),
  durationMinutes: z.coerce.number().int().min(15, 'Thời lượng từ 15 đến 480 phút.').max(480, 'Thời lượng từ 15 đến 480 phút.'),
  from: dateStr,
  to: dateStr,
});
const interviewSchema = z.object({
  name: z.string().trim().min(1, 'Vui lòng nhập tên vòng.').max(100),
  startAt: z.string().regex(/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/, 'Thời gian không hợp lệ.').transform((v) => `${v.replace('T', ' ').slice(0, 16)}:00`),
  durationMinutes: z.coerce.number().int().min(15, 'Thời lượng từ 15 đến 480 phút.').max(480, 'Thời lượng từ 15 đến 480 phút.'),
  mode: z.enum(['ONSITE', 'ONLINE']),
  location: optionalText(255),
  link: optionalText(500),
  interviewerIds: z.array(id),
  force: z.boolean().default(false),
});
const resultSchema = z.object({ result: z.enum(['PASS', 'FAIL', 'CONSIDER']), note: optionalText(2000), force: z.boolean().default(false), forceReason: optionalText(1000) });
const scorecardSchema = z.object({
  comment: optionalText(2000),
  recommendation: z.enum(['PASS', 'FAIL', 'CONSIDER']).nullish().transform((v) => v ?? null),
  items: z.array(z.object({ id, score: z.coerce.number().int().min(1).max(5).nullish().transform((v) => v ?? null), unrated: z.boolean().default(false), note: optionalText(1000) })),
  questions: z
    .array(
      z.object({
        id: id.nullish().transform((v) => v ?? null),
        section: z.enum(['GENERAL', 'SPECIFIC']),
        criterionName: optionalText(100),
        question: z.string().trim().min(1, 'Vui lòng nhập câu hỏi.').max(1000),
        expected: optionalText(1000),
        answer: optionalText(2000),
      }),
    )
    .max(50, 'Phiếu có tối đa 50 câu hỏi.')
    .optional(),
  submit: z.boolean().default(false),
});

// Lịch phỏng vấn, kết quả, phiếu đánh giá của interviewer.
export function createInterviewController({ interviews, scorecards }: { interviews: InterviewService; scorecards: ScorecardService }) {
  return controller({
    async evaluations(req, res) {
      res.json(await scorecards.summary(req.user, idParam(req)));
    },
    async create(req, res) {
      res.status(201).json(await interviews.create(req.user, idParam(req), parse(interviewSchema, req.body)));
    },
    async interviewers(_req, res) {
      res.json(await interviews.interviewers());
    },
    // REC-04: gợi ý khung giờ cả nhóm interviewer cùng rảnh để HR chọn.
    async suggest(req, res) {
      const q = queryOf(req);
      res.json(await interviews.suggest(parse(suggestSchema, { ...q, interviewerIds: (q.interviewerIds ?? '').split(',').filter(Boolean) })));
    },
    async list(req, res) {
      const q = queryOf(req);
      res.json(await interviews.list(req.user, q.from || today(), q.to || addDays(today(), 14)));
    },
    async update(req, res) {
      res.json(await interviews.update(req.user, idParam(req), parse(interviewSchema, req.body)));
    },
    async cancel(req, res) {
      await interviews.cancel(req.user, idParam(req), parse(z.object({ reason }), req.body).reason);
      res.json({ ok: true });
    },
    async recordResult(req, res) {
      res.json(await interviews.recordResult(req.user, idParam(req), parse(resultSchema, req.body)));
    },
    async markNoShow(req, res) {
      res.json(await interviews.markNoShow(req.user, idParam(req)));
    },

    async assignScorecards(req, res) {
      res.json(await scorecards.assignScorecards(req.user, idParam(req)));
    },
    async myScorecard(req, res) {
      res.json(await scorecards.myScorecard(req.user, idParam(req)));
    },
    async saveScorecard(req, res) {
      res.json(await scorecards.saveScorecard(req.user, idParam(req), parse(scorecardSchema, req.body)));
    },
    async reopenScorecard(req, res) {
      await scorecards.reopenScorecard(req.user, idParam(req), parse(z.object({ reason }), req.body).reason);
      res.json({ ok: true });
    },
  });
}

export type InterviewController = ReturnType<typeof createInterviewController>;
