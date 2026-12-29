import type { Actor } from '../../../shared/actor.ts';
import { audit } from '../../../shared/audit.ts';
import { addMinutes, dmy, nowStr } from '../../../shared/clock.ts';
import { fail, notFound } from '../../../shared/errors.ts';
import { language, t, type Language } from '../../../shared/i18n/index.ts';
import { runInLanguage } from '../../../shared/language.ts';
import type { Notifier } from '../../../shared/notifier.ts';
import { setting } from '../../../shared/settings.ts';
import type { CoreApi } from '../../core/index.ts';
import { buildIcs, fillTemplate } from '../models/policy.ts';
import * as repo from '../models/rec.repo.ts';

export interface Letter {
  subject: string;
  body: string;
  language?: Language;
}

export async function applicationOf(id: number) {
  const application = (await repo.findApplicationView(id)) ?? notFound('Hồ sơ');
  const job = (await repo.findJob(application.jobId))!;
  return { application, job };
}

// Biến có ở mọi mẫu thư gửi ứng viên.
export const letterVars = async (core: CoreApi, actor: Actor, candidate: string, jobTitle: string) => ({ ung_vien: candidate, vi_tri: jobTitle, cong_ty: await core.companyName(), nguoi_gui: actor.name });

// Chốt 29/12/2026: mỗi thư có ngôn ngữ do HR chọn, mẫu tiếng Anh là bộ tham số riêng có đuôi _en.
// Giá trị điền vào mẫu cũng theo ngôn ngữ của thư, nên dựng trong runInLanguage.
export const fillLetter = (kind: 'invite' | 'offer' | 'reject', of: Language, vars: () => Record<string, string>) =>
  runInLanguage(of, () => {
    const text = (part: 'subject' | 'body') => fillTemplate(setting<string>(`rec.${kind}_${part}${of === 'en' ? '_en' : ''}`), vars());
    return { subject: text('subject'), body: text('body') };
  });

// Bản tiếng Anh viết chữ tháng, vì 03/12 dễ bị đọc thành ngày 12 tháng 3.
export const letterDate = (date: string) =>
  language() === 'en' ? new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : dmy(date);

export type LetterService = ReturnType<typeof createLetterService>;

// Thư HR xem, sửa rồi bấm gửi mà không cần duyệt: thư mời phỏng vấn kèm lịch .ics và email từ chối.
export function createLetterService({ core, notifier }: { core: CoreApi; notifier: Notifier }) {
  async function inviteContext(actor: Actor, interviewId: number) {
    const interview = (await repo.findInterview(interviewId)) ?? notFound('Vòng phỏng vấn');
    if (interview.status !== 'SCHEDULED') fail('VALIDATION', 'Chỉ gửi thư mời cho vòng đã lên lịch.');
    if (interview.startAt <= nowStr()) fail('VALIDATION', 'Vòng phỏng vấn đã qua giờ bắt đầu.');
    const { application, job } = await applicationOf(interview.applicationId);
    if (!application.email) fail('VALIDATION', 'Ứng viên chưa có email.');
    const place = interview.mode === 'ONLINE' ? (interview.link ?? '') : (interview.location ?? '');
    const common = await letterVars(core, actor, application.fullName, job.title);
    const vars = () => ({
      ...common,
      vong: t('vòng {round} ({name})', { round: interview.round, name: interview.name }),
      thoi_gian: t('{time} ngày {date}, khoảng {minutes} phút', { time: interview.startAt.slice(11, 16), date: letterDate(interview.startAt.slice(0, 10)), minutes: interview.durationMinutes }),
      hinh_thuc: interview.mode === 'ONLINE' ? 'Online' : t('Trực tiếp'),
      dia_diem: place,
    });
    return { interview, application, job, place, vars };
  }

  async function previewInvite(actor: Actor, interviewId: number, of: Language = 'vi') {
    const { application, vars } = await inviteContext(actor, interviewId);
    return { to: application.email, ...fillLetter('invite', of, vars) };
  }

  async function sendInvite(actor: Actor, interviewId: number, letter: Letter) {
    const { interview, application, job, place } = await inviteContext(actor, interviewId);
    const of = letter.language ?? 'vi';
    const company = await core.companyName();
    const ics = buildIcs({
      uid: `rec-interview-${interview.id}@hrm`,
      startAt: interview.startAt,
      endAt: addMinutes(interview.startAt, interview.durationMinutes),
      summary: runInLanguage(of, () => t('Phỏng vấn {title} - {company}', { title: job.title, company })),
      location: place,
      description: letter.body,
      stamp: nowStr(),
    });
    await notifier.email(application.email!, letter.subject, letter.body, [{ filename: of === 'en' ? 'interview.ics' : 'lich-phong-van.ics', content: ics, contentType: 'text/calendar; method=REQUEST; charset=utf-8' }]);
    await repo.updateInterview(interviewId, { invitedAt: nowStr() });
    await audit(actor, 'Gửi thư mời phỏng vấn', 'rec.interview', interviewId, null, { to: application.email, subject: letter.subject });
    // Chưa cấu hình email thì trả lịch .ics để HR tải về gửi tay, giống mật khẩu tạm ở CORE.
    return { mailLive: notifier.mailLive(), ics: notifier.mailLive() ? undefined : ics };
  }

  // Chốt 17/12/2026: HR xem và bấm gửi; mẫu thư không có biến điểm AI.
  async function rejectionContext(actor: Actor, applicationId: number) {
    const { application, job } = await applicationOf(applicationId);
    if (application.stage !== 'REJECTED') fail('VALIDATION', 'Chỉ gửi email từ chối cho hồ sơ Không trúng tuyển.');
    if (!application.email) fail('VALIDATION', 'Ứng viên chưa có email.');
    const vars = await letterVars(core, actor, application.fullName, job.title);
    return { application, vars: () => vars };
  }

  async function previewRejection(actor: Actor, applicationId: number, of: Language = 'vi') {
    const { application, vars } = await rejectionContext(actor, applicationId);
    return { to: application.email, ...fillLetter('reject', of, vars) };
  }

  async function sendRejection(actor: Actor, applicationId: number, letter: Letter) {
    const { application } = await rejectionContext(actor, applicationId);
    await notifier.email(application.email!, letter.subject, letter.body);
    await repo.updateApplication(applicationId, { rejectionEmailedAt: nowStr() });
    await audit(actor, 'Gửi email từ chối', 'rec.candidate', applicationId, null, { to: application.email, subject: letter.subject });
    return { mailLive: notifier.mailLive() };
  }

  return { previewInvite, sendInvite, previewRejection, sendRejection };
}
