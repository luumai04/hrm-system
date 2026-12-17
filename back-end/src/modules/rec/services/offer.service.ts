import { createHash, randomBytes } from 'node:crypto';
import { SYSTEM, type Actor } from '../../../shared/actor.ts';
import { audit } from '../../../shared/audit.ts';
import { addMinutes, dmy, nowStr, today } from '../../../shared/clock.ts';
import { tx } from '../../../shared/db.ts';
import { AppError, fail, forbidden, notFound } from '../../../shared/errors.ts';
import type { Notifier } from '../../../shared/notifier.ts';
import { setting } from '../../../shared/settings.ts';
import { actorDepartmentIds, createApprovalFlow, defaultWorkflowId, type CoreApi } from '../../core/index.ts';
import type { PipelineService } from './pipeline.service.ts';
import { buildIcs, fillTemplate, OFFER_CONTRACTS, offerMachine, type OfferContract, type OfferStatus } from '../models/policy.ts';
import * as repo from '../models/rec.repo.ts';
import type { RecOffer } from '../models/schema.ts';

export interface OfferInput {
  startDate: string;
  contractType: OfferContract;
  workplace: string | null;
  deadline: string;
  salary: number;
  probationSalary: number | null;
  note: string | null;
}

export interface Letter {
  subject: string;
  body: string;
}

const LINK_VAR = '{link_phan_hoi}';
const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
const linkOf = (token: string) => `${process.env.APP_URL || ''}/ung-vien/offer/${token}`;
const money = (value: number) => `${value.toLocaleString('vi-VN')} đồng/tháng (gross)`;

