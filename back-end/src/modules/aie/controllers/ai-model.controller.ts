import { z } from 'zod';
import { controller, idParam, optionalText, parse } from '../../../shared/http.ts';
import type { ModelService } from '../services/ai-model.service.ts';

const connectionSchema = z.object({
  name: z.string().trim().min(1, 'Vui lòng nhập tên mô hình.').max(200),
  baseUrl: z.url({ protocol: /^https?$/, error: 'Địa chỉ dịch vụ phải bắt đầu bằng http:// hoặc https://.' }).max(500),
  apiKey: optionalText(500),
});
const modelSchema = connectionSchema.extend({ kind: z.enum(['LLM', 'EMBEDDING']) });

// Kết nối mô hình AI (LLM, embedding) và tình trạng hàng đợi đánh giá.
export function createAiModelController({ models }: { models: ModelService }) {
  return controller({
    async list(_req, res) {
      res.json(await models.list());
    },
    async create(req, res) {
      res.status(201).json(await models.create(req.user, parse(modelSchema, req.body)));
    },
    async update(req, res) {
      res.json(await models.update(req.user, idParam(req), parse(connectionSchema, req.body)));
    },
    async test(req, res) {
      res.json(await models.test(idParam(req)));
    },
    async activate(req, res) {
      res.json(await models.activate(req.user, idParam(req)));
    },
    async remove(req, res) {
      await models.remove(req.user, idParam(req));
      res.status(204).end();
    },
    async ops(_req, res) {
      res.json(await models.ops());
    },
  });
}

export type AiModelController = ReturnType<typeof createAiModelController>;
