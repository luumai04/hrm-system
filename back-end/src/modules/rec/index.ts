import type { EventBus } from '../../shared/events.ts';
import { guardFiles } from '../../shared/files.ts';
import type { Notifier } from '../../shared/notifier.ts';
import type { Job } from '../../shared/scheduler.ts';
import { defineSettings } from '../../shared/settings.ts';
import { nowStr } from '../../shared/clock.ts';
import type { CoreApi, InterviewPort } from '../core/index.ts';
import { createCandidateService } from './services/candidate.service.ts';
import { createHiringRequestService } from './services/hiring-request.service.ts';
import { createInterviewService, type InterviewService } from './services/interview.service.ts';
import { createJobService } from './services/job.service.ts';
import { createLetterService } from './services/letter.service.ts';
import { createOfferService } from './services/offer.service.ts';
import { createPipelineService } from './services/pipeline.service.ts';
import { createScorecardService } from './services/scorecard.service.ts';
import { createRecTools } from './controllers/agent-tools.ts';
import { createCandidateController } from './controllers/candidate.controller.ts';
import { createHiringRequestController } from './controllers/hiring-request.controller.ts';
import { createInterviewController } from './controllers/interview.controller.ts';
import { createJobController } from './controllers/job.controller.ts';
import { createOfferController } from './controllers/offer.controller.ts';
import { createPipelineController } from './controllers/pipeline.controller.ts';
import { createPublicRoutes, createRecRoutes } from './routes.ts';
import type { AvailabilityPort, InterviewQuestionPort, JdAssistPort } from './ports.ts';
import * as repo from './models/rec.repo.ts';
import type { RecScorecardItem } from './models/schema.ts';

// "Chưa đánh giá được" không phải điểm: AIE-05 chỉ nhận tiêu chí đã chấm.
const rated = (items: RecScorecardItem[]) => items.flatMap((i) => (i.score !== null && !i.unrated ? [{ ...i, score: i.score }] : []));

