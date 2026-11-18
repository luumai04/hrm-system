import { z } from 'zod';
import { controller, id, idParam, parse } from '../../../shared/http.ts';
import type { QuestionService } from '../services/question.service.ts';

const textSchema = z.object({
  question: z.string().trim().min(1, 'Vui lòng nhập câu hỏi.').max(300, 'Câu hỏi tối đa 300 ký tự.'),
  expected: z.string().trim().max(500, 'Ý cần nghe tối đa 500 ký tự.').nullable().optional().transform((v) => v || null),
});
const roundSchema = z.object({ interviewId: id });
const manualSchema = textSchema.extend({ interviewId: id, criterionName: z.string().min(1, 'Hãy chọn tiêu chí.') });

// AIE-03: câu hỏi phỏng vấn riêng cho từng hồ sơ.
export function createQuestionController({ questions }: { questions: QuestionService }) {
  return controller({
    async list(req, res) {
      res.json(await questions.list(req.user, idParam(req)));
    },
    async suggest(req, res) {
      res.json(await questions.suggest(req.user, idParam(req)));
    },
    async addManual(req, res) {
      res.status(201).json(await questions.addManual(req.user, idParam(req), parse(manualSchema, req.body)));
    },
    async selectAll(req, res) {
      res.json(await questions.selectAll(req.user, idParam(req), parse(roundSchema, req.body).interviewId));
    },
    async update(req, res) {
      res.json(await questions.update(req.user, idParam(req), parse(textSchema, req.body)));
    },
    async select(req, res) {
      res.json(await questions.select(req.user, idParam(req), parse(roundSchema, req.body).interviewId));
    },
    async discard(req, res) {
      res.json(await questions.discard(req.user, idParam(req)));
    },
  });
}

export type QuestionController = ReturnType<typeof createQuestionController>;
