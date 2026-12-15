import { addDays, today } from '../../../shared/clock.ts';
import { controller, dateStr, pageOf, parse, queryOf } from '../../../shared/http.ts';
import type { ToolCallStatus } from '../models/policy.ts';
import type { KnowledgeService } from '../services/knowledge.service.ts';
import type { LogService } from '../services/log.service.ts';

// Admin xem nhật ký trợ lý; HR xem văn bản nào trợ lý đã đọc được.
export function createLogController({ log, knowledge }: { log: LogService; knowledge: KnowledgeService }) {
  return controller({
    async list(req, res) {
      const q = queryOf(req);
      const { limit, offset } = pageOf(q, 50);
      res.json(
        await log.list({
          from: parse(dateStr, q.from ?? addDays(today(), -6)),
          to: parse(dateStr, q.to ?? today()),
          status: (q.status || undefined) as ToolCallStatus | undefined,
          tool: q.tool || undefined,
          limit,
          offset,
        }),
      );
    },
    async documents(_req, res) {
      res.json(await knowledge.status());
    },
  });
}

export type LogController = ReturnType<typeof createLogController>;
