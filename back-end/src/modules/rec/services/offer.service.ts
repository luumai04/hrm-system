import { createHash, randomBytes } from 'node:crypto';
import { SYSTEM, type Actor } from '../../../shared/actor.ts';
import { audit } from '../../../shared/audit.ts';
import { addMinutes, dmy, nowStr, today } from '../../../shared/clock.ts';
import { tx } from '../../../shared/db.ts';
import { AppError, fail, notFound } from '../../../shared/errors.ts';
import type { Notifier } from '../../../shared/notifier.ts';
import { setting } from '../../../shared/settings.ts';
import type { CoreApi } from '../../core/index.ts';
import type { PipelineService } from './pipeline.service.ts';
import { buildIcs, fillTemplate, OFFER_CONTRACTS, offerMachine, type OfferContract } from '../models/policy.ts';
import * as repo from '../models/rec.repo.ts';
import type { RecOffer } from '../models/schema.ts';

export interface OfferInput {
  startDate: string;
  contractType: OfferContract;
  workplace: string | null;
  deadline: string;
  note: string | null;
}

export interface Letter {
  subject: string;
  body: string;
}

const LINK_VAR = '{link_phan_hoi}';
const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
const linkOf = (token: string) => `${process.env.APP_URL || ''}/ung-vien/offer/${token}`;

export type OfferService = ReturnType<typeof createOfferService>;

