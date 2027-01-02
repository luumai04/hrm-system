import { t } from '../../../shared/i18n/index.ts';
import { SYSTEM, type Actor } from '../../../shared/actor.ts';
import { audit } from '../../../shared/audit.ts';
import { addDays, nowStr, today } from '../../../shared/clock.ts';
import { tx } from '../../../shared/db.ts';
import { fail, forbidden, notFound } from '../../../shared/errors.ts';
import type { EventBus } from '../../../shared/events.ts';
import { checkFiles, deleteFile, readStoredFile, saveFile, type UploadedFile } from '../../../shared/files.ts';
import { setting } from '../../../shared/settings.ts';
import { actorDepartmentIds, has, hasRole, seesEverything } from '../../core/index.ts';
import type { EducationLevel } from '../../core/models/schema.ts';
import { applicationSubStatus, interviewScore, isOpenStage, MAX_BULK_CV, offerMachine, STAGE_LABELS, type ApplicationStage, type Outcome } from '../models/policy.ts';
import * as repo from '../models/rec.repo.ts';
import type { RecApplication } from '../models/schema.ts';
import { recScope } from './scope.ts';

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
  retainConsent?: boolean;
  note: string | null;
}

const NO_CONSENT_DAYS = 30;

const PERSONAL_EMPTY = { birthDate: null, gender: null, address: null, currentCompany: null, currentTitle: null, yearsExperience: null, educationLevel: null, school: null, major: null, expectedSalary: null, availableDate: null, profileLink: null, retainConsentAt: null };

// Thông tin AIE đọc được từ CV.
const FACT_KEYS = ['currentCompany', 'currentTitle', 'yearsExperience', 'educationLevel', 'school', 'major'] as const;
export interface ExtractedProfile {
  fullName: string | null;
  email: string | null;
  phone: string | null;
  currentCompany: string | null;
  currentTitle: string | null;
  yearsExperience: number | null;
  educationLevel: EducationLevel | null;
  school: string | null;
  major: string | null;
}

export type CandidateEnder = (actor: Actor, jobId: number) => Promise<void>;
export type CandidateService = ReturnType<typeof createCandidateService>;

const POOL_STAGES: ApplicationStage[] = ['REJECTED', 'WITHDRAWN'];

