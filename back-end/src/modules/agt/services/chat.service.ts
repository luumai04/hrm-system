import { z } from 'zod';
import { t } from '../../../shared/i18n/index.ts';
import type { AgentTool, ConfirmCard } from '../../../shared/agent-tool.ts';
import { chatJson, chatWithTools, ModelError, type ChatMessage, type ToolCallRequest, type ToolSpec } from '../../../shared/adapters/llm.ts';
import type { Actor } from '../../../shared/actor.ts';
import { addMinutes, nowStr, today } from '../../../shared/clock.ts';
import { AppError, fail, forbidden, notFound } from '../../../shared/errors.ts';
import { parse } from '../../../shared/http.ts';
import { setting } from '../../../shared/settings.ts';
import { has } from '../../core/index.ts';
import * as repo from '../models/agt.repo.ts';
import { CARD_MINUTES, citedOnly, HISTORY_MESSAGES, MAX_TOOL_ROUNDS, midSentence, SUMMARIZE_AFTER, titleOf, toolCallMachine, toolResultText, type Citation, type Proposal, type ToolCallStatus } from '../models/policy.ts';
import type { AgtConversation, AgtToolCall } from '../models/schema.ts';
import type { KnowledgeService } from './knowledge.service.ts';
import { FINISH_PROMPT, PROMPT_VERSION, SEARCH_TOOL, SUMMARY_PROMPT, summaryData, systemPrompt, toolData } from './prompts.ts';

type Usable = { problem: string; llm?: undefined; embedding?: undefined } | { problem: null; llm: Endpoint; embedding: Endpoint };
type Endpoint = { baseUrl: string; name: string; apiKey: string | null };

interface Deps {
  tools: AgentTool[];
  knowledge: KnowledgeService;
  usableModels: () => Promise<Usable>;
  companyName: () => Promise<string>;
}

// Những gì phát sinh trong một lượt trả lời: đoạn nội quy đã tìm, lượt gọi công cụ, thẻ xác nhận.
interface Turn {
  actor: Actor;
  conversationId: number;
  embedding: Endpoint;
  citations: Citation[];
  callIds: number[];
  proposals: Proposal[];
}

const searchInput = z.object({ query: z.string().trim().min(1, 'Thiếu nội dung cần tìm.').max(300) });
const MODEL_DOWN = 'Trợ lý đang không kết nối được mô hình AI. Bạn thử lại sau ít phút, nếu vẫn lỗi hãy báo System Admin.';
const NO_ANSWER = 'Mình chưa tìm ra câu trả lời. Bạn hỏi cụ thể hơn giúp mình nhé (ví dụ nói rõ ngày, tên người hoặc mã đơn).';
const toolSpec = (item: AgentTool): ToolSpec => ({
  name: item.name,
  description: item.kind === 'WRITE' ? `${item.description} Chỉ tạo thẻ xác nhận, chưa gửi.` : item.description,
  parameters: z.toJSONSchema(item.input, { io: 'input', unrepresentable: 'any' }),
});
const SEARCH_SPEC: ToolSpec = {
  name: SEARCH_TOOL,
  description: 'Tìm đoạn liên quan trong nội quy, quy chế, quy định, chính sách đang áp dụng của công ty (mục Tài liệu). Trả các đoạn đánh số [n] để trích dẫn.',
  parameters: z.toJSONSchema(searchInput, { io: 'input' }),
};

export type ChatService = ReturnType<typeof createChatService>;

