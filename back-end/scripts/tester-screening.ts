// Luồng Tester phần 3a (HR): xem bảng xếp hạng AI, xác nhận kết quả AI; hồ sơ từ ngưỡng điểm trở lên sang Phỏng vấn,
// còn lại Loại và gửi email từ chối; AI soạn câu hỏi xác minh (AIE-03), xếp lịch vòng 1 (15 phút nối nhau, sát giờ hiện tại),
// giao phiếu đánh giá và gửi thư mời phỏng vấn.
// Chạy khi server đang bật và đã chấm xong: node scripts/tester-screening.ts <jobId> [ngưỡng=65] [applicationId,... chỉ chạy các hồ sơ này]
import { log, signIn } from './tester-api.ts';

const jobId = Number(process.argv[2]);
const threshold = Number(process.argv[3] ?? 65);
const only = process.argv[4]?.split(',').map(Number);
const HEAD_EMPLOYEE = 81; // Đoàn Tuấn Nam, Trưởng phòng Kiểm thử chất lượng
const HR_INTERVIEWER = 117; // Võ Diệu Trang, HR
const SLOT = 15;

type Row = { applicationId: number; fullName: string; stage: string; status: string | null; score: number | null; matched: number | null; total: number | null; warnings: string[]; needsCheck: boolean };
const hr = await signIn('ha.le@future.vn');
const ranking = (await hr.get<{ rows: Row[] }>(`/aie/jobs/${jobId}/ranking`)).rows.filter((r) => !only || only.includes(r.applicationId));
const notDone = ranking.filter((r) => r.score === null);
if (notDone.length) throw new Error(`Còn ${notDone.length} hồ sơ chưa có điểm AI: ${notDone.map((r) => `${r.fullName} (${r.status})`).join(', ')}`);

console.log(`Bảng xếp hạng AI (${ranking.length} hồ sơ, ngưỡng ${threshold}):`);
for (const r of ranking) console.log(`  ${String(r.score).padStart(5)}  ${r.matched}/${r.total}  ${r.fullName}${r.needsCheck ? '  [Cần xác minh]' : ''}${r.warnings.length ? `  ⚠ ${r.warnings.join('; ')}` : ''}`);

// HR xem từng kết quả rồi xác nhận (Chờ HR xem → Đã xác nhận).
for (const r of ranking) {
  const detail = await hr.get<{ evaluation: { id: number; status: string } | null }>(`/aie/applications/${r.applicationId}`);
  if (detail.evaluation?.status === 'REVIEW') await hr.post(`/aie/evaluations/${detail.evaluation.id}/confirm`);
}
log('HR đã xác nhận kết quả AI của mọi hồ sơ');

const passed = ranking.filter((r) => r.score! >= threshold);
const failed = ranking.filter((r) => r.score! < threshold);
log(`${passed.length} hồ sơ đạt ngưỡng, ${failed.length} hồ sơ dưới ngưỡng`);
if (passed.length < 3) throw new Error(`Chỉ ${passed.length} hồ sơ đạt ngưỡng ${threshold}, ít hơn số cần tuyển (3). Dừng lại để hỏi.`);

for (const r of failed) {
  if (r.stage !== 'NEW') continue;
  await hr.post(`/rec/applications/${r.applicationId}/conclude`, { stage: 'REJECTED', reason: 'Không phù hợp yêu cầu', note: `Sàng lọc CV: điểm AI ${r.score} dưới ngưỡng ${threshold}.` });
  const app = await hr.get<{ email: string | null }>(`/rec/applications/${r.applicationId}`);
  if (app.email) {
    const letter = await hr.get<{ subject: string; body: string }>(`/rec/applications/${r.applicationId}/rejection/preview`);
    await hr.post(`/rec/applications/${r.applicationId}/rejection`, { subject: letter.subject, body: letter.body });
  }
  log(`Loại ${r.fullName} (${r.score})${app.email ? ', đã gửi email từ chối' : ', CV không có email nên không gửi thư'}`);
}

// Vòng 1 bắt đầu từ phút tròn kế tiếp sau 2 phút nữa, mỗi người 15 phút nối nhau.
const start = new Date(Date.now() + 2 * 60_000);
start.setSeconds(0, 0);
const at = (i: number) => {
  const d = new Date(start.getTime() + i * SLOT * 60_000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

let slot = 0;
for (const r of passed) {
  const id = r.applicationId;
  if (r.stage === 'NEW') await hr.post(`/rec/applications/${id}/move`, { to: 'SCREENING' });
  if (r.stage === 'NEW' || r.stage === 'SCREENING') await hr.post(`/rec/applications/${id}/move`, { to: 'INTERVIEW' });
  const interview = await hr.post<{ id: number; startAt: string }>(`/rec/applications/${id}/interviews`, {
    name: 'Vòng 1: Chuyên môn', startAt: at(slot++), durationMinutes: SLOT, mode: 'ONSITE', location: 'Phòng họp tầng 5, Văn phòng Future', interviewerIds: [HEAD_EMPLOYEE, HR_INTERVIEWER],
  });
  // AIE-03: AI soạn câu hỏi xác minh cho các tiêu chí chưa đạt hoặc thiếu dữ liệu; HR chọn tất cả vào vòng này.
  let questions = 0;
  try {
    questions = (await hr.post<unknown[]>(`/aie/applications/${id}/questions/suggest`)).length;
    await hr.post(`/aie/applications/${id}/questions/select-all`, { interviewId: interview.id });
  } catch (e) {
    log(`  ${r.fullName}: không có câu hỏi AI (${(e as Error).message})`);
  }
  await hr.post(`/rec/interviews/${interview.id}/scorecards`);
  const invite = await hr.get<{ subject: string; body: string }>(`/rec/interviews/${interview.id}/invite/preview`);
  await hr.post(`/rec/interviews/${interview.id}/invite`, { subject: invite.subject, body: invite.body });
  log(`${r.fullName} (${r.score}): vòng #${interview.id} lúc ${interview.startAt.slice(11, 16)}, ${questions} câu hỏi AI, đã giao phiếu và gửi thư mời`);
}
