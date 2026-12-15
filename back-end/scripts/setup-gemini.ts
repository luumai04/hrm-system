// Cấu hình AIE dùng Gemini qua endpoint chuẩn OpenAI. Khóa lấy từ GEMINI_API_KEY trong .env.
// Chạy: node scripts/setup-gemini.ts [tên LLM] [tên embedding]
import 'dotenv/config';
import { openDb } from '../src/shared/db.ts';
import { loadSettings, saveSetting } from '../src/shared/settings.ts';
import { SYSTEM } from '../src/shared/actor.ts';
import { createModelService } from '../src/modules/aie/services/ai-model.service.ts';
import * as repo from '../src/modules/aie/models/aie.repo.ts';

const BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/openai';
const [llmName = 'gemini-3.5-flash-lite', embeddingName = 'gemini-embedding-001'] = process.argv.slice(2);
const apiKey = process.env.GEMINI_API_KEY?.trim();
if (!apiKey) throw new Error('Chưa có GEMINI_API_KEY trong back-end/.env');

await openDb(process.env.DATABASE_URL!);
await loadSettings();
await saveSetting('aie.allow_external', true);

const models = createModelService();
console.log('pgvector:', await models.checkVector());

for (const [kind, name] of [['LLM', llmName], ['EMBEDDING', embeddingName]] as const) {
  const existing = (await repo.listModels()).find((m) => m.kind === kind && m.name === name && m.baseUrl === BASE_URL);
  const model = existing ? await models.update(SYSTEM, existing.id, { name, baseUrl: BASE_URL, apiKey }) : await models.create(SYSTEM, { kind, name, baseUrl: BASE_URL, apiKey });
  const tested = await models.test(model.id);
  console.log(`${kind} ${name}: ${tested.status}${tested.statusNote ? ` (${tested.statusNote})` : ''}`);
  if (tested.status === 'READY') await models.activate(SYSTEM, model.id);
}

const state = await models.usable();
console.log(state.problem ? `Chưa dùng được: ${state.problem}` : 'AIE sẵn sàng.');
process.exit(0);