const LISTS = 'Danh mục';
const LIMITS = 'Thời hạn và giới hạn';
const TEMPLATES = 'Mẫu thư gửi ứng viên';
const TEMPLATES_EN = 'Mẫu thư tiếng Anh gửi ứng viên';
const TEMPLATE_HELP = 'Viết {tên biến} để chèn thông tin, vd. {vi_tri}';
const INVITE_BODY = ['Chào {ung_vien},', '', '{cong_ty} trân trọng mời bạn tham dự {vong} cho vị trí {vi_tri}.', '', 'Thời gian: {thoi_gian}', 'Hình thức: {hinh_thuc}', 'Địa điểm hoặc đường dẫn: {dia_diem}', '', 'Lịch hẹn đính kèm thư này, bạn có thể thêm vào lịch của mình. Vui lòng trả lời thư để xác nhận tham dự.', '', 'Trân trọng,', '{nguoi_gui}', '{cong_ty}'].join('\n');
const INVITE_HELP = 'Biến: {ung_vien}, {vi_tri}, {cong_ty}, {vong}, {thoi_gian}, {hinh_thuc}, {dia_diem}, {nguoi_gui}';
const OFFER_HELP = 'Biến: {ung_vien}, {vi_tri}, {cong_ty}, {ngay_nhan_viec}, {noi_lam_viec}, {loai_hop_dong}, {han_phan_hoi}, {luong}, {luong_thu_viec}, {ghi_chu}, {link_phan_hoi}, {nguoi_gui}';
const REJECT_HELP = 'Biến: {ung_vien}, {vi_tri}, {cong_ty}, {nguoi_gui}';
const OFFER_BODY = ['Chào {ung_vien},', '', 'Cảm ơn bạn đã dành thời gian tham gia tuyển dụng tại {cong_ty}. Chúng tôi vui mừng mời bạn nhận vị trí {vi_tri}.', '', 'Ngày vào làm: {ngay_nhan_viec}', 'Nơi làm việc: {noi_lam_viec}', 'Hợp đồng đầu tiên: {loai_hop_dong}', 'Lương chính thức: {luong}', '{luong_thu_viec}', '{ghi_chu}', '', 'Bạn vui lòng xác nhận nhận việc hoặc từ chối trước ngày {han_phan_hoi} tại đường dẫn sau:', '{link_phan_hoi}', '', 'Trân trọng,', '{nguoi_gui}', '{cong_ty}'].join('\n');
const REJECT_BODY = ['Chào {ung_vien},', '', 'Cảm ơn bạn đã dành thời gian ứng tuyển vị trí {vi_tri} tại {cong_ty}.', '', 'Sau khi cân nhắc, chúng tôi rất tiếc chưa thể mời bạn đi tiếp ở đợt tuyển này. Chúc bạn sớm tìm được công việc phù hợp.', '', 'Trân trọng,', '{nguoi_gui}', '{cong_ty}'].join('\n');
const INVITE_BODY_EN = ['Dear {ung_vien},', '', '{cong_ty} is pleased to invite you to {vong} for the {vi_tri} position.', '', 'Time: {thoi_gian}', 'Format: {hinh_thuc}', 'Location or link: {dia_diem}', '', 'A calendar invitation is attached so that you can add it to your calendar. Please reply to this email to confirm your attendance.', '', 'Kind regards,', '{nguoi_gui}', '{cong_ty}'].join('\n');
const OFFER_BODY_EN = ['Dear {ung_vien},', '', 'Thank you for taking part in the recruitment process at {cong_ty}. We are delighted to offer you the position of {vi_tri}.', '', 'Start date: {ngay_nhan_viec}', 'Workplace: {noi_lam_viec}', 'First contract: {loai_hop_dong}', 'Permanent salary: {luong}', '{luong_thu_viec}', '{ghi_chu}', '', 'Please accept or decline this offer by {han_phan_hoi} using the link below:', '{link_phan_hoi}', '', 'Kind regards,', '{nguoi_gui}', '{cong_ty}'].join('\n');
const REJECT_BODY_EN = ['Dear {ung_vien},', '', 'Thank you for applying for the {vi_tri} position at {cong_ty}.', '', 'After careful consideration, we regret that we are unable to take your application further on this occasion. We wish you every success in your job search.', '', 'Kind regards,', '{nguoi_gui}', '{cong_ty}'].join('\n');

