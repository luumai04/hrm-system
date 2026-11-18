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
  constructor(type: string, message: string) {
    super(message);
    this.type = type;
  }
}

async function post(model: ModelEndpoint, path: string, body: unknown, signal: AbortSignal) {
  const url = `${model.baseUrl.replace(/\/+$/, '')}${path}`;
  const headers = { 'Content-Type': 'application/json', ...(model.apiKey ? { Authorization: `Bearer ${model.apiKey}` } : {}) };
  const response = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body), signal }).catch((error: Error) => {
    if (error.name === 'TimeoutError' || error.name === 'AbortError') throw new ModelError('TIMEOUT', 'Dịch vụ mô hình quá thời gian');
    throw new ModelError('CONNECTION', 'Không kết nối được dịch vụ mô hình');
  });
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
