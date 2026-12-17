// Hỏi Trợ lý AI bằng mô hình thật đang bật ở AIE, dưới vai một số người dùng: node scripts/try-agt.ts [--keep] [--reindex]
// In câu trả lời, công cụ đã gọi, trích dẫn và thời gian. Mặc định xóa hội thoại thử sau khi chạy.
import 'dotenv/config';
import { eq, inArray } from 'drizzle-orm';
import { createContainer } from '../src/container.ts';
import { db, openDb } from '../src/shared/db.ts';
import { loadSettings } from '../src/shared/settings.ts';
import { loadActor } from '../src/modules/core/services/access.ts';
import * as accounts from '../src/modules/core/models/account.repo.ts';
import { agtConversations, agtDocumentIndex, agtToolCalls } from '../src/modules/agt/models/schema.ts';

// Lỗi HTTP của dịch vụ mô hình in kèm nội dung để biết vì sao (adapter không ghi nội dung lỗi).
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const response = await realFetch(input, init);
  if (!response.ok) console.log(`   ! HTTP ${response.status}: ${(await response.clone().text()).slice(0, 600)}`);
  return response;
};

// Mỗi phần tử là một hội thoại; các câu trong cùng hội thoại hỏi nối tiếp để thử giữ ngữ cảnh.
const SCRIPT: { user: number; who: string; turns: string[] }[] = [
  // Phép 14 ngày và số dư sau khi bù (14 cấp, 1 đang giữ); phép chuyển năm dùng đến 31/03.
  { user: 8, who: 'Nhân viên Nguyễn Minh Anh', turns: ['Một năm tôi được bao nhiêu ngày phép, hiện tôi còn bao nhiêu?', 'Phép chuyển sang năm sau dùng đến khi nào?'] },
  // Ca mới: đến trước 09:30 không tính muộn; về trước 17:25 là về sớm. Điều chỉnh chấm công trong 2 ngày.
  { user: 8, who: 'Nhân viên Nguyễn Minh Anh', turns: ['Tôi đến lúc 9 giờ 15 thì có bị tính đi muộn không?', 'Quên chấm công thì phải gửi yêu cầu trong bao lâu?'] },
  // OT bổ sung trong 1 ngày; tối thiểu 30 phút, làm tròn 15 phút.
  { user: 8, who: 'Nhân viên Nguyễn Minh Anh', turns: ['Tối qua tôi làm thêm khẩn cấp không kịp xin trước, giờ phải làm sao?', 'Làm thêm 40 phút thì được tính bao nhiêu?'] },
  // Tên công ty, giám đốc, kênh giao tiếp sau khi điền chỗ trống.
  { user: 8, who: 'Nhân viên Nguyễn Minh Anh', turns: ['Ai ký ban hành quy định công ty? Mã nguồn được lưu ở đâu?'] },
  { user: 6, who: 'HR Lê Thu Hà', turns: ['Nhân viên nghỉ không lương tối đa được bao nhiêu ngày?'] },
];

await openDb(process.env.DATABASE_URL!);
await loadSettings();
const container = createContainer();
await container.modules.aie.services.models.checkVector();
const { chat, knowledge } = container.modules.agt.services;
const models = await container.modules.aie.api.usableModels();
if (models.problem === null) {
  // Tách lại văn bản bằng cách tách đoạn hiện tại rồi mới hỏi, như việc định kỳ làm trên server.
  if (process.argv.includes('--reindex')) await db().delete(agtDocumentIndex);
  await knowledge.sync(models.embedding);
  console.log(await knowledge.status());
}
// Gói miễn phí của Gemini cho 15 lượt gọi mỗi phút; mỗi câu hỏi tốn 2–4 lượt.
const PAUSE_MS = Number(process.env.PAUSE_MS ?? 25_000);
const created: number[] = [];

for (const { user, who, turns } of SCRIPT) {
  const actor = await loadActor((await accounts.findUser(user))!);
  console.log(`\n=== ${who}`);
  let conversationId: number | null = null;
  for (const text of turns) {
    if (created.length) await new Promise((r) => setTimeout(r, PAUSE_MS));
    console.log(`\n> ${text}`);
    const started = Date.now();
    try {
      const result = await chat.send(actor, { conversationId, text });
      conversationId = result.conversationId;
      if (!created.includes(conversationId)) created.push(conversationId);
      const calls = await db().select().from(agtToolCalls).where(eq(agtToolCalls.messageId, result.reply.id));
      for (const c of calls) console.log(`   [${c.status}] ${c.tool} ${JSON.stringify(c.input)}${c.error ? ` — ${c.error}` : ''}`);
      console.log(result.reply.content.split('\n').map((l) => `   ${l}`).join('\n'));
      for (const c of result.reply.data?.citations ?? []) console.log(`   ↳ [${c.n}] ${c.title} — ${c.section}`);
      for (const p of result.reply.data?.proposals ?? []) console.log(`   ▣ ${p.card.title}: ${p.card.fields.map((f) => `${f.label}=${f.value}`).join('; ')}`);
      console.log(`   (${((Date.now() - started) / 1000).toFixed(1)}s, ${result.reply.inputTokens} vào / ${result.reply.outputTokens} ra)`);
    } catch (error) {
      console.log(`   LỖI: ${(error as Error).message}`);
    }
  }
}

if (!process.argv.includes('--keep') && created.length) {
  await db().delete(agtToolCalls).where(inArray(agtToolCalls.conversationId, created));
  await db().delete(agtConversations).where(inArray(agtConversations.id, created));
}
process.exit(0);
