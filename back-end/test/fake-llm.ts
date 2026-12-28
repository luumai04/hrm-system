import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';

interface Decision {
  level: string;
  evidence: string[];
  reason?: string;
  requiredMonths?: number | null;
  relevantExperience?: number[];
  adjacentExperience?: number[];
}

interface ChatBody {
  messages: { role: string; content: string }[];
  response_format: { type: string };
}

// AGT: mỗi bước kịch bản là một lần mô hình trả lời: gọi công cụ hoặc trả lời bằng chữ.
export type AgentStep = { tools: { name: string; args: Record<string, unknown> }[] } | { content: string };
interface AgentBody {
  messages: { role: string; content: string | null; tool_call_id?: string; tool_calls?: { extra_content?: unknown }[] }[];
  tools?: { function: { name: string } }[];
}

const DIMENSIONS = 16;

// Vector theo từ: đoạn có nhiều từ chung với tiêu chí thì gần tiêu chí hơn, đủ để kiểm tra bước tìm kiếm.
function wordVector(text: string) {
  const vector = new Array<number>(DIMENSIONS).fill(0.01);
  for (const word of text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean)) {
    vector[[...word].reduce((sum, ch) => sum + ch.codePointAt(0)!, 0) % DIMENSIONS] += 1;
  }
  return vector;
}