// AGT-01, AGT-02, AGT-03. Mỗi lượt gọi công cụ kiểm tra quyền chức năng của người đang chat, rồi gọi đúng hàm
// nghiệp vụ của module với chính người đó, nên phạm vi dữ liệu và mọi BR giống hệt thao tác trên màn hình.
export function createChatService({ tools, knowledge, usableModels, companyName }: Deps) {
  const byName = new Map(tools.map((item) => [item.name, item]));
  const signal = () => AbortSignal.timeout(setting<number>('aie.timeout_seconds') * 1000);

  async function models() {
    const state = await usableModels();
    if (state.problem !== null) fail('VALIDATION', t('Trợ lý AI chưa dùng được: {problem} Hãy báo System Admin.', { problem: t(state.problem) }));
    return state;
  }

  async function own(actor: Actor, conversationId: number) {
    const conversation = (await repo.findConversation(conversationId)) ?? notFound('Hội thoại');
    if (conversation.userId !== actor.id) forbidden();
    return conversation;
  }

  // Tóm tắt (nếu có) cộng các tin gần nhất, để giữ ngữ cảnh mà không vượt giới hạn token (bảng 52, 53).
  async function history(conversation: AgtConversation, beforeId: number): Promise<ChatMessage[]> {
    const rows = (await repo.unsummarized(conversation.id, conversation.summarizedUntil)).filter((m) => m.id < beforeId && !m.data?.error).slice(-HISTORY_MESSAGES);
    const recent: ChatMessage[] = rows.map((m) => (m.role === 'USER' ? { role: 'user', content: m.content } : { role: 'assistant', content: m.content }));
    return conversation.summary ? [{ role: 'user', content: summaryData(conversation.summary) }, ...recent] : recent;
  }

  async function record(turn: Turn, call: Pick<AgtToolCall, 'tool' | 'kind' | 'functionKey' | 'action' | 'status'> & Partial<AgtToolCall>, input: unknown) {
    const row = await repo.insertToolCall({
      ...call,
      conversationId: turn.conversationId,
      userId: turn.actor.id!,
      input: (input && typeof input === 'object' ? input : {}) as Record<string, unknown>,
      scope: turn.actor.perms[call.functionKey]?.scope ?? null,
    });
    turn.callIds.push(row.id);
    return row;
  }

  async function searchDocuments(turn: Turn, args: unknown) {
    const base = { tool: SEARCH_TOOL, kind: 'READ', functionKey: 'agt.chat', action: 'view' } as const;
    const { query } = parse(searchInput, args);
    const found = await knowledge.search(query, turn.embedding, turn.citations.length);
    turn.citations.push(...found);
    await record(turn, { ...base, status: 'DONE' }, args);
    if (!found.length) return 'Không tìm thấy đoạn nào trong tài liệu công ty đang áp dụng.';
    return toolResultText(found.map((c) => ({ ref: `[${c.n}]`, document: `${c.title} (phiên bản ${c.version})`, section: c.section, text: c.text })));
  }

  // Trả nội dung gửi lại cho mô hình. Lỗi nghiệp vụ không làm hỏng lượt trả lời: mô hình đọc lỗi và giải thích cho người dùng.
  async function runTool(turn: Turn, call: ToolCallRequest): Promise<string> {
    let args: unknown;
    try {
      args = JSON.parse(call.arguments || '{}');
    } catch {
      return 'Lỗi: tham số không phải JSON hợp lệ.';
    }
    if (call.name === SEARCH_TOOL) {
      return searchDocuments(turn, args).catch((error: Error) => {
        if (error instanceof AppError) return `Lỗi: ${error.message}`;
        throw error;
      });
    }
    const tool = byName.get(call.name);
    if (!tool) return `Lỗi: không có công cụ ${call.name}.`;
    const base = { tool: tool.name, kind: tool.kind, functionKey: tool.fn, action: tool.action };
    if (!has(turn.actor, tool.fn, tool.action)) {
      await record(turn, { ...base, status: 'DENIED', error: 'Không có quyền chức năng' }, args);
      return 'Không có quyền.';
    }
    try {
      const input = parse(tool.input, args);
      if (tool.kind === 'READ') {
        const data = await tool.run(turn.actor, input);
        await record(turn, { ...base, status: 'DONE' }, args);
        return toolResultText(data);
      }
      const card = await tool.confirm!(turn.actor, input);
      const row = await record(turn, { ...base, status: 'PROPOSED', expiresAt: addMinutes(nowStr(), CARD_MINUTES) }, args);
      turn.proposals.push({ toolCallId: row.id, card });
      return 'Đã hiện thẻ xác nhận cho người dùng. Đơn CHƯA được gửi; chỉ gửi khi người dùng bấm Xác nhận.';
    } catch (error) {
      if (!(error instanceof AppError)) throw error;
      // CORE mục 9.1: ngoài phạm vi thì trả "Không có quyền", không trả một phần.
      const denied = error.code === 'FORBIDDEN';
      await record(turn, { ...base, status: denied ? 'DENIED' : 'FAILED', error: error.message }, args);
      return denied ? 'Không có quyền.' : `Lỗi: ${t(error.message)}`;
    }
  }

  const proposalText = (cards: ConfirmCard[]) =>
    t('Mình đã chuẩn bị {requests}. Bạn kiểm tra thông tin bên dưới rồi bấm Xác nhận để gửi, hoặc Hủy nếu chưa đúng.', { requests: cards.map((c) => midSentence(c.title)).join(', ') });

  async function summarize(conversation: AgtConversation, llm: Endpoint) {
    const rows = await repo.unsummarized(conversation.id, conversation.summarizedUntil);
    if (rows.length <= SUMMARIZE_AFTER) return;
    const older = rows.slice(0, rows.length - HISTORY_MESSAGES);
    const transcript = older.map((m) => `${m.role === 'USER' ? 'Người dùng' : 'Trợ lý'}: ${m.content}`).join('\n');
    const user = conversation.summary ? `Tóm tắt trước đó: ${conversation.summary}\n\n${transcript}` : transcript;
    const { summary } = await chatJson(llm, { system: SUMMARY_PROMPT, user }, z.object({ summary: z.string() }), signal());
    await repo.updateConversation(conversation.id, { summary, summarizedUntil: older.at(-1)!.id });
  }

  async function send(actor: Actor, input: { conversationId?: number | null; text: string }) {
    const { llm, embedding } = await models();
    const conversation = input.conversationId ? await own(actor, input.conversationId) : await repo.insertConversation(actor.id!, titleOf(input.text));
    const question = await repo.insertMessage({ conversationId: conversation.id, role: 'USER', content: input.text });
    const messages: ChatMessage[] = [
      { role: 'system', content: systemPrompt(await companyName(), today(), { name: actor.name, roles: actor.roles, hasEmployee: Boolean(actor.employeeId), language: actor.language }) },
      ...(await history(conversation, question.id)),
      { role: 'user', content: input.text },
    ];
    // Thứ tự cố định theo tên: người cùng quyền gửi cùng một danh sách công cụ, dịch vụ AI cache được.
    const specs = [SEARCH_SPEC, ...tools.filter((item) => has(actor, item.fn, item.action)).map(toolSpec)].sort((a, b) => a.name.localeCompare(b.name));
    const turn: Turn = { actor, conversationId: conversation.id, embedding, citations: [], callIds: [], proposals: [] };
    const usage = { input: 0, output: 0 };
    let answer: string | null = null;
    let modelDown = false;

    try {
      // Vòng cuối không đưa công cụ để mô hình buộc phải trả lời bằng những gì đã có.
      for (let round = 0; round < MAX_TOOL_ROUNDS && answer === null; round += 1) {
        const last = round === MAX_TOOL_ROUNDS - 1;
        if (last) messages.push({ role: 'user', content: FINISH_PROMPT });
        const reply = await chatWithTools(llm, messages, last ? [] : specs, signal());
        usage.input += reply.usage.input;
        usage.output += reply.usage.output;
        if (!reply.toolCalls.length) {
          answer = reply.content ?? t(NO_ANSWER);
          break;
        }
        messages.push(reply.assistant);
        for (const call of reply.toolCalls) {
          const result = await runTool(turn, call);
          messages.push({ role: 'tool', tool_call_id: call.id, content: toolData(call.name, result) });
          await repo.insertMessage({ conversationId: conversation.id, role: 'TOOL', content: `${call.name}: ${result}`.slice(0, 4000) });
        }
        // Có thẻ xác nhận thì dừng ở đây, câu trả lời cố định để mô hình không thể nói nhầm là đã gửi.
        if (turn.proposals.length) answer = proposalText(turn.proposals.map((p) => p.card));
      }
    } catch (error) {
      if (!(error instanceof ModelError)) throw error;
      // Người dùng chỉ thấy câu báo thử lại; lý do thật in ra để Admin xem log server.
      console.error(`Trợ lý AI lỗi gọi mô hình (${error.type}):`, error.message);
      modelDown = true;
      answer = t(MODEL_DOWN);
    }

    const content = answer ?? t(NO_ANSWER);
    const reply = await repo.insertMessage({
      conversationId: conversation.id,
      role: 'ASSISTANT',
      content,
      data: { citations: citedOnly(content, turn.citations), proposals: turn.proposals, ...(modelDown ? { error: true } : {}) },
      llmModel: llm.name,
      promptVersion: PROMPT_VERSION,
      inputTokens: usage.input,
      outputTokens: usage.output,
    });
    await repo.attachToolCalls(turn.callIds, reply.id);
    await repo.updateConversation(conversation.id, { lastMessageAt: nowStr() });
    if (!modelDown) await summarize(conversation, llm).catch((error: Error) => console.error('Tóm tắt hội thoại lỗi:', error.message));
    return { conversationId: conversation.id, question, reply, toolCalls: await repo.proposalsOf(conversation.id) };
  }

  async function proposalOf(actor: Actor, toolCallId: number) {
    const call = (await repo.findToolCall(toolCallId)) ?? notFound('Thẻ xác nhận');
    if (call.userId !== actor.id || call.kind !== 'WRITE') forbidden();
    if (call.status === 'PROPOSED' && call.expiresAt! < nowStr()) {
      await repo.decideProposed(call.id, { status: toolCallMachine.next(call.status, 'expire'), decidedAt: nowStr() });
      fail('VALIDATION', t('Thẻ xác nhận đã hết hạn sau {CARD_MINUTES} phút. Hãy nhờ trợ lý tạo lại.', { CARD_MINUTES }));
    }
    return call;
  }

  async function decide(call: AgtToolCall, action: 'confirm' | 'cancel') {
    const [claimed] = await repo.decideProposed(call.id, { status: toolCallMachine.next(call.status, action), decidedAt: nowStr() });
    // Lần bấm khác đã xử lý trước: đọc trạng thái mới để báo đúng lỗi chuyển trạng thái.
    if (!claimed) toolCallMachine.next((await repo.findToolCall(call.id))!.status, action);
  }

  async function reply(conversationId: number, content: string) {
    const message = await repo.insertMessage({ conversationId, role: 'ASSISTANT', content });
    await repo.updateConversation(conversationId, { lastMessageAt: nowStr() });
    return message;
  }

  // AGT-02: chỉ gửi khi người dùng bấm Xác nhận; mọi BR của chức năng gốc được kiểm tra lại lúc này.
  async function confirm(actor: Actor, toolCallId: number) {
    const call = await proposalOf(actor, toolCallId);
    await decide(call, 'confirm');
    const tool = byName.get(call.tool)!;
    const source = call.messageId ? await repo.findMessage(call.messageId) : undefined;
    const title = source?.data?.proposals?.find((p) => p.toolCallId === call.id)?.card.title ?? t('Yêu cầu');
    let status: ToolCallStatus;
    let content: string;
    try {
      if (!has(actor, tool.fn, tool.action)) forbidden();
      const { ref } = (await tool.run(actor, parse(tool.input, call.input))) as { ref: string };
      status = toolCallMachine.next('CONFIRMED', 'finish');
      await repo.updateToolCall(call.id, { status, resultRef: ref });
      content = t('Đã gửi {request} {ref}. Bạn theo dõi trạng thái ở mục Đơn từ.', { request: midSentence(title), ref });
    } catch (error) {
      if (!(error instanceof AppError)) throw error;
      status = toolCallMachine.next('CONFIRMED', error.code === 'FORBIDDEN' ? 'deny' : 'fail');
      await repo.updateToolCall(call.id, { status, error: error.message });
      content = t('Chưa gửi được {request}: {error}', { request: midSentence(title), error: t(error.message) });
    }
    const message = call.conversationId ? await reply(call.conversationId, content) : null;
    return { toolCall: await repo.findToolCall(call.id), message };
  }

  async function cancel(actor: Actor, toolCallId: number) {
    const call = await proposalOf(actor, toolCallId);
    await decide(call, 'cancel');
    return repo.findToolCall(call.id);
  }

  async function detail(actor: Actor, conversationId: number) {
    const conversation = await own(actor, conversationId);
    await repo.expireProposed(nowStr());
    return {
      id: conversation.id,
      title: conversation.title,
      messages: await repo.visibleMessages(conversation.id),
      toolCalls: await repo.proposalsOf(conversation.id),
    };
  }

  async function remove(actor: Actor, conversationId: number) {
    await own(actor, conversationId);
    await repo.deleteConversation(conversationId);
  }

  // Trang trợ lý mở lên biết ngay có dùng được không, thay vì để người dùng gõ xong mới báo lỗi.
  async function state(actor: Actor) {
    const { problem } = await usableModels();
    return { problem: problem && t(problem), conversations: await repo.listConversations(actor.id!) };
  }

  return { state, send, detail, confirm, cancel, remove };
}