export function createCandidateService({ events }: { events: EventBus }) {
  const cvRule = () => ({ types: ['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'], maxMb: setting<number>('rec.cv_max_mb') });
  const cvMessage = () => t('CV phải là PDF hoặc DOCX, tối đa {setting} MB.', { setting: setting('rec.cv_max_mb') });

  async function moveStage(actor: Actor, application: RecApplication, to: ApplicationStage, reason?: string | null) {
    // Tag kết quả gắn với giai đoạn hiện tại, chuyển giai đoạn thì xóa (chốt 13/12/2026); về Phỏng vấn thì lấy lại theo vòng mới nhất.
    const outcome = to === 'INTERVIEW' ? await repo.latestRoundResult(application.id) : null;
    await repo.updateApplication(application.id, { stage: to, stageAt: nowStr(), outcome });
    await repo.addStageHistory({ applicationId: application.id, fromStage: application.stage, toStage: to, actorName: actor.name, reason });
    // Rời Đề nghị hoặc Đã tuyển thì thư mất hiệu lực; riêng sang Đã tuyển thì giữ thư đã gửi để ứng viên xác nhận.
    if (application.stage === 'OFFER' || application.stage === 'HIRED') await cancelActiveOffer(actor, application.id, to === 'HIRED');
  }

  // Chốt 17/12/2026.
  async function cancelActiveOffer(actor: Actor, applicationId: number, keepSent: boolean) {
    const offer = await repo.activeOfferOf(applicationId);
    if (!offer || (keepSent && offer.status === 'SENT')) return;
    await repo.updateOffer(offer.id, { status: offerMachine.next(offer.status, 'CANCEL') });
    await audit(actor, 'Hủy thư mời nhận việc', 'rec.pipeline', applicationId, offer.status, { offerId: offer.id });
  }

  async function assertOpenJob(jobId: number) {
    const job = (await repo.findJob(jobId)) ?? notFound('Vị trí');
    if (job.status !== 'OPEN') fail('VALIDATION', 'Chỉ vị trí đang tuyển mới nhận hồ sơ mới.');
  }

  // BR-REC-04: trùng ứng viên thì cảnh báo để HR chọn dùng hồ sơ có sẵn hoặc tạo mới.
  async function assertNoDuplicate(input: CandidateInput, confirmNew: boolean, exceptId?: number) {
    const duplicate = await repo.duplicateCandidate(input.email, input.phone, exceptId);
    if (duplicate && !confirmNew) {
      const via = duplicate.email === input.email ? 'email' : t('SĐT');
      fail('MSG-REC-02', t('Đã có ứng viên {fullName} với {via} này. Dùng hồ sơ có sẵn?', { fullName: duplicate.fullName, via }), 409, { candidateId: duplicate.id });
    }
  }

  async function createApplication(actor: Actor, candidateId: number, jobId: number, cv: UploadedFile, stage: ApplicationStage) {
    const existing = await repo.applicationOf(candidateId, jobId);
    if (existing) fail('MSG-REC-03', t('Ứng viên đã có hồ sơ ở vị trí này (giai đoạn {stage}).', { stage: t(STAGE_LABELS[existing.stage]) }));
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
      const { consent: _consent, retainConsent, ...fields } = input;
      const candidate = await repo.insertCandidate({ ...fields, consentAt: nowStr(), retainConsentAt: retainConsent ? nowStr() : null });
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

  async function update(actor: Actor, id: number, input: CandidateProfile & { fullName: string; email: string | null; phone: string | null; source: string | null; note: string | null; retainConsent?: boolean }) {
    const candidate = (await repo.findCandidate(id)) ?? notFound('Ứng viên');
    if (candidate.anonymized) fail('VALIDATION', 'Ứng viên đã ẩn danh.');
    // HR ghi nhận đồng ý lưu hồ sơ về sau, hoặc ứng viên rút lại đồng ý.
    const { retainConsent, ...fields } = input;
    const data = { ...fields, retainConsentAt: retainConsent ? (candidate.retainConsentAt ?? nowStr()) : null };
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
    if (files.length > MAX_BULK_CV) fail('VALIDATION', t('Mỗi lần chỉ tải tối đa {MAX_BULK_CV} CV, vui lòng chọn bớt.', { MAX_BULK_CV }));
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
    // Ứng viên tạm của chính hồ sơ này đã được AI điền email, SĐT (fillExtracted) nên không tính là trùng.
    if (!useCandidateId) await assertNoDuplicate(input, false, application.candidateId);
    const existing = useCandidateId ? await repo.applicationOf(useCandidateId, application.jobId) : null;
    if (existing) fail('MSG-REC-03', t('Ứng viên đã có hồ sơ ở vị trí này (giai đoạn {stage}).', { stage: t(STAGE_LABELS[existing.stage]) }));
    return tx(async () => {
      if (useCandidateId) {
        // Ứng viên tạm tạo từ tên file không còn hồ sơ nào thì bỏ, tránh rác trong kho ứng viên.
        await repo.updateApplication(applicationId, { candidateId: useCandidateId });
        if (!(await repo.applicationsOfCandidate(application.candidateId)).length) await repo.deleteCandidate(application.candidateId);
      }
      else {
        const { consent: _consent, retainConsent, ...fields } = input;
        await repo.updateCandidate(application.candidateId, { ...fields, consentAt: nowStr(), retainConsentAt: retainConsent ? nowStr() : null });
      }
      await moveStage(actor, application, 'NEW');
      await events.emit('rec.application.confirmed', { applicationId });
      return repo.findApplication(applicationId);
    });
  }

  // HR bỏ hồ sơ chờ xác nhận (ví dụ bấm Hủy sau khi AI đọc CV): chưa ghi nhận đồng ý nên xóa hẳn hồ sơ, file CV và kết quả AI đọc được (chốt 13/12/2026).
  async function discard(actor: Actor, applicationId: number) {
    const application = (await repo.findApplication(applicationId)) ?? notFound('Hồ sơ');
    if (application.stage !== 'CONFIRMING') fail('VALIDATION', 'Chỉ bỏ được hồ sơ đang chờ xác nhận.');
    await tx(async () => {
      for (const cv of await repo.cvsOf(applicationId)) await deleteFile(cv.fileId);
      await repo.deleteCvsOf(applicationId);
      await repo.deleteApplication(applicationId);
      if (!(await repo.applicationsOfCandidate(application.candidateId)).length) await repo.deleteCandidate(application.candidateId);
      await audit(actor, 'Bỏ hồ sơ chờ xác nhận', 'rec.candidate', applicationId);
    });
  }

  // AIE gửi lại thông tin trích được, không ghi đè điều HR đã nhập. Họ tên chỉ thay ở hồ sơ chờ xác nhận (tên tạm lấy từ tên file);
  // email, SĐT điền cho mọi hồ sơ còn trống để gửi thư mời, offer (AIE AC-01.12); công việc, kinh nghiệm, học vấn điền vào ô còn trống (chốt 13/12/2026).
  async function fillExtracted(applicationId: number, data: ExtractedProfile) {
    const application = await repo.findApplication(applicationId);
    if (!application || application.stage === 'ANONYMIZED') return;
    const candidate = (await repo.findCandidate(application.candidateId)) ?? notFound('Ứng viên');
    if (candidate.anonymized) return;
    const fullName = application.stage === 'CONFIRMING' ? (data.fullName ?? candidate.fullName) : candidate.fullName;
    const facts = Object.fromEntries(FACT_KEYS.map((key) => [key, candidate[key] ?? data[key] ?? null]));
    await repo.updateCandidate(candidate.id, { fullName, email: candidate.email ?? data.email, phone: candidate.phone ?? data.phone, ...facts });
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
  // Manager được phân phỏng vấn ở phòng khác cũng mở được hồ sơ của vòng đó (chốt 02/01/2027).
  const applicationScope = (actor: Actor) => recScope(actor, 'rec.candidate', { assigned: repo.applicationsAssignedTo(actor.employeeId ?? 0, `${addDays(today(), -30)} 00:00:00`), withDepartment: true });

  // Chốt 13/12/2026: người còn phiếu phỏng vấn chưa nộp ở hồ sơ nào thì chưa thấy điểm AI và điểm phỏng vấn của hồ sơ đó.
  const blindIds = async (actor: Actor) => new Set(actor.employeeId ? await repo.draftScorecardApplications(actor.employeeId) : []);
  const isBlind = async (actor: Actor, applicationId: number) => (await blindIds(actor)).has(applicationId);

  // Liên hệ, nguồn, ghi chú và thông tin cá nhân chỉ HR, Ban giám đốc thấy; người phỏng vấn không thấy điểm AI, Manager chỉ thấy điểm đã xác nhận (BR-AIE-13).
  function visible<A extends { email: string | null; phone: string | null; source: string | null; note: string | null; aiScore: number | null; aiConfirmed: boolean }>(actor: Actor, row: A, blind = false): A & { aiHidden: boolean } {
    const full = seesEverything(actor);
    const seesAi = !blind && (full || (hasRole(actor, 'MANAGER') && row.aiConfirmed));
    const hidden = full ? {} : { email: null, phone: null, source: null, note: null, birthDate: null, address: null, expectedSalary: null, profileLink: null };
    return { ...row, ...hidden, aiScore: seesAi ? row.aiScore : null, aiHidden: blind } as A & { aiHidden: boolean };
  }

  // Điểm phỏng vấn cùng phạm vi thấy như điểm AI (REC mục 2.3); trạng thái thư mời cùng phạm vi thấy như thư mời.
  async function withScores<A extends Parameters<typeof visible>[1] & Parameters<typeof applicationSubStatus>[0] & { id: number }>(actor: Actor, rows: A[]) {
    const seesScore = seesEverything(actor) || hasRole(actor, 'MANAGER');
    const scores = seesScore ? await repo.doneRoundScores(rows.map((r) => r.id)) : [];
    const blind = await blindIds(actor);
    const rounds = Map.groupBy(await repo.openRoundsOf(rows.filter((r) => r.stage === 'INTERVIEW').map((r) => r.id)), (r) => r.applicationId);
    const offers = Map.groupBy(await repo.offerStatusesOf(seesScore ? rows.filter((r) => r.stage === 'OFFER').map((r) => r.id) : []), (o) => o.applicationId);
    const subStatus = (r: A) => (r.stage === 'OFFER' && !seesScore ? null : applicationSubStatus(r, rounds.get(r.id) ?? [], offers.get(r.id)?.[0].status ?? null, nowStr()));
    return rows.map((r) => ({ ...visible(actor, r, blind.has(r.id)), subStatus: subStatus(r), interviewScore: seesScore && !blind.has(r.id) ? interviewScore(scores.filter((s) => s.applicationId === r.id)) : null }));
  }

  // Tag kết quả ở giai đoạn Sàng lọc do HR tự đặt; ở giai đoạn Phỏng vấn lấy theo kết quả vòng (chốt 13/12/2026).
  async function setOutcome(actor: Actor, applicationId: number, outcome: Outcome | null) {
    const application = (await repo.findApplication(applicationId)) ?? notFound('Hồ sơ');
    if (application.stage !== 'SCREENING') fail('VALIDATION', 'Chỉ đặt kết quả sàng lọc bằng tay ở giai đoạn Sàng lọc. Ở giai đoạn Phỏng vấn, kết quả lấy theo kết quả vòng phỏng vấn.');
    await repo.updateApplication(applicationId, { outcome });
    await audit(actor, 'Đặt kết quả sàng lọc', 'rec.candidate', applicationId, application.outcome, outcome);
    return repo.findApplication(applicationId);
  }

  async function search(actor: Actor, filter: repo.CandidateFilter) {
    return withScores(actor, await repo.searchApplications(await applicationScope(actor), filter));
  }

  async function canSee(actor: Actor, applicationId: number) {
    return (await repo.searchApplications(await applicationScope(actor), { id: applicationId })).length > 0;
  }

  // Chốt 17/12/2026: HR hoặc trưởng bộ phận của vị trí đang tuyển được chốt kết quả vòng.
  async function canRecordResult(actor: Actor, jobId: number) {
    if (has(actor, 'rec.interview', 'update')) return true;
    if (!hasRole(actor, 'MANAGER')) return false;
    return (await actorDepartmentIds(actor)).includes((await repo.findJob(jobId))!.departmentId);
  }

  async function detail(actor: Actor, applicationId: number) {
    const row = (await repo.findApplicationView(applicationId)) ?? notFound('Hồ sơ');
    if (!(await canSee(actor, applicationId))) forbidden();
    return {
      ...visible(actor, row, await isBlind(actor, applicationId)),
      canRecordResult: await canRecordResult(actor, row.jobId),
      cvs: await repo.cvsOf(applicationId),
      history: await repo.stageHistory(applicationId),
      interviews: await Promise.all((await repo.interviewsOf(applicationId)).map(async (i) => ({ ...i, mine: actor.employeeId !== null && (await repo.interviewerIds(i.id)).includes(actor.employeeId) }))),
      otherApplications: seesEverything(actor) ? (await repo.applicationsOfCandidate(row.candidateId)).filter((a) => a.id !== applicationId) : [],
    };
  }

  // BR-REC-15, Luật 91/2025/QH15 (chốt 13/12/2026): có đồng ý lưu thì giữ theo thời hạn cấu hình; không có thì ẩn danh, xóa CV và
  // dữ liệu AI sau NO_CONSENT_DAYS ngày, đủ để còn mở lại hồ sơ (BR-REC-16).
  async function anonymizeExpired() {
    const months = setting<number>('rec.retention_months');
    for (const { id, candidateId } of await repo.expiredApplications(`${addDays(today(), -months * 30)} 23:59:59`, `${addDays(today(), -NO_CONSENT_DAYS)} 23:59:59`)) {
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

  return { moveStage, create, attach, update, replaceCv, bulkUpload, confirm, discard, fillExtracted, talentPool, addFromTalent, search, canSee, detail, visible, withScores, blindIds, isBlind, setOutcome, canRecordResult, anonymizeExpired, applicationScope };
}
