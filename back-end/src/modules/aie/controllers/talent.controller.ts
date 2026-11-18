import { z } from 'zod';
import { controller, idParam, parse } from '../../../shared/http.ts';
import type { TalentService } from '../services/talent.service.ts';

const addSchema = z.object({ consent: z.boolean().optional().default(false) });

// AIE-04: gợi ý ứng viên từ kho hồ sơ cho một vị trí.
export function createTalentController({ talent }: { talent: TalentService }) {
  return controller({
    async search(req, res) {
      res.json(await talent.search(req.user, idParam(req)));
    },
    async list(req, res) {
      res.json(await talent.list(req.user, idParam(req)));
    },
    async add(req, res) {
      res.json(await talent.add(req.user, idParam(req), parse(addSchema, req.body ?? {}).consent));
    },
    async dismiss(req, res) {
      res.json(await talent.dismiss(req.user, idParam(req)));
    },
  });
}

export type TalentController = ReturnType<typeof createTalentController>;
