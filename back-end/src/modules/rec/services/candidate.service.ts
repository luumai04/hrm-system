import { inArray, type SQL } from 'drizzle-orm';
import { SYSTEM, type Actor } from '../../../shared/actor.ts';
import { audit } from '../../../shared/audit.ts';
import { addDays, nowStr, today } from '../../../shared/clock.ts';
import { tx } from '../../../shared/db.ts';
import { fail, forbidden, notFound } from '../../../shared/errors.ts';
import type { EventBus } from '../../../shared/events.ts';
import { checkFiles, deleteFile, readStoredFile, saveFile, type UploadedFile } from '../../../shared/files.ts';
import { setting } from '../../../shared/settings.ts';
import { actorDepartmentIds, hasRole, seesEverything } from '../../core/index.ts';
import type { EducationLevel } from '../../core/models/schema.ts';
import { interviewScore, isOpenStage, STAGE_LABELS, type ApplicationStage } from '../models/policy.ts';
import * as repo from '../models/rec.repo.ts';
import { recJobs, type RecApplication } from '../models/schema.ts';

// Thông tin thêm ngoài bảng nhập liệu REC F04.1, không bắt buộc (README, Quyết định khác với tài liệu).
export interface CandidateProfile {
  birthDate?: string | null;
  gender?: string | null;
  address?: string | null;
  currentCompany?: string | null;
  currentTitle?: string | null;
  yearsExperience?: number | null;
  educationLevel?: EducationLevel | null;
  school?: string | null;
  major?: string | null;
  expectedSalary?: number | null;
  availableDate?: string | null;
  profileLink?: string | null;
}

export interface CandidateInput extends CandidateProfile {
  fullName: string;
  email: string | null;
  phone: string | null;
  source: string;
  referrerId: number | null;
  consent: boolean;
  note: string | null;
}

const PERSONAL_EMPTY = { birthDate: null, gender: null, address: null, currentCompany: null, currentTitle: null, school: null, expectedSalary: null, profileLink: null };

export type CandidateEnder = (actor: Actor, jobId: number) => Promise<void>;
export type CandidateService = ReturnType<typeof createCandidateService>;

const POOL_STAGES: ApplicationStage[] = ['REJECTED', 'WITHDRAWN'];