// Máy chủ giả lập chuẩn OpenAI: kiểm thử cả đường gọi HTTP thật mà không cần mô hình.
export async function startFakeLlm() {
  const state = {
    requests: [] as { path: string; system: string; user: string; format: string }[],
    profile: {
      fullName: 'Nguyen Van An',
      email: 'an.nguyen@example.com',
      phone: '0912 345 678',
      education: [],
      experience: [{ company: 'Sao Viet', title: 'Backend', fromYear: 2020, fromMonth: 1, toYear: 2022, toMonth: 12, isCurrent: false, description: 'API Node.js', skills: ['Node.js'] }],
      skills: ['Node.js', 'PostgreSQL'],
      certificates: [],
      languages: [],
    } as Record<string, unknown>,
    decisions: {} as Record<string, Decision>,
    suggestion: [] as Record<string, unknown>[],
    // Tiêu chí mô hình trả khi được yêu cầu bổ sung cho dòng JD bị bỏ sót.
    supplement: [] as Record<string, unknown>[],
    // Các mức mô hình viết lại cho tiêu chí cứng nhắc.
    revision: [] as Record<string, unknown>[],
    // Bản JD HR nhận khi bấm Làm rõ JD của nhu cầu.
    clarified: { description: '', requirements: '', benefits: '', issues: [] as string[] },
    summary: 'Ứng viên phù hợp với phần lớn tiêu chí.',
    profileSummary: 'Kỹ sư backend 3 năm kinh nghiệm Node.js, PostgreSQL.',
    interviewSummary: 'Hai người phỏng vấn đánh giá cao kỹ năng Node.js, còn khác nhau về tiếng Anh.',
    questions: (name: string): { question: string; expected: string }[] => [{ question: `Hãy kể một dự án bạn dùng ${name}.`, expected: 'Vai trò, quy mô, kết quả' }],
    failNext: 0,
    // Lỗi một lần ở lượt gọi chấm đầu tiên có lời nhắc khớp điều kiện, để kiểm tra thử lại giữa chừng.
    failWhen: null as ((user: string) => boolean) | null,
    failStatus: 500,
    delayMs: 0,
    rejectJsonSchema: false,
    badJsonNext: 0,
    // Kịch bản cho trợ lý; hết kịch bản thì trả lời "Xong.".
    agentSteps: [] as (AgentStep | ((body: AgentBody) => AgentStep))[],
    agentRequests: [] as { tools: string[]; messages: AgentBody['messages'] }[],
  };

  let callCount = 0;
  // Kịch bản ghi câu trích cho dễ đọc; mô hình thật trả số dòng nên ở đây đổi câu trích ra số dòng của CV trong lời nhắc.
  // Câu không có trong CV thành số dòng không tồn tại, để kiểm tra code loại bằng chứng bịa.
  function withLines({ evidence, ...decision }: Decision, user: string) {
    const lines = [...user.matchAll(/^\[(\d+)\] (.*)$/gm)].map((m) => ({ n: Number(m[1]), text: m[2].toLowerCase() }));
    return { ...decision, evidenceLines: evidence.map((quote) => lines.find((l) => l.text.includes(quote.toLowerCase()))?.n ?? 9999) };
  }
  function agentReply(body: AgentBody) {
    state.agentRequests.push({ tools: (body.tools ?? []).map((t) => t.function.name), messages: body.messages });
    const next = state.agentSteps.shift() ?? { content: 'Xong.' };
    const step = typeof next === 'function' ? next(body) : next;
    const message = 'content' in step
      ? { content: step.content }
      : { content: null, tool_calls: step.tools.map((t) => ({ id: `call_${(callCount += 1)}`, type: 'function', function: { name: t.name, arguments: JSON.stringify(t.args) }, extra_content: { google: { thought_signature: `sig_${callCount}` } } })) };
    return { choices: [{ message }], usage: { prompt_tokens: 100, completion_tokens: 20 } };
  }

  // Chấm một hoặc nhiều tiêu chí, trả theo số thứ tự (chốt 15/12/2026).
  function numberedCriteria(user: string) {
    const names = [...user.matchAll(/^(\d+)\. Tên: (.+?) \|/gm)].map((m) => m[2]);
    return names.map((name, i) => ({ number: i + 1, reason: 'Theo nội dung CV.', requiredMonths: null, relevantExperience: [], adjacentExperience: [], listItems: [], quantity: null, tools: [], ...withLines(state.decisions[name] ?? { level: 'MEETS', evidence: ['Node.js'] }, user) }));
  }
  // Như Gemini (25/12/2026): chép tên kèm nhóm "Học vấn (Trình độ)", nên code không được khớp tiêu chí theo tên.
  const quickCriteria = (user: string) => numberedCriteria(user).map((d) => ({ ...d, name: `Tiêu chí ${d.number} (nhóm)` }));

  function chatReply(body: ChatBody) {
    const system = body.messages[0].content;
    const user = body.messages[1].content;
    state.requests.push({ path: 'chat', system, user, format: body.response_format.type });
    if (system.includes('câu hỏi phỏng vấn xác minh')) {
      const names = [...user.matchAll(/^\d+\. Tên: (.+?) \|/gm)].map((m) => m[1]);
      return { questions: names.flatMap((name) => state.questions(name).map((q) => ({ criterionName: name, ...q }))) };
    }
    if (system.includes('làm rõ mô tả công việc')) return state.clarified;
    if (system.includes('chấm nhanh CV')) return { criteria: quickCriteria(user) };
    if (system.includes('tổng hợp nhận xét phỏng vấn')) return { summary: state.interviewSummary };
    if (system.includes('trích xuất')) return { ...state.profile, summary: state.profileSummary };
    if (system.includes('phân tích mô tả công việc')) return { keywords: ['api'], technologies: ['Node.js'], domains: ['phần mềm'] };
    if (system.includes('viết lại mức của các tiêu chí')) return { criteria: state.revision };
    if (system.includes('bổ sung tiêu chí')) return { criteria: state.supplement };
    if (system.includes('lập bộ tiêu chí')) return { criteria: state.suggestion };
    if (system.includes('tóm tắt')) return { summary: state.summary };
    if (system.includes('Trả về JSON')) return { ok: true };
    // Chấm thường: một lượt một hoặc vài tiêu chí, trả theo số thứ tự (chốt 15/12/2026).
    const names = [...user.matchAll(/^(\d+)\. Tên: (.+?) \|/gm)].map((m) => m[2]);
    return { criteria: names.map((name, i) => ({ number: i + 1, reason: 'Theo nội dung CV.', requiredMonths: null, relevantExperience: [], adjacentExperience: [], listItems: [], quantity: null, tools: [], ...withLines(state.decisions[name] ?? { level: 'MEETS', evidence: ['Node.js'] }, user) })) };
  }

  async function handle(req: IncomingMessage, res: ServerResponse) {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    const send = (status: number, payload: unknown) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(payload));
    };
    if (state.delayMs) await sleep(state.delayMs);
    if (state.failNext > 0) {
      state.failNext -= 1;
      return send(state.failStatus, { error: { message: 'lỗi giả lập' } });
    }
    if (req.url?.endsWith('/embeddings')) {
      state.requests.push({ path: 'embeddings', system: '', user: (body.input as string[]).join('\n'), format: '' });
      return send(200, { data: (body.input as string[]).map((text, index) => ({ index, embedding: wordVector(text) })) });
    }
    // Trợ lý (AGT) gọi không có response_format.
    // Như Gemini 3: lượt gọi công cụ gửi lại thiếu thought_signature thì trả 400.
    if (!body.response_format && (body.messages as AgentBody['messages']).some((m) => m.tool_calls?.some((t) => !t.extra_content))) {
      return send(400, { error: { message: 'Function call is missing a thought_signature' } });
    }
    if (!body.response_format) return send(200, agentReply(body));
    if (state.failWhen?.(body.messages[1].content)) {
      state.failWhen = null;
      return send(state.failStatus, { error: { message: 'lỗi giả lập' } });
    }
    if (state.rejectJsonSchema && body.response_format.type === 'json_schema') return send(400, { error: { message: 'response_format không hỗ trợ' } });
    if (state.badJsonNext > 0) {
      state.badJsonNext -= 1;
      return send(200, { choices: [{ message: { content: '{"sai": true}' } }] });
    }
    return send(200, { choices: [{ message: { content: JSON.stringify(chatReply(body)) } }] });
  }

  const server = createServer((req, res) => void handle(req, res));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    state,
    baseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`,
    close: () => new Promise((resolve) => server.close(resolve)),
    reset() {
      Object.assign(state, { requests: [], summary: 'Ứng viên phù hợp với phần lớn tiêu chí.', profileSummary: 'Kỹ sư backend 3 năm kinh nghiệm Node.js, PostgreSQL.', failNext: 0, failWhen: null, delayMs: 0, rejectJsonSchema: false, badJsonNext: 0, agentSteps: [], agentRequests: [] });
    },
  };
}

// PDF tối giản có lớp chữ ASCII; mỗi phần tử của pages là một trang.
export function makePdf(pages: string[][]) {
  const objects = ['<</Type/Catalog/Pages 2 0 R>>', `<</Type/Pages/Count ${pages.length}/Kids[${pages.map((_, i) => `${4 + i * 2} 0 R`).join(' ')}]>>`, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>'];
  for (const [i, lines] of pages.entries()) {
    const stream = `BT /F1 11 Tf 14 TL 50 760 Td ${lines.map((line) => `(${line.replace(/[()\\]/g, '\\$&')}) Tj T*`).join(' ')} ET`;
    objects.push(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Resources<</Font<</F1 3 0 R>>>>/Contents ${5 + i * 2} 0 R>>`);
    objects.push(`<</Length ${stream.length}>>\nstream\n${stream}\nendstream`);
  }
  return Buffer.from(`%PDF-1.4\n${objects.map((body, i) => `${i + 1} 0 obj\n${body}\nendobj`).join('\n')}\ntrailer\n<</Root 1 0 R/Size ${objects.length + 1}>>\n%%EOF\n`, 'latin1');
}
