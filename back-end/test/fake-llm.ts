import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';

interface Decision {
  level: string;
  evidence: string[];
  reason?: string;
  requiredMonths?: number | null;
  relevantExperience?: number[];
}

interface ChatBody {
  messages: { role: string; content: string }[];
  response_format: { type: string };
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
    summary: 'Ứng viên phù hợp với phần lớn tiêu chí.',
    profileSummary: 'Kỹ sư backend 3 năm kinh nghiệm Node.js, PostgreSQL.',
    interviewSummary: 'Hai người phỏng vấn đánh giá cao kỹ năng Node.js, còn khác nhau về tiếng Anh.',
    questions: (name: string): { question: string; expected: string }[] => [{ question: `Hãy kể một dự án bạn dùng ${name}.`, expected: 'Vai trò, quy mô, kết quả' }],
    failNext: 0,
    failStatus: 500,
    delayMs: 0,
    rejectJsonSchema: false,
    badJsonNext: 0,
  };

  // Chấm nhanh dùng chung bảng quyết định theo tên tiêu chí với chấm thường.
  function quickCriteria(user: string) {
    const names = [...user.matchAll(/^- (.+) \(/gm)].map((m) => m[1]);
    return names.map((name) => ({ name, reason: 'Theo nội dung CV.', requiredMonths: null, relevantExperience: [], ...(state.decisions[name] ?? { level: 'MEETS', evidence: ['Node.js'] }) }));
  }

  function chatReply(body: ChatBody) {
    const system = body.messages[0].content;
    const user = body.messages[1].content;
    state.requests.push({ path: 'chat', system, user, format: body.response_format.type });
    if (system.includes('tóm tắt hồ sơ ứng viên')) return { summary: state.profileSummary };
    if (system.includes('câu hỏi phỏng vấn xác minh')) {
      const names = [...user.matchAll(/^\d+\. Tên: (.+?) \|/gm)].map((m) => m[1]);
      return { questions: names.flatMap((name) => state.questions(name).map((q) => ({ criterionName: name, ...q }))) };
    }
    if (system.includes('chấm nhanh CV')) return { criteria: quickCriteria(user) };
    if (system.includes('tổng hợp nhận xét phỏng vấn')) return { summary: state.interviewSummary };
    if (system.includes('trích xuất')) return state.profile;
    if (system.includes('phân tích mô tả công việc')) return { keywords: ['api'], technologies: ['Node.js'], domains: ['phần mềm'] };
    if (system.includes('lập bộ tiêu chí')) return { criteria: state.suggestion };
    if (system.includes('tóm tắt')) return { summary: state.summary };
    if (system.includes('Trả về JSON')) return { ok: true };
    const name = /Tiêu chí: (.+)/.exec(user)![1];
    return { reason: 'Theo nội dung CV.', requiredMonths: null, relevantExperience: [], ...(state.decisions[name] ?? { level: 'MEETS', evidence: ['Node.js'] }) };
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
      Object.assign(state, { requests: [], summary: 'Ứng viên phù hợp với phần lớn tiêu chí.', failNext: 0, delayMs: 0, rejectJsonSchema: false, badJsonNext: 0 });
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
