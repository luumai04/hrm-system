// Luồng Tester phần 3b: đến giờ từng vòng thì người phỏng vấn (Trưởng phòng KTCL, HR) chấm và nộp phiếu, HR cho AI tổng hợp
// các phiếu (AIE-05), Trưởng phòng chốt kết quả vòng. Kết quả theo bảng PLAN (giả định cho dữ liệu mẫu, bám theo CV).
// Chạy: node scripts/tester-interview.ts <jobId>
import { log, signIn } from './tester-api.ts';

type Result = 'PASS' | 'CONSIDER' | 'FAIL';
// shift: cộng vào điểm suy từ mức AI (Vượt 5, Đạt 4, Một phần 3, Không đạt 2, Không đủ thông tin 3); boost: theo tên tiêu chí.
type Plan = { result: Result; shift?: number; boost?: Record<string, number>; head: string; hr: string; note: string };
import { PLAN } from './tester-plan.ts';

const jobId = Number(process.argv[2]);
const LEVEL_SCORE: Record<string, number> = { EXCEEDS: 5, MEETS: 4, PARTIAL: 3, NOT_MET: 2, UNKNOWN: 3 };
const NOTE: Record<number, string> = {
  5: 'Trả lời sâu, nêu ví dụ cụ thể từ dự án đã làm và giải thích được vì sao chọn cách đó.',
  4: 'Trả lời đúng và có ví dụ thực tế, còn thiếu vài chi tiết khi hỏi sâu.',
  3: 'Nắm ý chính nhưng ví dụ chung chung, cần gợi ý thêm mới trả lời đủ.',
  2: 'Chỉ biết ở mức lý thuyết, chưa đưa được ví dụ đã làm.',
  1: 'Không trả lời được câu hỏi của tiêu chí này.',
};
const clamp = (n: number) => Math.max(1, Math.min(5, Math.round(n)));

const hr = await signIn('ha.le@future.vn');
const people = { head: await signIn('nam.doan@future.vn'), hr: await signIn('trang.vo@future.vn') };
const board = await hr.get<{ applications: { id: number; fullName: string; stage: string }[] }>(`/rec/jobs/${jobId}/pipeline`);

for (const app of board.applications.filter((a) => a.stage === 'INTERVIEW').toSorted((a, b) => Object.keys(PLAN).indexOf(a.fullName) - Object.keys(PLAN).indexOf(b.fullName))) {
  const plan = PLAN[app.fullName] as Plan | undefined;
  if (!plan) throw new Error(`Chưa có kết quả dự kiến cho ${app.fullName} trong scripts/tester-plan.ts`);
  const day = new Date().toLocaleDateString('sv-SE');
  const interview = (await hr.get<{ id: number; applicationId: number; startAt: string; status: string }[]>(`/rec/interviews?from=${day}&to=${day}`)).find((i) => i.applicationId === app.id && i.status === 'SCHEDULED');
  if (!interview) continue;
  const wait = new Date(interview.startAt.replace(' ', 'T')).getTime() - Date.now();
  if (wait > 0) {
    log(`Chờ đến ${interview.startAt.slice(11, 16)} để phỏng vấn ${app.fullName}`);
    await new Promise((r) => setTimeout(r, wait + 5_000));
  }
  const levels = (await hr.get<{ results: { name: string; finalLevel: string }[] }>(`/aie/applications/${app.id}`)).results;
  for (const who of ['head', 'hr'] as const) {
    const api = people[who];
    const card = await api.get<{ items: { id: number; criterionName: string }[]; questions: { id: number; section: 'GENERAL' | 'SPECIFIC'; criterionName: string | null; question: string; expected: string | null }[] }>(`/rec/interviews/${interview.id}/scorecard`);
    const items = card.items.map((item, i) => {
      const level = levels.find((l) => l.name === item.criterionName)?.finalLevel ?? 'UNKNOWN';
      const boost = Object.entries(plan.boost ?? {}).find(([k]) => item.criterionName.includes(k))?.[1] ?? 0;
      // Hai người chấm lệch nhau một chút cho giống thật: HR chấm kỹ năng mềm, Trưởng phòng chấm chuyên môn.
      const jitter = who === 'hr' && i % 3 === 1 ? -1 : 0;
      const score = clamp(LEVEL_SCORE[level] + (plan.shift ?? 0) + boost + jitter);
      return { id: item.id, score, unrated: false, note: NOTE[score] };
    });
    const questions = card.questions.map((q) => ({ ...q, answer: q.section === 'SPECIFIC' ? 'Ứng viên trả lời trực tiếp, ghi nhận trong điểm của tiêu chí tương ứng.' : null }));
    await api.put(`/rec/interviews/${interview.id}/scorecard`, { comment: plan[who], recommendation: plan.result, items, questions, submit: true });
  }
  // AIE-05: AI tổng hợp các phiếu đã nộp cho HR và Trưởng phòng đọc trước khi chốt.
  try {
    await hr.post(`/aie/applications/${app.id}/interview-summary`);
  } catch (e) {
    log(`  không tổng hợp được phiếu bằng AI: ${(e as Error).message}`);
  }
  await people.head.post(`/rec/interviews/${interview.id}/result`, { result: plan.result, note: plan.note });
  log(`${app.fullName}: đã nộp 2 phiếu, Trưởng phòng chốt ${plan.result}`);
}