type OfferRequest = RecOffer & { employeeId: number; status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED' };

export type OfferService = ReturnType<typeof createOfferService>;

// REC-06 (chủ dự án chốt 17/11/2026): HR bấm gửi thư mời phỏng vấn kèm lịch .ics; offer gửi link để ứng viên nhận / từ chối.
// Từ chối thì hồ sơ vẫn ở Đề nghị, HR quyết bước tiếp theo.
// Chốt 17/12/2026: thư có lương và phải được duyệt theo quy trình (mặc định Trưởng phòng đang tuyển) rồi HR mới gửi.
export function createOfferService({ core, notifier, pipeline }: { core: CoreApi; notifier: Notifier; pipeline: () => PipelineService }) {
  async function applicationOf(id: number) {
    const application = (await repo.findApplicationView(id)) ?? notFound('Hồ sơ');
    const job = (await repo.findJob(application.jobId))!;
    return { application, job };
  }

  const baseVars = async (actor: Actor, candidate: string, jobTitle: string) => ({ ung_vien: candidate, vi_tri: jobTitle, cong_ty: await core.companyName(), nguoi_gui: actor.name });

  const asRequest = (offer: RecOffer) => ({ ...offer, employeeId: offer.draftedById ?? 0 }) as OfferRequest;
  const findRequest = async (id: number) => {
    const offer = await repo.findOffer(id);
    return offer ? asRequest(offer) : undefined;
  };
  const departmentOf = async (offer: RecOffer) => (await applicationOf(offer.applicationId)).job.departmentId;
  const tellDrafter = async (offer: RecOffer, title: string, body: string | null) => {
    const { application } = await applicationOf(offer.applicationId);
    await notifier.toEmployees([offer.draftedById!], { code: 'NTF-REC-11', title: `${title}: ${application.fullName}`, body, link: `/tuyen-dung/ho-so/${offer.applicationId}`, email: true });
  };

  const flow = createApprovalFlow<OfferRequest>(
    {
      type: 'offer',
      fn: 'rec.pipeline',
      title: 'Thư mời nhận việc',
      link: '/',
      find: findRequest,
      workflowOf: () => defaultWorkflowId('offer'),
      departmentOf,
      setStatus: (id, status, d) => repo.updateOffer(id, { status: status as OfferStatus, decisionReason: d.reason ?? null }),
      async assertOpen(offer) {
        if ((await applicationOf(offer.applicationId)).application.stage !== 'OFFER') fail('VALIDATION', 'Hồ sơ không còn ở giai đoạn Đề nghị.');
      },
      canCancel: () => false,
      // Không lọc theo người soạn: ai duyệt được là do quy trình quyết định.
      pending: async () =>
        (await repo.pendingOffers()).map(({ offer, candidateName, jobTitle }) => ({
          id: offer.id,
          employeeId: offer.draftedById!,
          code: `OF${offer.id}`,
          employeeName: candidateName,
          title: `Thư mời nhận việc ${jobTitle}`,
          detail: `Lương ${money(offer.salary!)}${offer.probationSalary ? `, thử việc ${money(offer.probationSalary)}` : ''}. ${OFFER_CONTRACTS[offer.contractType]}, nhận việc ${dmy(offer.startDate)}. Người soạn: ${offer.draftedBy}`,
          reason: offer.note,
          createdAt: offer.createdAt,
          link: `/tuyen-dung/ho-so/${offer.applicationId}`,
        })),
      afterApprove: (offer) => tellDrafter(offer, 'Thư mời đã được duyệt, chờ bạn gửi', null),
      afterReject: (offer, _actor, reason) => tellDrafter(offer, 'Thư mời bị trả lại', reason),
    },
    notifier,
  );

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
    if (input.contractType === 'PROBATION' && !input.probationSalary) fail('VALIDATION', 'Vui lòng nhập lương thử việc.');
    const probation = input.contractType === 'PROBATION' ? input.probationSalary : null;
    const vars = {
      ...(await baseVars(actor, application.fullName, job.title)),
      ngay_nhan_viec: dmy(input.startDate),
      noi_lam_viec: input.workplace ?? job.workplace ?? '',
      loai_hop_dong: OFFER_CONTRACTS[input.contractType],
      luong: money(input.salary),
      luong_thu_viec: probation === null ? '' : `Lương thử việc: ${money(probation)}`,
      han_phan_hoi: dmy(input.deadline),
      ghi_chu: input.note ?? '',
    };
    return { application, job, vars, probation };
  }

  async function previewOffer(actor: Actor, applicationId: number, input: OfferInput) {
    const { application, vars } = await offerContext(actor, applicationId, input);
    return { to: application.email, subject: fillTemplate(setting<string>('rec.offer_subject'), vars), body: fillTemplate(setting<string>('rec.offer_body'), vars) };
  }

  // HR soạn thư rồi gửi duyệt; thư giữ nguyên biến link để gắn lúc gửi.
  async function submitOffer(actor: Actor, applicationId: number, input: OfferInput & Letter) {
    const { application, job, probation } = await offerContext(actor, applicationId, input);
    const drafter = actor.employeeId ?? fail('VALIDATION', 'Tài khoản chưa gắn hồ sơ nhân viên nên không gửi duyệt được.');
    if (await repo.activeOfferOf(applicationId)) fail('VALIDATION', 'Hồ sơ đang có một thư mời chờ duyệt, chờ gửi hoặc chờ phản hồi. Hủy thư đó trước khi soạn thư mới.');
    return tx(async () => {
      const row = await repo.insertOffer({
        applicationId, startDate: input.startDate, contractType: input.contractType, workplace: input.workplace, deadline: input.deadline, note: input.note,
        salary: input.salary, probationSalary: probation, subject: input.subject, body: input.body, draftedById: drafter, draftedBy: actor.name,
      });
      const request = asRequest(row);
      if (!(await core.currentApprovers('offer', request)).length) fail('VALIDATION', 'Chưa có ai duyệt được thư này. Hãy đặt trưởng phòng cho phòng đang tuyển hoặc sửa quy trình duyệt thư mời nhận việc.');
      await audit(actor, 'Gửi duyệt thư mời nhận việc', 'rec.pipeline', applicationId, null, { offerId: row.id, startDate: input.startDate, deadline: input.deadline });
      await flow.notifySubmitted(request, { code: 'NTF-REC-10', title: `Thư mời nhận việc chờ bạn duyệt: ${application.fullName}, ${job.title}`, link: '/', email: true });
      return publicFields(row);
    });
  }

  // HR bấm gửi sau khi đã duyệt.
  async function sendOffer(actor: Actor, offerId: number) {
    const offer = (await repo.findOffer(offerId)) ?? notFound('Thư mời nhận việc');
    const status = offerMachine.next(offer.status, 'SEND');
    const { application } = await applicationOf(offer.applicationId);
    if (application.stage !== 'OFFER') fail('VALIDATION', 'Chỉ gửi thư mời nhận việc khi hồ sơ ở giai đoạn Đề nghị.');
    if (!application.email) fail('VALIDATION', 'Ứng viên chưa có email.');
    if (offer.deadline < today()) fail('VALIDATION', 'Thư đã quá hạn phản hồi trước khi gửi. Hãy hủy và soạn thư mới.');
    const token = randomBytes(32).toString('base64url');
    const link = linkOf(token);
    // HR xóa mất biến link khi sửa thư thì vẫn chèn link ở cuối, vì ứng viên cần nó để trả lời.
    const body = offer.body.includes(LINK_VAR) ? offer.body.replaceAll(LINK_VAR, link) : `${offer.body}\n\n${link}`;
    await tx(async () => {
      await repo.updateOffer(offerId, { status, body, tokenHash: hashToken(token), sentBy: actor.name, sentAt: nowStr() });
      await audit(actor, 'Gửi thư mời nhận việc', 'rec.pipeline', offer.applicationId, offer.status, { offerId });
    });
    await notifier.email(application.email!, offer.subject, body);
    return { offer: publicFields((await repo.findOffer(offerId))!), link: notifier.mailLive() ? undefined : link };
  }

  async function cancelOffer(actor: Actor, offerId: number) {
    const offer = (await repo.findOffer(offerId)) ?? notFound('Thư mời nhận việc');
    await repo.updateOffer(offerId, { status: offerMachine.next(offer.status, 'CANCEL') });
    await audit(actor, 'Hủy thư mời nhận việc', 'rec.pipeline', offer.applicationId, offer.status, { offerId });
    return publicFields((await repo.findOffer(offerId))!);
  }

  // Bỏ mã băm khỏi dữ liệu trả về giao diện.
  const publicFields = ({ tokenHash: _hash, ...offer }: RecOffer) => offer;

  // Thư có lương: chỉ người có quyền pipeline trên phòng đang tuyển, hoặc người đang duyệt, mới đọc được.
  // Không dựa vào quyền xem hồ sơ, vì người phỏng vấn cũng xem được hồ sơ.
  async function offersOf(actor: Actor, applicationId: number) {
    const { job } = await applicationOf(applicationId);
    const rows = await repo.offersOf(applicationId);
    const mine = new Set<number>();
    for (const row of rows) if (await flow.isCurrentApprover(actor, asRequest(row))) mine.add(row.id);
    const scope = actor.perms['rec.pipeline']?.scope;
    const manages = scope === 'ALL' || (scope === 'DEPT' && (await actorDepartmentIds(actor)).includes(job.departmentId));
    if (!manages && !mine.size) forbidden();
    const workflowId = await defaultWorkflowId('offer');
    return Promise.all(
      rows.map(async (row) => ({
        ...publicFields(row),
        canDecide: mine.has(row.id),
        approvers: row.status === 'PENDING' ? await core.approverNames(workflowId, row.draftedById!, job.departmentId) : [],
      })),
    );
  }

  // --- Email từ chối ------------------------------------------------------------

  // Chốt 17/12/2026: HR xem và bấm gửi; mẫu thư không có biến điểm AI.
  async function rejectionContext(actor: Actor, applicationId: number) {
    const { application, job } = await applicationOf(applicationId);
    if (application.stage !== 'REJECTED') fail('VALIDATION', 'Chỉ gửi email từ chối cho hồ sơ đã Loại.');
    if (!application.email) fail('VALIDATION', 'Ứng viên chưa có email.');
    return { application, vars: await baseVars(actor, application.fullName, job.title) };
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
      salary: offer.salary,
      probationSalary: offer.probationSalary,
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
    // HR có thể đã tự chuyển sang Đã tuyển trong lúc thư còn chờ.
    if (input.accept && application.stage === 'OFFER') {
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

  return { previewInvite, sendInvite, previewOffer, submitOffer, approve: flow.approve, reject: flow.reject, sendOffer, cancelOffer, offersOf, previewRejection, sendRejection, publicView, respond, expireOverdue, acceptedStartDate };
}
