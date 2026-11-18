import { Router } from 'express';
import { can, requireLogin } from '../core/index.ts';
import type { AiModelController } from './controllers/ai-model.controller.ts';
import type { ReviewController } from './controllers/review.controller.ts';

export interface AieControllers {
  review: ReviewController;
  model: AiModelController;
}

// Mỗi dòng: URL, quyền, hàm của controller.
export function createAieRoutes(c: AieControllers) {
  const router = Router();
  // Trước đây thiếu dòng này: gọi /api/aie khi chưa đăng nhập ra lỗi 500 thay vì 401.
  router.use('/aie', requireLogin);

  router.get('/aie/jobs/:id/ranking', can('aie.result'), c.review.ranking);
  router.post('/aie/jobs/:id/run', can('aie.result', 'update'), c.review.runJob);
  router.post('/aie/jobs/:id/suggest-criteria', can('aie.result', 'update'), c.review.suggestCriteria);
  router.get('/aie/compare', can('aie.result'), c.review.compare);
  router.get('/aie/applications/:id', can('aie.result'), c.review.detail);
  router.post('/aie/applications/:id/run', can('aie.result', 'update'), c.review.runApplication);
  router.put('/aie/results/:id', can('aie.result', 'update'), c.review.adjust);
  router.post('/aie/evaluations/:id/confirm', can('aie.result', 'update'), c.review.confirm);
  router.post('/aie/evaluations/:id/reopen', can('aie.result', 'update'), c.review.reopen);

  router.get('/aie/models', can('aie.model'), c.model.list);
  router.post('/aie/models', can('aie.model', 'update'), c.model.create);
  router.put('/aie/models/:id', can('aie.model', 'update'), c.model.update);
  router.post('/aie/models/:id/test', can('aie.model', 'update'), c.model.test);
  router.post('/aie/models/:id/activate', can('aie.model', 'update'), c.model.activate);
  router.get('/aie/ops', can('aie.model'), c.model.ops);

  return router;
}
