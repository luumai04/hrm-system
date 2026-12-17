import { controller } from '../../../shared/http.ts';
import type { createRequestCenterService } from '../services/request-center.service.ts';

export type RequestCenterController = ReturnType<typeof createRequestCenterController>;

export function createRequestCenterController({ requestCenter }: { requestCenter: ReturnType<typeof createRequestCenterService> }) {
  return controller({
    async list(req, res) {
      res.json(await requestCenter.list(req.user));
    },
  });
}
