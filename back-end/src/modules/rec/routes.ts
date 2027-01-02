import { Router } from 'express';
import { upload } from '../../shared/files.ts';
import { can, requireLogin } from '../core/index.ts';
import { MAX_BULK_CV } from './models/policy.ts';
import type { CandidateController } from './controllers/candidate.controller.ts';
import type { HiringRequestController } from './controllers/hiring-request.controller.ts';
import type { InterviewController } from './controllers/interview.controller.ts';
import type { JobController } from './controllers/job.controller.ts';
import type { OfferController } from './controllers/offer.controller.ts';
import type { PipelineController } from './controllers/pipeline.controller.ts';

export interface RecControllers {
  request: HiringRequestController;
  job: JobController;
  candidate: CandidateController;
  pipeline: PipelineController;
  offer: OfferController;
  interview: InterviewController;
}

// Mỗi dòng: URL, quyền, hàm của controller. Giữ thứ tự khai báo vì Express khớp route theo thứ tự.
export function createRecRoutes(c: RecControllers) {
  const router = Router();
  router.use('/rec', requireLogin);

  router.get('/rec/requests', can('rec.request'), c.request.list);
  router.post('/rec/requests', can('rec.request', 'create'), c.request.create);
  router.get('/rec/requests/:id', can('rec.request'), c.request.detail);
  router.put('/rec/requests/:id', can('rec.request', 'update'), c.request.update);
  router.put('/rec/requests/:id/criteria', can('rec.request', 'update'), c.request.saveCriteria);
  router.post('/rec/requests/:id/clarify-jd', can('rec.request', 'update'), c.request.clarifyJd);
  router.post('/rec/requests/:id/suggest-criteria', can('rec.request', 'update'), c.request.suggestCriteria);
  router.post('/rec/requests/:id/submit', can('rec.request', 'update'), c.request.submit);
  router.post('/rec/requests/:id/return', can('rec.request', 'update'), c.request.giveBack);
  router.post('/rec/requests/:id/confirm', can('rec.request', 'update'), c.request.confirm);
  // Người duyệt do quy trình quyết định (core/approval.ts), không theo quyền chức năng.
  router.post('/rec/requests/:id/approve', c.request.approve);
  router.post('/rec/requests/:id/reject', c.request.reject);
  router.post('/rec/requests/:id/cancel', can('rec.request', 'update'), c.request.cancel);

  router.get('/rec/jobs', can('rec.job'), c.job.list);
  router.post('/rec/jobs', can('rec.job', 'create'), c.job.create);
  router.get('/rec/jobs/:id', can('rec.job'), c.job.detail);
  router.put('/rec/jobs/:id', can('rec.job', 'update'), c.job.update);
  router.post('/rec/jobs/:id/status', can('rec.job', 'update'), c.job.changeStatus);
  router.put('/rec/jobs/:id/criteria', can('rec.criteria', 'update'), c.job.saveCriteria);
  router.post('/rec/jobs/:id/criteria/copy', can('rec.criteria', 'update'), c.job.copyCriteria);
  router.put('/rec/jobs/:id/questions', can('rec.criteria', 'update'), c.job.saveQuestions);
  router.get('/rec/jobs/:id/pipeline', can('rec.pipeline'), c.pipeline.board);

  router.get('/rec/candidates', can('rec.candidate'), c.candidate.search);
  router.post('/rec/jobs/:id/candidates', can('rec.candidate', 'create'), upload.single('cv'), c.candidate.create);
  router.post('/rec/jobs/:id/candidates/existing', can('rec.candidate', 'create'), upload.single('cv'), c.candidate.attach);
  router.post('/rec/jobs/:id/candidates/bulk', can('rec.candidate', 'create'), upload.array('files', MAX_BULK_CV), c.candidate.bulkUpload);
  router.put('/rec/candidates/:id', can('rec.candidate', 'update'), c.candidate.update);

  router.get('/rec/applications/:id', can('rec.candidate'), c.candidate.application);
  router.post('/rec/applications/:id/cv', can('rec.candidate', 'update'), upload.single('cv'), c.candidate.replaceCv);
  router.post('/rec/applications/:id/outcome', can('rec.candidate', 'update'), c.candidate.setOutcome);
  router.post('/rec/applications/:id/confirm', can('rec.candidate', 'update'), c.candidate.confirm);
  router.delete('/rec/applications/:id', can('rec.candidate', 'create'), c.candidate.discard);
  router.post('/rec/applications/:id/move', can('rec.pipeline', 'update'), c.pipeline.move);
  router.post('/rec/applications/:id/conclude', can('rec.pipeline', 'update'), c.pipeline.conclude);
  router.post('/rec/applications/:id/reopen', can('rec.pipeline', 'update'), c.pipeline.reopen);
  router.get('/rec/applications/:id/prefill', can('rec.pipeline', 'update'), c.pipeline.prefill);

  router.get('/rec/interviews/:id/invite/preview', can('rec.interview', 'update'), c.offer.previewInvite);
  router.post('/rec/interviews/:id/invite', can('rec.interview', 'update'), c.offer.sendInvite);
  router.get('/rec/applications/:id/offers', can('rec.pipeline'), c.offer.list);
  router.post('/rec/applications/:id/offers/preview', can('rec.pipeline', 'update'), c.offer.preview);
  router.post('/rec/applications/:id/offers', can('rec.pipeline', 'update'), c.offer.submit);
  router.post('/rec/offers/:id/send', can('rec.pipeline', 'update'), c.offer.send);
  router.post('/rec/offers/:id/cancel', can('rec.pipeline', 'update'), c.offer.cancel);
  // Người duyệt do quy trình quyết định (core/approval.ts), không theo quyền chức năng.
  router.post('/rec/offers/:id/approve', c.offer.approve);
  router.post('/rec/offers/:id/reject', c.offer.reject);
  router.get('/rec/applications/:id/rejection/preview', can('rec.candidate', 'update'), c.offer.previewRejection);
  router.post('/rec/applications/:id/rejection', can('rec.candidate', 'update'), c.offer.sendRejection);
  router.post('/rec/applications/:id/convert', can('rec.pipeline', 'update'), can('core.employee', 'create'), c.pipeline.convert);
  router.get('/rec/applications/:id/evaluations', can('rec.evaluation'), c.interview.evaluations);
  router.post('/rec/applications/:id/interviews', can('rec.interview', 'create'), c.interview.create);

  router.get('/rec/interviewers', can('rec.interview', 'create'), c.interview.interviewers);
  router.get('/rec/report', can('rec.report'), c.pipeline.report);

  router.get('/rec/interviews/suggest', can('rec.interview', 'create'), c.interview.suggest);
  router.get('/rec/interviews', can('rec.interview'), c.interview.list);
  router.put('/rec/interviews/:id', can('rec.interview', 'update'), c.interview.update);
  router.post('/rec/interviews/:id/cancel', can('rec.interview', 'update'), c.interview.cancel);
  router.post('/rec/interviews/:id/result', can('rec.interview'), c.interview.recordResult);
  router.post('/rec/interviews/:id/no-show', can('rec.interview', 'update'), c.interview.markNoShow);
  router.get('/rec/interviews/:id/scorecard', can('rec.evaluation', 'create'), c.interview.myScorecard);
  router.put('/rec/interviews/:id/scorecard', can('rec.evaluation', 'create'), c.interview.saveScorecard);
  router.post('/rec/interviews/:id/scorecards', can('rec.interview', 'update'), c.interview.assignScorecards);
  router.post('/rec/scorecards/:id/reopen', can('rec.evaluation', 'create'), c.interview.reopenScorecard);

  return router;
}

// /api/public: ứng viên trả lời thư mời nhận việc qua link, không đăng nhập (REC-06).
export function createPublicRoutes(offer: OfferController) {
  const router = Router();
  router.get('/offers/:token', offer.publicView);
  router.post('/offers/:token/respond', offer.respond);
  return router;
}
