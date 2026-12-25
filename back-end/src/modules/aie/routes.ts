import { Router } from 'express';
import { can, requireLogin } from '../core/index.ts';
import type { AiModelController } from './controllers/ai-model.controller.ts';
import type { InterviewSummaryController } from './controllers/interview-summary.controller.ts';
import type { QuestionController } from './controllers/question.controller.ts';
import type { TalentController } from './controllers/talent.controller.ts';
import type { ReviewController } from './controllers/review.controller.ts';

export interface AieControllers {
  review: ReviewController;
  model: AiModelController;
  question: QuestionController;
  summary: InterviewSummaryController;
  talent: TalentController;
}

// Mỗi dòng: URL, quyền, hàm của controller.
export function createAieRoutes(c: AieControllers) {
  const router = Router();
  // Trước đây thiếu dòng này: gọi /api/aie khi chưa đăng nhập ra lỗi 500 thay vì 401.
  router.use('/aie', requireLogin);

  router.get('/aie/jobs/:id/ranking', can('aie.result'), c.review.ranking);
  router.get('/aie/jobs/:id/ranking/export', can('aie.result'), c.review.exportRanking);
  router.post('/aie/jobs/:id/run', can('aie.result', 'update'), c.review.runJob);
  router.post('/aie/jobs/:id/suggest-criteria', can('aie.result', 'update'), c.review.suggestCriteria);
  router.get('/aie/quality', can('aie.result'), c.review.quality);
  router.get('/aie/applications/:id', can('aie.result'), c.review.detail);
  router.post('/aie/applications/:id/run', can('aie.result', 'update'), c.review.runApplication);
  router.put('/aie/results/:id', can('aie.result', 'update'), c.review.adjust);
  router.post('/aie/evaluations/:id/confirm', can('aie.result', 'update'), c.review.confirm);
  router.post('/aie/evaluations/:id/reopen', can('aie.result', 'update'), c.review.reopen);

  // AIE-03.
  router.get('/aie/applications/:id/questions', can('aie.result'), c.question.list);
  router.post('/aie/applications/:id/questions/suggest', can('aie.result', 'update'), c.question.suggest);
  router.post('/aie/applications/:id/questions/select-all', can('aie.result', 'update'), c.question.selectAll);
  router.post('/aie/applications/:id/questions', can('aie.result', 'update'), c.question.addManual);
  router.put('/aie/questions/:id', can('aie.result', 'update'), c.question.update);
  router.post('/aie/questions/:id/select', can('aie.result', 'update'), c.question.select);
  router.post('/aie/questions/:id/discard', can('aie.result', 'update'), c.question.discard);
  // AIE-05.
  router.get('/aie/applications/:id/interview-summary', can('aie.result'), c.summary.get);
  router.post('/aie/applications/:id/interview-summary', can('aie.result', 'update'), c.summary.generate);
  // AIE-04.
  router.get('/aie/jobs/:id/talent', can('aie.result'), c.talent.list);
  router.post('/aie/jobs/:id/talent/search', can('aie.result', 'update'), c.talent.search);
  router.post('/aie/talent/:id/add', can('aie.result', 'update'), c.talent.add);
  router.post('/aie/talent/:id/dismiss', can('aie.result', 'update'), c.talent.dismiss);

  router.get('/aie/models', can('aie.model'), c.model.list);
  router.post('/aie/models', can('aie.model', 'update'), c.model.create);
  router.put('/aie/models/:id', can('aie.model', 'update'), c.model.update);
  router.post('/aie/models/:id/test', can('aie.model', 'update'), c.model.test);
  router.post('/aie/models/:id/activate', can('aie.model', 'update'), c.model.activate);
  router.delete('/aie/models/:id', can('aie.model', 'update'), c.model.remove);
  router.get('/aie/ops', can('aie.model'), c.model.ops);

  return router;
}
