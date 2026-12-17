import { z } from 'zod';

export interface ModelEndpoint {
  baseUrl: string;
  name: string;
  apiKey: string | null;
}

export interface ChatPrompt {
  system: string;
  user: string;
}

// Ghi loại lỗi cho nhật ký kỹ thuật; không kèm nội dung trả về vì có thể chứa văn bản CV (AIE mục 2.3).
export class ModelError extends Error {
  type: string;
  // Dịch vụ báo quá tải (429, 503) thì nói luôn phải chờ bao lâu mới gửi lại.
  retryAfterMs: number | null;
  constructor(type: string, message: string, retryAfterMs: number | null = null) {
    super(message);
    this.type = type;
    this.retryAfterMs = retryAfterMs;
  }
}

const BUSY_WAIT_MS = 30_000;

// Retry-After theo chuẩn HTTP; Gemini ghi trong nội dung lỗi dạng "retryDelay": "37s".
async function retryAfter(response: Response) {
  const header = Number(response.headers.get('retry-after'));
  if (header > 0) return header * 1000;
  const delay = /"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/.exec(await response.text().catch(() => ''))?.[1];
  return delay ? Math.ceil(Number(delay)) * 1000 : BUSY_WAIT_MS;
}

async function post(model: ModelEndpoint, path: string, body: unknown, signal: AbortSignal) {
  const url = `${model.baseUrl.replace(/\/+$/, '')}${path}`;
  const headers = { 'Content-Type': 'application/json', ...(model.apiKey ? { Authorization: `Bearer ${model.apiKey}` } : {}) };
  const response = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body), signal }).catch((error: Error) => {
    if (error.name === 'TimeoutError' || error.name === 'AbortError') throw new ModelError('TIMEOUT', 'Dịch vụ mô hình quá thời gian');
    throw new ModelError('CONNECTION', 'Không kết nối được dịch vụ mô hình');
  });
  if (response.status === 429 || response.status === 503) throw new ModelError(`HTTP_${response.status}`, 'Dịch vụ mô hình đang quá tải hoặc vượt giới hạn số lượt gọi', await retryAfter(response));
  if (!response.ok) throw new ModelError(`HTTP_${response.status}`, `Dịch vụ mô hình trả lỗi HTTP ${response.status}`);
  return response.json() as Promise<unknown>;
}

const chatReply = z.object({ choices: z.array(z.object({ message: z.object({ content: z.string().nullable() }) })).min(1) });
const embedReply = z.object({ data: z.array(z.object({ embedding: z.array(z.number()), index: z.number().optional() })) });

const stripFence = (content: string) => content.replace(/^\s*```(?:json)?\s*/i, '').replace(/\s*```\s*$/, '');

// Chuẩn OpenAI: Ollama, vLLM và dịch vụ thương mại dùng chung một adapter (AIE mục 9.2). BR-AIE-02: nhiệt độ 0, bắt buộc schema.
export async function chatJson<T extends z.ZodType>(model: ModelEndpoint, prompt: ChatPrompt, schema: T, signal: AbortSignal): Promise<z.output<T>> {
  const jsonSchema = z.toJSONSchema(schema);
  const send = (system: string, responseFormat: unknown) =>
    post(model, '/chat/completions', { model: model.name, temperature: 0, response_format: responseFormat, messages: [{ role: 'system', content: system }, { role: 'user', content: prompt.user }] }, signal);

  // Dịch vụ không hỗ trợ json_schema thì đưa schema vào lời nhắc; kết quả vẫn bị kiểm tra như nhau.
  const raw = await send(prompt.system, { type: 'json_schema', json_schema: { name: 'result', strict: true, schema: jsonSchema } }).catch((error: ModelError) => {
    if (error.type !== 'HTTP_400') throw error;
    return send(`${prompt.system}\nChỉ trả về JSON đúng schema sau, không thêm chữ nào khác:\n${JSON.stringify(jsonSchema)}`, { type: 'json_object' });
  });

  const content = chatReply.safeParse(raw).data?.choices[0].message.content;
  if (!content) throw new ModelError('SCHEMA', 'Mô hình không trả về nội dung');
  let parsed: unknown;
  try {
    parsed = JSON.parse(stripFence(content));
  } catch {
    throw new ModelError('SCHEMA', 'Mô hình trả về JSON không hợp lệ');
  }
  const result = schema.safeParse(parsed);
  if (!result.success) throw new ModelError('SCHEMA', 'Kết quả của mô hình sai schema');
  return result.data;
}