defineSettings('rec', [
  { key: 'rec.sources', label: 'Danh sách nguồn ứng viên', type: 'list', group: LISTS, default: ['Website công ty', 'Giới thiệu nội bộ', 'LinkedIn', 'Trang tuyển dụng', 'Khác'] },
  { key: 'rec.criteria_groups', label: 'Nhóm tiêu chí', type: 'list', group: LISTS, default: ['Kinh nghiệm', 'Kỹ năng chuyên môn', 'Học vấn', 'Ngoại ngữ', 'Kỹ năng mềm'] },
  { key: 'rec.reject_reasons', label: 'Lý do không trúng tuyển', type: 'list', group: LISTS, default: ['Không đạt yêu cầu bắt buộc', 'Không đạt phỏng vấn', 'Không phù hợp văn hóa', 'Đã tuyển đủ', 'Công ty thu hồi thư mời nhận việc', 'Khác'] },
  { key: 'rec.retention_months', label: 'Thời gian lưu dữ liệu ứng viên không trúng tuyển', type: 'number', group: LIMITS, min: 6, max: 60, default: 24, unit: 'tháng' },
  { key: 'rec.scorecard_hours', label: 'Hạn nhập đánh giá sau phỏng vấn', type: 'number', group: LIMITS, min: 4, max: 168, default: 24, unit: 'giờ' },
  { key: 'rec.reminder_minutes', label: 'Nhắc lịch phỏng vấn trước', type: 'number', group: LIMITS, min: 15, max: 1440, default: 60, unit: 'phút' },
  { key: 'rec.cv_max_mb', label: 'Dung lượng CV tối đa', type: 'number', group: LIMITS, min: 1, max: 20, default: 10, unit: 'MB' },
  // REC-06: mẫu thư gửi ứng viên; HR xem và sửa từng thư trước khi gửi.
  { key: 'rec.invite_subject', label: 'Tiêu đề thư mời phỏng vấn', type: 'text', group: TEMPLATES, default: 'Thư mời phỏng vấn vị trí {vi_tri} - {cong_ty}', help: TEMPLATE_HELP },
  { key: 'rec.invite_body', label: 'Nội dung thư mời phỏng vấn', type: 'textarea', group: TEMPLATES, default: INVITE_BODY, help: INVITE_HELP },
  { key: 'rec.offer_subject', label: 'Tiêu đề thư mời nhận việc', type: 'text', group: TEMPLATES, default: 'Thư mời nhận việc vị trí {vi_tri} - {cong_ty}', help: TEMPLATE_HELP },
  { key: 'rec.offer_body', label: 'Nội dung thư mời nhận việc', type: 'textarea', group: TEMPLATES, default: OFFER_BODY, help: OFFER_HELP },
  { key: 'rec.reject_subject', label: 'Tiêu đề email từ chối', type: 'text', group: TEMPLATES, default: 'Kết quả ứng tuyển vị trí {vi_tri} - {cong_ty}', help: TEMPLATE_HELP },
  { key: 'rec.reject_body', label: 'Nội dung email từ chối', type: 'textarea', group: TEMPLATES, default: REJECT_BODY, help: REJECT_HELP },
  // Chốt 29/12/2026: HR chọn tiếng Việt hoặc tiếng Anh cho từng thư.
  { key: 'rec.invite_subject_en', label: 'Tiêu đề thư mời phỏng vấn', type: 'text', group: TEMPLATES_EN, default: 'Interview invitation: {vi_tri} - {cong_ty}', help: TEMPLATE_HELP },
  { key: 'rec.invite_body_en', label: 'Nội dung thư mời phỏng vấn', type: 'textarea', group: TEMPLATES_EN, default: INVITE_BODY_EN, help: INVITE_HELP },
  { key: 'rec.offer_subject_en', label: 'Tiêu đề thư mời nhận việc', type: 'text', group: TEMPLATES_EN, default: 'Job offer: {vi_tri} - {cong_ty}', help: TEMPLATE_HELP },
  { key: 'rec.offer_body_en', label: 'Nội dung thư mời nhận việc', type: 'textarea', group: TEMPLATES_EN, default: OFFER_BODY_EN, help: OFFER_HELP },
  { key: 'rec.reject_subject_en', label: 'Tiêu đề email từ chối', type: 'text', group: TEMPLATES_EN, default: 'Your application for {vi_tri} - {cong_ty}', help: TEMPLATE_HELP },
  { key: 'rec.reject_body_en', label: 'Nội dung email từ chối', type: 'textarea', group: TEMPLATES_EN, default: REJECT_BODY_EN, help: REJECT_HELP },
]);

export { criteriaProblem, OUTCOME_LABELS, type Outcome } from './models/policy.ts';
export type { RecCriterion, RecJob } from './models/schema.ts';
export type { AvailabilityPort, InterviewQuestionPort, JdAssistPort } from './ports.ts';

