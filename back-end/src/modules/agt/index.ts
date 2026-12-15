import type { AgentTool } from '../../shared/agent-tool.ts';
import { nowStr } from '../../shared/clock.ts';
import type { Job } from '../../shared/scheduler.ts';
import { defineSettings, setting } from '../../shared/settings.ts';
import type { CoreApi } from '../core/index.ts';
import { createChatController } from './controllers/chat.controller.ts';
import { createLogController } from './controllers/log.controller.ts';
import { createAgtRoutes } from './routes.ts';
import { createChatService } from './services/chat.service.ts';
import { createKnowledgeService } from './services/knowledge.service.ts';
import { createLogService } from './services/log.service.ts';

const SYNC_MINUTES = 15;

defineSettings('agt', [
  { key: 'agt.retention_days', label: 'Thời hạn lưu hội thoại và nhật ký trợ lý', type: 'number', min: 7, max: 365, default: 90, unit: 'ngày' },
]);

interface Deps {
  core: CoreApi;
  usableModels: Parameters<typeof createChatService>[0]['usableModels'];
  // Tool do từng module cung cấp (mục 9 của tài liệu module).
  tools: AgentTool[];
}

// Module tầng trên cùng: không có nghiệp vụ riêng ngoài hội thoại; mọi tra cứu và tạo đơn đi qua tool của module khác.
export function createAgtModule({ core, usableModels, tools }: Deps) {
  const knowledge = createKnowledgeService({ core });
  const chat = createChatService({ tools, knowledge, usableModels, companyName: core.companyName });
  const log = createLogService();

  const jobs: Job[] = [
    { name: 'agt.cleanup', run: () => log.cleanup(setting<number>('agt.retention_days'), nowStr()) },
    // Văn bản mới đăng hoặc phiên bản mới tới ngày hiệu lực được tách đoạn trước khi có người hỏi.
    {
      name: 'agt.documents',
      everyMinutes: SYNC_MINUTES,
      async run() {
        const state = await usableModels();
        if (state.problem === null) await knowledge.sync(state.embedding);
      },
    },
  ];

  return {
    router: createAgtRoutes({ chat: createChatController({ chat }), log: createLogController({ log, knowledge }) }),
    jobs,
    services: { chat, knowledge, log },
  };
}
