import type { Actor } from '../../../shared/actor.ts';
import { audit } from '../../../shared/audit.ts';
import { addMinutes, dmy, nowStr } from '../../../shared/clock.ts';
import { fail, notFound } from '../../../shared/errors.ts';
import type { Notifier } from '../../../shared/notifier.ts';
import { setting } from '../../../shared/settings.ts';
import type { CoreApi } from '../../core/index.ts';
import { buildIcs, fillTemplate } from '../models/policy.ts';
import * as repo from '../models/rec.repo.ts';

export interface Letter {
  subject: string;
  body: string;
}

export async function applicationOf(id: number) {
  const application = (await repo.findApplicationView(id)) ?? notFound('Hồ sơ');
  const job = (await repo.findJob(application.jobId))!;
  return { application, job };
}

// Biến có ở mọi mẫu thư gửi ứng viên.
export const letterVars = async (core: CoreApi, actor: Actor, candidate: string, jobTitle: string) => ({ ung_vien: candidate, vi_tri: jobTitle, cong_ty: await core.companyName(), nguoi_gui: actor.name });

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
    const vars = {
      ...(await letterVars(core, actor, application.fullName, job.title)),
      vong: `vòng ${interview.round} (${interview.name})`,
      thoi_gian: `${interview.startAt.slice(11, 16)} ngày ${dmy(interview.startAt.slice(0, 10))}, khoảng ${interview.durationMinutes} phút`,
      hinh_thuc: interview.mode === 'ONLINE' ? 'Online' : 'Trực tiếp',
      dia_diem: place,
    };
    return { interview, application, job, place, vars };
  }

  async function previewInvite(actor: Actor, interviewId: number) {
    const { application, vars } = await inviteContext(actor, interviewId);
    return { to: application.email, subject: fillTemplate(setting<string>('rec.invite_subject'), vars), body: fillTemplate(setting<string>('rec.invite_body'), vars) };
  }

  async function sendInvite(actor: Actor, interviewId: number, letter: Letter) {
    const { interview, application, job, place } = await inviteContext(actor, interviewId);
    const ics = buildIcs({
      uid: `rec-interview-${interview.id}@hrm`,
      startAt: interview.startAt,
      endAt: addMinutes(interview.startAt, interview.durationMinutes),
      summary: `Phỏng vấn ${job.title} - ${await core.companyName()}`,
      location: place,
      description: letter.body,
      stamp: nowStr(),
    });
    await notifier.email(application.email!, letter.subject, letter.body, [{ filename: 'lich-phong-van.ics', content: ics, contentType: 'text/calendar; method=REQUEST; charset=utf-8' }]);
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
    return { application, vars: await letterVars(core, actor, application.fullName, job.title) };
  }

  async function previewRejection(actor: Actor, applicationId: number) {
    const { application, vars } = await rejectionContext(actor, applicationId);
    return { to: application.email, subject: fillTemplate(setting<string>('rec.reject_subject'), vars), body: fillTemplate(setting<string>('rec.reject_body'), vars) };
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
