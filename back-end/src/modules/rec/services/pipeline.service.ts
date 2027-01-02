import { t } from '../../../shared/i18n/index.ts';
import type { Actor } from '../../../shared/actor.ts';
import { audit } from '../../../shared/audit.ts';
import { nowStr } from '../../../shared/clock.ts';
import { tx } from '../../../shared/db.ts';
import { fail, notFound } from '../../../shared/errors.ts';
import { assertRules, type Rule } from '../../../shared/rules.ts';
import { type CoreApi } from '../../core/index.ts';
import type { CandidateService } from './candidate.service.ts';
import type { InterviewService } from './interview.service.ts';
import { ENDED, isOpenStage, moveDirection, PIPELINE, recruitmentReport, STAGE_LABELS, type ApplicationStage } from '../models/policy.ts';
import * as repo from '../models/rec.repo.ts';
import type { RecApplication } from '../models/schema.ts';

interface Deps {
  core: CoreApi;
  candidates: CandidateService;
  interviews: () => InterviewService;
}

interface MoveContext {
  application: RecApplication;
  to: ApplicationStage;
  reason?: string;
}

export type PipelineService = ReturnType<typeof createPipelineService>;

export function createPipelineService({ core, candidates, interviews }: Deps) {
  const stageError = (from: ApplicationStage, to: ApplicationStage, why: string) => ({ code: 'MSG-REC-05', message: t('Không thể chuyển từ {from} sang {to}: {why}.', { from: t(STAGE_LABELS[from]), to: t(STAGE_LABELS[to]), why: t(why) }) });

  // Mỗi giai đoạn đích có điều kiện vào riêng; thêm điều kiện là thêm một mục.
  const ENTRY_RULES: Partial<Record<ApplicationStage, Rule<MoveContext>>> = {
    // BR-REC-12, chốt 17/12/2026: xét vòng Hoàn thành mới nhất; Cân nhắc vẫn chuyển được, giao diện cảnh báo trước.
    async OFFER({ application, to }) {
      const latest = await repo.latestRoundResult(application.id);
      if (latest !== 'PASS' && latest !== 'CONSIDER') return stageError(application.stage, to, 'vòng phỏng vấn gần nhất phải có kết quả Đạt hoặc Cân nhắc');
      const rounds = await repo.interviewsOf(application.id);
      if (rounds.some((r) => r.status === 'SCHEDULED')) return stageError(application.stage, to, 'còn vòng phỏng vấn chưa diễn ra');
      return null;
    },
    // BR-REC-13; từ 02/01/2027 ứng viên phải đã nhận thư mời, chưa nhận thì HR ghi lý do.
    async HIRED({ application, to, reason }) {
      const job = (await repo.findJob(application.jobId))!;
      const hired = await repo.hiredCount(job.id);
      if (hired >= job.quantity) return { code: 'MSG-REC-06', message: t('Vị trí đã tuyển đủ {quantity} / {quantity} người.', { quantity: job.quantity }) };
      const accepted = (await repo.findApplicationView(application.id))!.offerAccepted;
      return accepted || reason?.trim() ? null : stageError(application.stage, to, 'ứng viên chưa nhận thư mời nhận việc, cần ghi lý do');
    },
  };

  const moveRules: Rule<MoveContext>[] = [
    ({ application, to }) => (moveDirection(application.stage, to) ? null : stageError(application.stage, to, 'chỉ tiến hoặc lùi 1 bước')),
    ({ application, to, reason }) => (moveDirection(application.stage, to) === 'BACK' && !reason ? stageError(application.stage, to, 'lùi giai đoạn bắt buộc có lý do') : null),
    (ctx) => (moveDirection(ctx.application.stage, ctx.to) === 'FORWARD' ? ENTRY_RULES[ctx.to]?.(ctx) : null),
  ];

  async function move(actor: Actor, id: number, to: ApplicationStage, reason?: string) {
    const application = (await repo.findApplication(id)) ?? notFound('Hồ sơ');
    await assertRules(moveRules, { application, to, reason });
    return tx(async () => {
      await candidates.moveStage(actor, application, to, reason);
      await audit(actor, 'Chuyển giai đoạn', 'rec.pipeline', id, application.stage, { to, reason });
      if (to === 'HIRED') await completeRequestIfFull(application.jobId);
      return repo.findApplication(id);
    });
  }

  // Nhu cầu hoàn thành khi tổng đã tuyển đạt số lượng (REC mục 6.5).
  async function completeRequestIfFull(jobId: number) {
    const job = (await repo.findJob(jobId))!;
    if (!job.requestId) return;
    const request = (await repo.findRequest(job.requestId))!;
    if (request.status === 'APPROVED' && (await repo.requestHiredCount(job.requestId)) >= request.quantity) await repo.updateRequest(job.requestId, { status: 'COMPLETED' });
  }

  async function reopenRequestIfShort(jobId: number) {
    const job = (await repo.findJob(jobId))!;
    if (!job.requestId) return;
    const request = (await repo.findRequest(job.requestId))!;
    if (request.status === 'COMPLETED' && (await repo.requestHiredCount(job.requestId)) < request.quantity) await repo.updateRequest(job.requestId, { status: 'APPROVED' });
  }

  async function endApplication(actor: Actor, application: RecApplication, stage: 'REJECTED' | 'WITHDRAWN', reason: string, note: string | null) {
    await repo.updateApplication(application.id, { previousStage: application.stage, endReason: reason, endNote: note, endedAt: nowStr() });
    await candidates.moveStage(actor, application, stage, reason);
    for (const interview of await repo.scheduledInterviewsOf(application.id)) await interviews().cancelInterview(null, interview, t('Hồ sơ đã kết thúc'));
  }

  // F08.3.
  function conclude(actor: Actor, id: number, input: { stage: 'REJECTED' | 'WITHDRAWN'; reason: string; note: string | null }) {
    return tx(async () => {
      const application = (await repo.findApplication(id)) ?? notFound('Hồ sơ');
      // Đã tuyển mà chưa chuyển thành nhân viên thì còn đóng được: ứng viên không đến hoặc công ty thu hồi.
      const notStarted = application.stage === 'HIRED' && !application.employeeId;
      if (!isOpenStage(application.stage) && !notStarted) fail('MSG-REC-05', t('Hồ sơ ở giai đoạn {stage} không thể kết luận.', { stage: t(STAGE_LABELS[application.stage]) }));
      await endApplication(actor, application, input.stage, input.reason, input.note);
      if (notStarted) await reopenRequestIfShort(application.jobId);
      await audit(actor, 'Kết luận hồ sơ', 'rec.pipeline', id, application.stage, input);
      return repo.findApplication(id);
    });
  }

  // F08.4: mở lại đúng giai đoạn trước khi kết thúc.
  function reopen(actor: Actor, id: number, reason: string) {
    return tx(async () => {
      const application = (await repo.findApplication(id)) ?? notFound('Hồ sơ');
      if (!ENDED.includes(application.stage) || !application.previousStage) fail('VALIDATION', 'Chỉ mở lại hồ sơ đã kết thúc.');
      if ((await repo.findJob(application.jobId))?.status === 'CLOSED') fail('VALIDATION', 'Vị trí đã đóng.');
      // Đóng từ Đã tuyển thì mở lại về Đề nghị, vì phải mời lại và chỉ tiêu có thể đã dùng cho người khác.
      await candidates.moveStage(actor, application, application.previousStage === 'HIRED' ? 'OFFER' : application.previousStage, reason);
      await repo.updateApplication(id, { previousStage: null, endReason: null, endNote: null, endedAt: null, rejectionEmailedAt: null });
      await audit(actor, 'Mở lại hồ sơ', 'rec.pipeline', id, application.stage, { reason });
      return repo.findApplication(id);
    });
  }

  // BR-REC-16.
  async function closeOpenApplications(actor: Actor, jobId: number) {
    for (const application of await repo.openApplicationsOfJob(jobId)) await endApplication(actor, application, 'REJECTED', 'Vị trí đã đóng', null);
  }

  // F08.1.
  async function board(actor: Actor, jobId: number) {
    return { stages: ['CONFIRMING', ...PIPELINE, 'REJECTED', 'WITHDRAWN'], applications: await candidates.withScores(actor, await repo.applicationsOfJob(jobId)) };
  }

  // REC-07: hồ sơ nộp trong khoảng ngày (theo vị trí nếu chọn), cùng lịch sử giai đoạn và thư mời nhận việc của chúng.
  async function report(filter: { from: string; to: string; jobId?: number }) {
    const apps = await repo.reportApplications(filter.from, filter.to, filter.jobId);
    const ids = apps.map((a) => a.id);
    return { ...filter, ...recruitmentReport(apps, await repo.historyOfApplications(ids), await repo.offersOfApplications(ids)) };
  }

  async function prefill(id: number) {
    const row = (await repo.findApplicationView(id)) ?? notFound('Hồ sơ');
    const job = (await repo.findJob(row.jobId))!;
    return {
      fullName: row.fullName,
      personalEmail: row.email,
      phone: row.phone,
      departmentId: job.departmentId,
      positionId: job.positionId,
      workType: job.workType,
      birthDate: row.birthDate,
      gender: row.gender,
      address: row.address,
      educationLevel: row.educationLevel,
      school: row.school,
      major: row.major,
    };
  }

  // F08.5, BR-REC-14.
  function convert(actor: Actor, id: number, employee: Parameters<CoreApi['createEmployee']>[1]) {
    return tx(async () => {
      const application = (await repo.findApplication(id)) ?? notFound('Hồ sơ');
      if (application.stage !== 'HIRED') fail('VALIDATION', 'Chỉ hồ sơ Đã tuyển mới chuyển thành nhân viên.');
      if (application.employeeId) fail('VALIDATION', 'Hồ sơ đã được chuyển thành nhân viên.');
      const created = await core.createEmployee(actor, employee);
      await repo.updateApplication(id, { employeeId: created.id });
      await audit(actor, 'Chuyển thành nhân viên', 'rec.pipeline', id, null, { employeeId: created.id, code: created.code });
      return created;
    });
  }

  return { move, conclude, reopen, closeOpenApplications, board, prefill, convert, report };
}