export async function embed(model: ModelEndpoint, input: string[], signal: AbortSignal) {
  const reply = embedReply.safeParse(await post(model, '/embeddings', { model: model.name, input }, signal));
  if (!reply.success || reply.data.data.length !== input.length) throw new ModelError('SCHEMA', 'Dịch vụ embedding trả sai định dạng');
  return [...reply.data.data].sort((a, b) => (a.index ?? 0) - (b.index ?? 0)).map((row) => row.embedding);
}

// AGT: hội thoại có gọi công cụ theo chuẩn OpenAI (tools, tool_calls).
export interface ToolCallRequest {
  id: string;
  name: string;
  arguments: string;
}

// extra_content: dữ liệu riêng của dịch vụ đi kèm lượt gọi công cụ, phải gửi trả nguyên vẹn ở vòng sau.
// Gemini 3 để thought_signature ở đây và trả lỗi 400 nếu thiếu.
type AssistantToolCall = { id: string; type: 'function'; function: { name: string; arguments: string }; extra_content?: unknown };

export type ChatMessage =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content: string | null; tool_calls?: AssistantToolCall[] }
  | { role: 'tool'; tool_call_id: string; content: string };

export interface ToolSpec {
  name: string;
  description: string;
  parameters: unknown;
}

const toolReply = z.object({
  choices: z
    .array(
      z.object({
        message: z.object({
          content: z.string().nullish(),
          tool_calls: z
            .array(
              z.object({
                id: z.string().optional(),
                function: z.object({ name: z.string(), arguments: z.union([z.string(), z.record(z.string(), z.unknown())]).nullish() }),
                extra_content: z.unknown().optional(),
              }),
            )
            .nullish(),
        }),
      }),
    )
    .min(1),
  usage: z.object({ prompt_tokens: z.number().optional(), completion_tokens: z.number().optional() }).nullish(),
});

export async function chatWithTools(model: ModelEndpoint, messages: ChatMessage[], tools: ToolSpec[], signal: AbortSignal) {
  const body = {
    model: model.name,
    temperature: 0.2,
    messages,
    ...(tools.length ? { tools: tools.map((t) => ({ type: 'function', function: t })) } : {}),
  };
  const reply = toolReply.safeParse(await post(model, '/chat/completions', body, signal));
  if (!reply.success) throw new ModelError('SCHEMA', 'Mô hình trả về sai định dạng');
  const { message } = reply.data.choices[0];
  // Ollama có bản trả arguments dạng object thay vì chuỗi JSON.
  const toolCalls: ToolCallRequest[] = (message.tool_calls ?? []).map((call, i) => ({
    id: call.id ?? `call_${i}`,
    name: call.function.name,
    arguments: typeof call.function.arguments === 'string' ? call.function.arguments : JSON.stringify(call.function.arguments ?? {}),
  }));
  const content = message.content?.trim() || null;
  const assistant: ChatMessage = {
    role: 'assistant',
    content,
    tool_calls: toolCalls.map((c, i) => {
      const extra = message.tool_calls![i].extra_content;
      return { id: c.id, type: 'function', function: { name: c.name, arguments: c.arguments }, ...(extra === undefined ? {} : { extra_content: extra }) };
    }),
  };
  return {
    content,
    toolCalls,
    // Tin của mô hình để thêm vào hội thoại trước các kết quả công cụ.
    assistant,
    usage: { input: reply.data.usage?.prompt_tokens ?? 0, output: reply.data.usage?.completion_tokens ?? 0 },
  };
}