export function createCandidateService({ events }: { events: EventBus }) {
  const cvRule = () => ({ types: ['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'], maxMb: setting<number>('rec.cv_max_mb') });
  const cvMessage = () => `CV phải là PDF hoặc DOCX, tối đa ${setting('rec.cv_max_mb')} MB.`;

  async function moveStage(actor: Actor, application: RecApplication, to: ApplicationStage, reason?: string | null) {
    await repo.updateApplication(application.id, { stage: to, stageAt: nowStr() });
    await repo.addStageHistory({ applicationId: application.id, fromStage: application.stage, toStage: to, actorName: actor.name, reason });
  }

  async function assertOpenJob(jobId: number) {
    const job = (await repo.findJob(jobId)) ?? notFound('Vị trí');
    if (job.status !== 'OPEN') fail('VALIDATION', 'Chỉ vị trí đang tuyển mới nhận hồ sơ mới.');
  }

  // BR-REC-04: trùng ứng viên thì cảnh báo để HR chọn dùng hồ sơ có sẵn hoặc tạo mới.
  async function assertNoDuplicate(input: CandidateInput, confirmNew: boolean) {
    const duplicate = await repo.duplicateCandidate(input.email, input.phone);
    if (duplicate && !confirmNew) {
      const via = duplicate.email === input.email ? 'email' : 'SĐT';
      fail('MSG-REC-02', `Đã có ứng viên ${duplicate.fullName} với ${via} này. Dùng hồ sơ có sẵn?`, 409, { candidateId: duplicate.id });
    }
  }

  async function createApplication(actor: Actor, candidateId: number, jobId: number, cv: UploadedFile, stage: ApplicationStage) {
    const existing = await repo.applicationOf(candidateId, jobId);
    if (existing) fail('MSG-REC-03', `Ứng viên đã có hồ sơ ở vị trí này (giai đoạn ${STAGE_LABELS[existing.stage]}).`);
    const application = await repo.insertApplication({ candidateId, jobId, stage });
    await repo.addStageHistory({ applicationId: application.id, fromStage: null, toStage: stage, actorName: actor.name });
    await repo.addCv(application.id, await saveFile(actor, cv, 'cv', application.id));
    await events.emit('rec.cv.added', { applicationId: application.id, confirming: stage === 'CONFIRMING' });
    return application;
  }

  // F04.1.
  async function create(actor: Actor, jobId: number, input: CandidateInput, cv: UploadedFile | undefined, confirmNew: boolean) {
    await assertOpenJob(jobId);
    if (!input.email && !input.phone) fail('VALIDATION', 'Cần có email hoặc số điện thoại.');
    if (!input.consent) fail('VALIDATION', 'Phải ghi nhận đồng ý xử lý dữ liệu cá nhân trước khi lưu.');
    if (!cv) fail('VALIDATION', 'Vui lòng đính kèm CV.');
    checkFiles([cv], cvRule(), cvMessage());
    await assertNoDuplicate(input, confirmNew);
    return tx(async () => {
      const { consent: _consent, ...fields } = input;
      const candidate = await repo.insertCandidate({ ...fields, consentAt: nowStr() });
      const application = await createApplication(actor, candidate.id, jobId, cv, 'NEW');
      await audit(actor, 'Thêm ứng viên', 'rec.candidate', candidate.id, null, { jobId });
      return application;
    });
  }

  // F04.2.
  async function attach(actor: Actor, candidateId: number, jobId: number, cv: UploadedFile | undefined) {
    await assertOpenJob(jobId);
    const candidate = (await repo.findCandidate(candidateId)) ?? notFound('Ứng viên');
    if (candidate.anonymized) fail('VALIDATION', 'Ứng viên đã ẩn danh.');
    if (!cv) fail('VALIDATION', 'Vui lòng đính kèm CV.');
    checkFiles([cv], cvRule(), cvMessage());
    return tx(() => createApplication(actor, candidateId, jobId, cv, 'NEW'));
  }

  async function update(actor: Actor, id: number, data: CandidateProfile & { fullName: string; email: string | null; phone: string | null; source: string | null; note: string | null }) {
    const candidate = (await repo.findCandidate(id)) ?? notFound('Ứng viên');
    if (candidate.anonymized) fail('VALIDATION', 'Ứng viên đã ẩn danh.');
    await repo.updateCandidate(id, data);
    await audit(actor, 'Sửa ứng viên', 'rec.candidate', id, candidate, data);
    return repo.findCandidate(id);
  }

  // F05.1: bản cũ giữ lại, bản mới nhất là CV hiện hành.
  async function replaceCv(actor: Actor, applicationId: number, cv: UploadedFile) {
    const application = (await repo.findApplication(applicationId)) ?? notFound('Hồ sơ');
    checkFiles([cv], cvRule(), cvMessage());
    return tx(async () => {
      await repo.addCv(applicationId, await saveFile(actor, cv, 'cv', applicationId));
      await audit(actor, 'Thay CV', 'rec.candidate', applicationId);
      if (isOpenStage(application.stage) || application.stage === 'CONFIRMING') await events.emit('rec.cv.added', { applicationId, confirming: application.stage === 'CONFIRMING' });
      return repo.cvsOf(applicationId);
    });
  }

  // F05.2: họ tên tạm lấy từ tên file, AIE trích xuất xong sẽ điền lại (fillExtracted); không trích được thì HR nhập tay (REC mục 6.2, nhánh 2b).
  async function bulkUpload(actor: Actor, jobId: number, files: UploadedFile[]) {
    await assertOpenJob(jobId);
    if (files.length > 50) fail('VALIDATION', 'Upload tối đa 50 file mỗi lần.');
    checkFiles(files, cvRule(), cvMessage());
    return tx(async () => {
      const created: RecApplication[] = [];
      for (const file of files) {
        const name = Buffer.from(file.originalname, 'latin1').toString('utf8').replace(/\.[^.]+$/, '');
        const candidate = await repo.insertCandidate({ fullName: name, email: null, phone: null, source: null, referrerId: null, consentAt: null, note: null });
        created.push(await createApplication(actor, candidate.id, jobId, file, 'CONFIRMING'));
      }
      return created;
    });
  }

  // F05.2: HR kiểm tra thông tin, ghi nhận đồng ý rồi xác nhận hồ sơ thành "Mới".
  async function confirm(actor: Actor, applicationId: number, input: CandidateInput, useCandidateId: number | null) {
    const application = (await repo.findApplication(applicationId)) ?? notFound('Hồ sơ');
    if (application.stage !== 'CONFIRMING') fail('VALIDATION', 'Hồ sơ không ở trạng thái chờ xác nhận.');
    if (!input.email && !input.phone) fail('VALIDATION', 'Cần có email hoặc số điện thoại.');
    if (!input.consent) fail('VALIDATION', 'Phải ghi nhận đồng ý xử lý dữ liệu cá nhân trước khi lưu.');
    if (!useCandidateId) await assertNoDuplicate(input, false);
    return tx(async () => {
      if (useCandidateId) await repo.updateApplication(applicationId, { candidateId: useCandidateId });
      else {
        const { consent: _consent, ...fields } = input;
        await repo.updateCandidate(application.candidateId, { ...fields, consentAt: nowStr() });
      }
      await moveStage(actor, application, 'NEW');
      await events.emit('rec.application.confirmed', { applicationId });
      return repo.findApplication(applicationId);
    });
  }

  // AIE gửi lại thông tin trích được, không ghi đè điều HR đã nhập. Họ tên chỉ thay ở hồ sơ chờ xác nhận (tên tạm lấy từ tên file);
  // email, SĐT điền cho mọi hồ sơ còn trống để gửi thư mời, offer (AIE AC-01.12).
  async function fillExtracted(applicationId: number, data: { fullName: string | null; email: string | null; phone: string | null }) {
    const application = await repo.findApplication(applicationId);
    if (!application || application.stage === 'ANONYMIZED') return;
    const candidate = (await repo.findCandidate(application.candidateId)) ?? notFound('Ứng viên');
    if (candidate.anonymized) return;
    const fullName = application.stage === 'CONFIRMING' ? (data.fullName ?? candidate.fullName) : candidate.fullName;
    await repo.updateCandidate(candidate.id, { fullName, email: candidate.email ?? data.email, phone: candidate.phone ?? data.phone });
  }

  // AIE-04: ứng viên đã Loại hoặc Rút ở vị trí khác, chưa có hồ sơ ở vị trí này và không còn hồ sơ nào đang xử lý hoặc đã tuyển.
  async function talentPool(jobId: number) {
    const byCandidate = Map.groupBy(await repo.poolApplications(), (a) => a.candidateId);
    const pool = [];
    for (const [candidateId, apps] of byCandidate) {
      if (apps.some((a) => a.jobId === jobId || !POOL_STAGES.includes(a.stage))) continue;
      const source = apps.toSorted((a, b) => (b.endedAt ?? '').localeCompare(a.endedAt ?? ''))[0];
      const cv = (await repo.cvsOf(source.id))[0];
      if (cv) pool.push({ candidateId, fullName: source.fullName, sourceApplicationId: source.id, sourceJobTitle: source.jobTitle, endStage: source.stage, endReason: source.endReason, endedAt: source.endedAt, cvId: cv.id });
    }
    return pool;
  }

  // AIE-04: HR đã hỏi và ứng viên đồng ý ứng tuyển vị trí mới (chủ dự án chốt 18/11/2026). CV được sao thành file riêng của hồ sơ mới,
  // để quyền xem file và việc ẩn danh hồ sơ cũ không ảnh hưởng hồ sơ mới.
  async function addFromTalent(actor: Actor, input: { candidateId: number; sourceApplicationId: number; jobId: number }) {
    await assertOpenJob(input.jobId);
    const candidate = (await repo.findCandidate(input.candidateId)) ?? notFound('Ứng viên');
    if (candidate.anonymized) fail('VALIDATION', 'Ứng viên đã ẩn danh.');
    const cv = (await repo.cvsOf(input.sourceApplicationId))[0];
    const stored = cv ? await readStoredFile(cv.fileId) : undefined;
    if (!stored) return fail('VALIDATION', 'Hồ sơ cũ không còn CV.');
    const file = { buffer: await stored.read(), originalname: Buffer.from(stored.name, 'utf8').toString('latin1'), mimetype: stored.mime, size: stored.size } as UploadedFile;
    return tx(async () => {
      await repo.updateCandidate(candidate.id, { consentAt: nowStr() });
      const application = await createApplication(actor, candidate.id, input.jobId, file, 'NEW');
      await audit(actor, 'Thêm ứng viên từ kho hồ sơ', 'rec.candidate', candidate.id, null, { jobId: input.jobId, sourceApplicationId: input.sourceApplicationId });
      return application;
    });
  }

  // Quyền xem theo REC mục 2.2 và 2.3.
  async function applicationScope(actor: Actor): Promise<SQL | undefined> {
    const scope = actor.perms['rec.candidate']?.scope;
    if (scope === 'ALL') return undefined;
    if (scope === 'DEPT') return inArray(recJobs.departmentId, await actorDepartmentIds(actor));
    return repo.applicationsAssignedTo(actor.employeeId ?? 0, `${addDays(today(), -30)} 00:00:00`);
  }

  // Liên hệ, nguồn, ghi chú và thông tin cá nhân chỉ HR, Ban giám đốc thấy; Interviewer không thấy điểm AI, Manager chỉ thấy điểm đã xác nhận (BR-AIE-13).
  function visible<A extends { email: string | null; phone: string | null; source: string | null; note: string | null; aiScore: number | null; aiConfirmed: boolean }>(actor: Actor, row: A): A {
    const full = seesEverything(actor);
    const seesAi = full || (hasRole(actor, 'MANAGER') && row.aiConfirmed);
    const hidden = full ? {} : { email: null, phone: null, source: null, note: null, birthDate: null, address: null, expectedSalary: null, profileLink: null };
    return { ...row, ...hidden, aiScore: seesAi ? row.aiScore : null } as A;
  }

  // Điểm phỏng vấn cùng phạm vi thấy như điểm AI (REC mục 2.3).
  async function withScores<A extends Parameters<typeof visible>[1] & { id: number }>(actor: Actor, rows: A[]) {
    const seesScore = seesEverything(actor) || hasRole(actor, 'MANAGER');
    const scores = seesScore ? await repo.doneRoundScores(rows.map((r) => r.id)) : [];
    return rows.map((r) => ({ ...visible(actor, r), interviewScore: seesScore ? interviewScore(scores.filter((s) => s.applicationId === r.id)) : null }));
  }

  async function search(actor: Actor, filter: repo.CandidateFilter) {
    return withScores(actor, await repo.searchApplications(await applicationScope(actor), filter));
  }

  async function canSee(actor: Actor, applicationId: number) {
    return (await repo.searchApplications(await applicationScope(actor), { id: applicationId })).length > 0;
  }

  async function detail(actor: Actor, applicationId: number) {
    const row = (await repo.findApplicationView(applicationId)) ?? notFound('Hồ sơ');
    if (!(await canSee(actor, applicationId))) forbidden();
    return {
      ...visible(actor, row),
      cvs: await repo.cvsOf(applicationId),
      history: await repo.stageHistory(applicationId),
      interviews: await repo.interviewsOf(applicationId),
      otherApplications: seesEverything(actor) ? (await repo.applicationsOfCandidate(row.candidateId)).filter((a) => a.id !== applicationId) : [],
    };
  }

  // BR-REC-15.
  async function anonymizeExpired() {
    const months = setting<number>('rec.retention_months');
    for (const { id, candidateId } of await repo.expiredApplications(`${addDays(today(), -months * 30)} 23:59:59`)) {
      await tx(async () => {
        for (const cv of await repo.cvsOf(id)) await deleteFile(cv.fileId);
        await repo.deleteCvsOf(id);
        await repo.updateCandidate(candidateId, { ...PERSONAL_EMPTY, fullName: 'Đã ẩn danh', email: null, phone: null, note: null, anonymized: nowStr() });
        await repo.updateApplication(id, { stage: 'ANONYMIZED', aiScore: null, aiConfirmed: false, aiStale: false });
        await events.emit('rec.application.anonymized', { applicationId: id });
        await audit(SYSTEM, 'Ẩn danh ứng viên', 'rec.candidate', candidateId);
      });
    }
  }

  return { moveStage, create, attach, update, replaceCv, bulkUpload, confirm, fillExtracted, talentPool, addFromTalent, search, canSee, detail, visible, withScores, anonymizeExpired, applicationScope };
}
