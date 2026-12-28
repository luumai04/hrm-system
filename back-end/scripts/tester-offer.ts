// Luồng Tester phần 4a: hồ sơ Đạt vòng phỏng vấn sang Đề nghị, HR soạn thư mời nhận việc, Trưởng phòng KTCL duyệt
// (quy trình mặc định của offer), HR gửi. Link trả lời ghi ra docs/luong-tester/offer-links.json để ứng viên mở trên giao diện.
// Hồ sơ Không đạt thì Loại và gửi email từ chối. Chạy: node scripts/tester-offer.ts <jobId>
import { writeFileSync } from 'node:fs';
import { log, signIn } from './tester-api.ts';
import { PLAN } from './tester-plan.ts';

const jobId = Number(process.argv[2]);
const hr = await signIn('ha.le@future.vn');
const head = await signIn('nam.doan@future.vn');
const board = await hr.get<{ applications: { id: number; fullName: string; stage: string }[] }>(`/rec/jobs/${jobId}/pipeline`);
const links: { applicationId: number; fullName: string; link: string }[] = [];

for (const app of board.applications.filter((a) => a.stage === 'INTERVIEW')) {
  const plan = PLAN[app.fullName];
  if (plan?.result !== 'PASS') {
    await hr.post(`/rec/applications/${app.id}/conclude`, { stage: 'REJECTED', reason: 'Không đạt phỏng vấn', note: plan?.note ?? null });
    const letter = await hr.get<{ subject: string; body: string }>(`/rec/applications/${app.id}/rejection/preview`);
    await hr.post(`/rec/applications/${app.id}/rejection`, { subject: letter.subject, body: letter.body });
    log(`Loại ${app.fullName} sau phỏng vấn (${plan?.result}), đã gửi email từ chối`);
    continue;
  }
  await hr.post(`/rec/applications/${app.id}/move`, { to: 'OFFER' });
  const offer = plan.offer!;
  const input = { startDate: '2027-01-04', contractType: 'PROBATION', workplace: 'Văn phòng Future, Hà Nội', deadline: '2026-12-31', salary: offer.salary, probationSalary: Math.round((offer.salary * 0.85) / 100_000) * 100_000, note: offer.note ?? null };
  const letter = await hr.post<{ subject: string; body: string }>(`/rec/applications/${app.id}/offers/preview`, input);
  const row = await hr.post<{ id: number }>(`/rec/applications/${app.id}/offers`, { ...input, subject: letter.subject, body: letter.body });
  log(`${app.fullName}: HR gửi duyệt thư mời #${row.id}, lương ${input.salary.toLocaleString('vi-VN')}, thử việc ${input.probationSalary.toLocaleString('vi-VN')}`);
  await head.post(`/rec/offers/${row.id}/approve`, {});
  log('  Trưởng phòng KTCL đã duyệt');
  const sent = await hr.post<{ link?: string }>(`/rec/offers/${row.id}/send`);
  links.push({ applicationId: app.id, fullName: app.fullName, link: sent.link! });
  log(`  HR đã gửi, link: ${sent.link}`);
}
writeFileSync('../docs/luong-tester/offer-links.json', JSON.stringify(links, null, 2));