// REC-06 (chủ dự án chốt 17/11/2026): HR bấm gửi thư mời phỏng vấn kèm lịch .ics; offer gửi link để ứng viên nhận / từ chối.
// Từ chối thì hồ sơ vẫn ở Đề nghị, HR quyết bước tiếp theo. Offer không có thông tin lương.
export function createOfferService({ core, notifier, pipeline }: { core: CoreApi; notifier: Notifier; pipeline: () => PipelineService }) {
  async function applicationOf(id: number) {
    const application = (await repo.findApplicationView(id)) ?? notFound('Hồ sơ');
    const job = (await repo.findJob(application.jobId))!;
    return { application, job };
  }

  const baseVars = async (actor: Actor, candidate: string, jobTitle: string) => ({ ung_vien: candidate, vi_tri: jobTitle, cong_ty: await core.companyName(), nguoi_gui: actor.name });

  // --- Thư mời phỏng vấn ------------------------------------------------------

  async function inviteContext(actor: Actor, interviewId: number) {
    const interview = (await repo.findInterview(interviewId)) ?? notFound('Vòng phỏng vấn');
    if (interview.status !== 'SCHEDULED') fail('VALIDATION', 'Chỉ gửi thư mời cho vòng đã lên lịch.');
    if (interview.startAt <= nowStr()) fail('VALIDATION', 'Vòng phỏng vấn đã qua giờ bắt đầu.');
    const { application, job } = await applicationOf(interview.applicationId);
    if (!application.email) fail('VALIDATION', 'Ứng viên chưa có email.');
    const place = interview.mode === 'ONLINE' ? (interview.link ?? '') : (interview.location ?? '');
    const vars = {
      ...(await baseVars(actor, application.fullName, job.title)),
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

  // --- Thư mời nhận việc --------------------------------------------------------

  async function offerContext(actor: Actor, applicationId: number, input: OfferInput) {
    const { application, job } = await applicationOf(applicationId);
    if (application.stage !== 'OFFER') fail('VALIDATION', 'Chỉ gửi thư mời nhận việc khi hồ sơ ở giai đoạn Đề nghị.');
    if (!application.email) fail('VALIDATION', 'Ứng viên chưa có email.');
    if (input.deadline < today()) fail('VALIDATION', 'Hạn phản hồi phải từ hôm nay trở đi.');
    if (input.startDate < input.deadline) fail('VALIDATION', 'Ngày nhận việc phải sau hạn phản hồi.');
    const vars = {
      ...(await baseVars(actor, application.fullName, job.title)),
      ngay_nhan_viec: dmy(input.startDate),
      noi_lam_viec: input.workplace ?? job.workplace ?? '',
      loai_hop_dong: OFFER_CONTRACTS[input.contractType],
      han_phan_hoi: dmy(input.deadline),
      ghi_chu: input.note ?? '',
    };
    return { application, vars };
  }

  async function previewOffer(actor: Actor, applicationId: number, input: OfferInput) {
    const { application, vars } = await offerContext(actor, applicationId, input);
    return { to: application.email, subject: fillTemplate(setting<string>('rec.offer_subject'), vars), body: fillTemplate(setting<string>('rec.offer_body'), vars) };
  }

  async function sendOffer(actor: Actor, applicationId: number, input: OfferInput & Letter) {
    const { application } = await offerContext(actor, applicationId, input);
    if (await repo.sentOfferOf(applicationId)) fail('VALIDATION', 'Hồ sơ đang có thư mời nhận việc chờ phản hồi. Hủy thư đó trước khi gửi thư mới.');
    const token = randomBytes(32).toString('base64url');
    const link = linkOf(token);
    // HR xóa mất biến link khi sửa thư thì vẫn chèn link ở cuối, vì ứng viên cần nó để trả lời.
    const body = input.body.includes(LINK_VAR) ? input.body.replaceAll(LINK_VAR, link) : `${input.body}\n\n${link}`;
    const offer = await tx(async () => {
      const row = await repo.insertOffer({ applicationId, startDate: input.startDate, contractType: input.contractType, workplace: input.workplace, deadline: input.deadline, note: input.note, subject: input.subject, body, tokenHash: hashToken(token), sentBy: actor.name });
      await audit(actor, 'Gửi thư mời nhận việc', 'rec.pipeline', applicationId, null, { offerId: row.id, startDate: input.startDate, deadline: input.deadline });
      return row;
    });
    await notifier.email(application.email!, input.subject, body);
    return { offer: publicFields(offer), link: notifier.mailLive() ? undefined : link };
  }

  async function cancelOffer(actor: Actor, offerId: number) {
    const offer = (await repo.findOffer(offerId)) ?? notFound('Thư mời nhận việc');
    await repo.updateOffer(offerId, { status: offerMachine.next(offer.status, 'CANCEL') });
    await audit(actor, 'Hủy thư mời nhận việc', 'rec.pipeline', offer.applicationId, offer.status, { offerId });
    return repo.findOffer(offerId);
  }

  // Bỏ mã băm khỏi dữ liệu trả về giao diện.
  const publicFields = ({ tokenHash: _hash, ...offer }: RecOffer) => offer;
  const offersOf = async (applicationId: number) => (await repo.offersOf(applicationId)).map(publicFields);

  // --- Trang công khai cho ứng viên (không đăng nhập) ----------------------------

  async function byToken(token: string) {
    const offer = (await repo.findOfferByToken(hashToken(token))) ?? notFound('Thư mời');
    if (offer.status === 'SENT' && offer.deadline < today()) await expire(offer);
    return (await repo.findOffer(offer.id))!;
  }

  async function publicView(token: string) {
    const offer = await byToken(token);
    const { application, job } = await applicationOf(offer.applicationId);
    return {
      company: await core.companyName(),
      candidate: application.fullName,
      jobTitle: job.title,
      startDate: offer.startDate,
      contractType: OFFER_CONTRACTS[offer.contractType],
      workplace: offer.workplace ?? job.workplace,
      deadline: offer.deadline,
      note: offer.note,
      status: offer.status,
      respondedAt: offer.respondedAt,
    };
  }

  async function respond(token: string, input: { accept: boolean; note: string | null }) {
    const offer = await byToken(token);
    const status = offerMachine.next(offer.status, input.accept ? 'ACCEPT' : 'DECLINE');
    const { application, job } = await applicationOf(offer.applicationId);
    const candidate: Actor = { ...SYSTEM, name: `${application.fullName} (ứng viên)` };
    let stageNote = '';
    await tx(async () => {
      await repo.updateOffer(offer.id, { status, responseNote: input.note, respondedAt: nowStr() });
      await audit(candidate, input.accept ? 'Ứng viên nhận việc' : 'Ứng viên từ chối offer', 'rec.pipeline', offer.applicationId, offer.status, { status, note: input.note });
    });
    if (input.accept) {
      // Vị trí vừa tuyển đủ thì không chuyển được: giữ ở Đề nghị và báo HR xử lý, không bắt ứng viên thấy lỗi.
      try {
        await pipeline().move(candidate, offer.applicationId, 'HIRED');
      } catch (error) {
        if (!(error instanceof AppError)) throw error;
        stageNote = ` Chưa chuyển được sang Đã tuyển: ${error.message}`;
      }
    }
    await notifier.toRole('HR', {
      code: 'NTF-REC-07',
      title: `${application.fullName} ${input.accept ? 'đã nhận' : 'đã từ chối'} thư mời nhận việc ${job.title}`,
      body: `${input.note ?? ''}${stageNote}`.trim() || null,
      link: `/tuyen-dung/ho-so/${offer.applicationId}`,
      email: true,
    });
    return publicView(token);
  }

  async function expire(offer: RecOffer) {
    await repo.updateOffer(offer.id, { status: offerMachine.next(offer.status, 'EXPIRE') });
    const { application, job } = await applicationOf(offer.applicationId);
    await notifier.toRole('HR', { code: 'NTF-REC-08', title: `Thư mời nhận việc của ${application.fullName} (${job.title}) đã hết hạn chưa phản hồi`, link: `/tuyen-dung/ho-so/${offer.applicationId}` });
  }

  async function expireOverdue() {
    for (const offer of await repo.overdueOffers(today())) await expire(offer);
  }

  // Chuyển thành nhân viên: ngày vào làm lấy theo offer đã nhận.
  const acceptedStartDate = async (applicationId: number) => (await repo.acceptedOfferOf(applicationId))?.startDate ?? null;

  return { previewInvite, sendInvite, previewOffer, sendOffer, cancelOffer, offersOf, publicView, respond, expireOverdue, acceptedStartDate };
}
