import { Router } from 'express';
import { can, requireLogin } from '../core/index.ts';
import type { ChatController } from './controllers/chat.controller.ts';
import type { LogController } from './controllers/log.controller.ts';

// Mỗi dòng: URL, quyền, hàm của controller. Quyền từng công cụ kiểm tra trong chat.service.
export function createAgtRoutes(c: { chat: ChatController; log: LogController }) {
  const router = Router();
  router.use('/agt', requireLogin);
  router.get('/agt', can('agt.chat'), c.chat.state);
  router.post('/agt/messages', can('agt.chat'), c.chat.send);
  router.get('/agt/conversations/:id', can('agt.chat'), c.chat.detail);
  router.delete('/agt/conversations/:id', can('agt.chat'), c.chat.remove);
  router.post('/agt/tool-calls/:id/confirm', can('agt.chat'), c.chat.confirm);
  router.post('/agt/tool-calls/:id/cancel', can('agt.chat'), c.chat.cancel);
  router.get('/agt/log', can('agt.log'), c.log.list);
  router.get('/agt/documents', can('core.document', 'create'), c.log.documents);
  return router;
}