export function createRecModule({ core, events, notifier, availability, questions, jdAssist }: { core: CoreApi; events: EventBus; notifier: Notifier; availability: AvailabilityPort; questions: InterviewQuestionPort; jdAssist: JdAssistPort }) {
  const candidates = createCandidateService({ events });
  // Pipeline và phỏng vấn cần nhau (kết luận hồ sơ hủy lịch), nên phỏng vấn được lấy trễ.
  let interviews: InterviewService;
  const pipeline = createPipelineService({ core, candidates, interviews: () => interviews });
  interviews = createInterviewService({ core, notifier, candidates, availability });
  const scorecards = createScorecardService({ core, notifier, candidates, questions, events });
  const letters = createLetterService({ core, notifier });
  const offers = createOfferService({ core, notifier, pipeline: () => pipeline });
  const requests = createHiringRequestService({ core, notifier, jdAssist });
  const openings = createJobService({ events, notifier, closeOpenApplications: pipeline.closeOpenApplications });

  guardFiles('cv', candidates.canSee);

  const jobs: Job[] = [
    { name: 'rec.anonymize', run: candidates.anonymizeExpired },
    { name: 'rec.scorecards', run: scorecards.runOverdueCheck },
    { name: 'rec.reminders', everyMinutes: 5, run: interviews.runReminders },
    { name: 'rec.offers', run: offers.expireOverdue },
  ];

  // MVC: controller nhận service, routes.ts nối URL vào controller.
  const offer = createOfferController({ offers, letters });

  return {
    router: createRecRoutes({
      request: createHiringRequestController({ requests }),
      job: createJobController({ jobs: openings }),
      candidate: createCandidateController({ candidates }),
      pipeline: createPipelineController({ pipeline, offers }),
      offer,
      interview: createInterviewController({ interviews, scorecards }),
    }),
    publicRouter: createPublicRoutes(offer),
    // Cài đặt port của CORE: quyền phỏng vấn đi theo việc được phân công.
    interviewPort: { isInterviewer: repo.isInterviewer } satisfies InterviewPort,
    jobs,
    // REC mục 9.1: tool cho AI HR Agent.
    tools: createRecTools({ jobs: openings, candidates, pipeline, interviews, scorecards }),
    // Bên ngoài module thấy theo nghiệp vụ, không cần biết bên trong chia mấy service.
    services: { hiring: { ...requests, ...openings }, candidates, interviews: { ...interviews, ...scorecards }, pipeline, offers: { ...offers, ...letters } },
    api: {
      // Trang Tổng quan: phiếu đánh giá chưa nộp (HOME-02) và thư mời nhận việc chờ ứng viên trả lời.
      pendingScorecards: (employeeId: number) => repo.pendingScorecardsOf(employeeId, nowStr()),
      sentOffersCount: repo.sentOffersCount,
      listJobs: openings.listJobs,
      listInterviews: interviews.list,
      // Cho AIE: REC cung cấp CV, JD, bộ tiêu chí và nhận lại kết quả (REC mục 8.1).
      findJob: repo.findJob,
      criteriaOf: repo.criteriaOf,
      findApplication: repo.findApplicationView,
      applicationsOfJob: repo.applicationsOfJob,
      openApplicationsOfJob: repo.openApplicationsOfJob,
      currentCv: async (applicationId: number) => (await repo.cvsOf(applicationId))[0],
      fillExtracted: candidates.fillExtracted,
      talentPool: candidates.talentPool,
      addFromTalent: candidates.addFromTalent,
      saveAiResult: (applicationId: number, data: { aiScore?: number | null; aiConfirmed?: boolean; aiStale?: boolean }) => repo.updateApplication(applicationId, data),
      canSeeApplication: candidates.canSee,
      interviewsOf: repo.interviewsOf,
      // AIE-03: câu hỏi HR chọn thêm cho vòng sau khi đã giao phiếu.
      appendQuestions: (interviewId: number, items: { criterionName: string; question: string; expected: string | null }[], source: 'AI' | 'HR') => scorecards.appendQuestions(interviewId, items, source),
      // Người còn phiếu chưa nộp ở hồ sơ này không được thấy điểm AI (chốt 13/12/2026).
      isBlind: candidates.isBlind,
      blindIds: candidates.blindIds,
      // AIE-05: phiếu đã nộp kèm tên người phỏng vấn, theo một vòng hoặc mọi vòng.
      submittedScorecards: async (applicationId: number, interviewId: number | null) => {
        const cards = (await repo.scorecardsOfApplication(applicationId)).filter((c) => c.scorecard.status === 'SUBMITTED' && (interviewId === null || c.scorecard.interviewId === interviewId));
        return Promise.all(cards.map(async (c) => ({ interviewId: c.scorecard.interviewId, round: c.round, interviewer: c.interviewerName, comment: c.scorecard.comment, recommendation: c.scorecard.recommendation, items: rated(await repo.scorecardItems(c.scorecard.id)) })));
      },
      findInterview: repo.findInterview,
      assertJobVisible: openings.detail,
    },
  };
}

export type RecApi = ReturnType<typeof createRecModule>['api'];
