import { t } from '../../../shared/i18n/index.ts';
import type { Actor } from '../../../shared/actor.ts';
import { audit } from '../../../shared/audit.ts';
import { addMinutes, eachDay, nowStr, today } from '../../../shared/clock.ts';
import { tx } from '../../../shared/db.ts';
import { fail, forbidden, notFound } from '../../../shared/errors.ts';
import type { Notifier } from '../../../shared/notifier.ts';
import { setting } from '../../../shared/settings.ts';
import type { CoreApi } from '../../core/index.ts';
import type { CandidateService } from './candidate.service.ts';
import { freeSlots, interviewMachine, type InterviewMode, type InterviewResult } from '../models/policy.ts';
import type { AvailabilityPort } from '../ports.ts';
import * as repo from '../models/rec.repo.ts';
import type { RecInterview } from '../models/schema.ts';
import { hasHappened, missingCards, refreshOutcome } from './interview-round.ts';
import { recScope } from './scope.ts';

export interface InterviewInput {
  name: string;
  startAt: string;
  durationMinutes: number;
  mode: InterviewMode;
  location: string | null;
  link: string | null;
  interviewerIds: number[];
  force: boolean;
}

interface Deps {
  core: CoreApi;
  notifier: Notifier;
  candidates: CandidateService;
  availability: AvailabilityPort;
}

const SUGGEST_MAX_DAYS = 14;
const SUGGEST_STEP = 30;
const SUGGEST_LIMIT = 24;

export type InterviewService = ReturnType<typeof createInterviewService>;

// Lịch phỏng vấn: gợi ý khung giờ, xếp, đổi, hủy vòng và chốt kết quả vòng.
export function createInterviewService({ core, notifier, candidates, availability }: Deps) {
  async function assertInterviewers(interviewerIds: number[]) {
    if (!interviewerIds.length) fail('VALIDATION', 'Chọn ít nhất 1 người phỏng vấn.');
    const allowed = (await core.interviewerCandidates()).map((c) => c.employeeId);
    if (interviewerIds.some((id) => !allowed.includes(id))) fail('VALIDATION', 'Người phỏng vấn phải là tài khoản hoạt động có vai trò Interviewer, Manager hoặc HR.');
  }

  // REC-04: khung giờ cả nhóm interviewer cùng rảnh, dựa trên ca làm, đơn nghỉ, Onsite (cả đơn đang chờ) và các vòng đã có.
  async function suggest(input: { interviewerIds: number[]; durationMinutes: number; from: string; to: string }) {
    await assertInterviewers(input.interviewerIds);
    const dates = eachDay(input.from < today() ? today() : input.from, input.to);
    if (!dates.length) fail('VALIDATION', 'Khoảng ngày không hợp lệ.');
    if (dates.length > SUGGEST_MAX_DAYS) fail('VALIDATION', t('Gợi ý trong tối đa {SUGGEST_MAX_DAYS} ngày.', { SUGGEST_MAX_DAYS }));
    const [from, to] = [dates[0], dates.at(-1)!];
    const windows = await availability.workingWindows(input.interviewerIds, from, to);
    const busy = await repo.scheduledOf(input.interviewerIds, from, to);
    const slots = freeSlots({ dates, employeeIds: input.interviewerIds, windows, busy, durationMinutes: input.durationMinutes, stepMinutes: SUGGEST_STEP, notBefore: nowStr(), limit: SUGGEST_LIMIT });
    // Người không có giờ làm nào trong khoảng ngày (nghỉ dài, chưa có lịch) là lý do thường gặp khi không có gợi ý.
    const absent = input.interviewerIds.filter((id) => !windows.some((w) => w.employeeId === id));
    const names = await core.employeeNames(absent);
    return { slots, unavailable: absent.map((id) => names.get(id) ?? '') };
  }

  // BR-REC-07.
  async function assertInterview(input: InterviewInput, exceptId?: number) {
    await assertInterviewers(input.interviewerIds);
    if (input.mode === 'ONSITE' && !input.location) fail('VALIDATION', 'Phỏng vấn trực tiếp bắt buộc có địa điểm.');
    if (input.mode === 'ONLINE' && !input.link) fail('VALIDATION', 'Phỏng vấn online bắt buộc có đường dẫn.');
    if (input.force) return;
    const [clash] = await repo.conflictingInterviews(input.interviewerIds, input.startAt, input.durationMinutes, exceptId);
    if (clash) {
      const end = addMinutes(clash.startAt, clash.durationMinutes).slice(11, 16);
      fail('MSG-REC-07', t('{fullName} đã có lịch phỏng vấn {startAt}–{end} cùng ngày. Vẫn lưu?', { fullName: clash.fullName, startAt: clash.startAt.slice(11, 16), end }), 409);
    }
  }

  const noticeTo = (employeeIds: number[], title: string, body: string) =>
    notifier.toEmployees(employeeIds, () => ({ code: 'NTF-REC-03', title, body, link: '/tuyen-dung/phong-van', email: true }));

  async function create(actor: Actor, applicationId: number, input: InterviewInput) {
    const application = (await repo.findApplication(applicationId)) ?? notFound('Hồ sơ');
    if (application.stage !== 'INTERVIEW') fail('VALIDATION', 'Chỉ tạo lịch khi hồ sơ ở giai đoạn Phỏng vấn.');
    await assertInterview(input);
    return tx(async () => {
      const round = (await repo.interviewsOf(applicationId)).length + 1;
      const { interviewerIds, force: _force, ...fields } = input;
      const row = await repo.insertInterview({ ...fields, applicationId, round }, interviewerIds);
      await audit(actor, 'Tạo lịch phỏng vấn', 'rec.interview', row.id, null, input);
      await noticeTo(interviewerIds, 'Bạn được phân công phỏng vấn', `${input.name}, ${input.startAt.slice(0, 16)}`);
      return row;
    });
  }

  async function update(actor: Actor, id: number, input: InterviewInput) {
    const row = (await repo.findInterview(id)) ?? notFound('Vòng phỏng vấn');
    interviewMachine.next(row.status, 'RESCHEDULE');
    await assertInterview(input, id);
    return tx(async () => {
      const { interviewerIds, force: _force, ...fields } = input;
      await repo.updateInterview(id, fields);
      await repo.replaceInterviewers(id, interviewerIds);
      for (const card of await repo.scorecardsOfInterview(id)) if (card.status === 'DRAFT' && !interviewerIds.includes(card.employeeId)) await repo.deleteScorecard(card.id);
      await audit(actor, 'Đổi lịch phỏng vấn', 'rec.interview', id, row, input);
      await noticeTo(interviewerIds, 'Lịch phỏng vấn đã thay đổi', `${input.name}, ${input.startAt.slice(0, 16)}`);
      return repo.findInterview(id);
    });
  }

  async function cancelInterview(actor: Actor | null, row: RecInterview, reason: string) {
    await repo.updateInterview(row.id, { status: interviewMachine.next(row.status, 'CANCEL'), cancelReason: reason });
    await noticeTo(await repo.interviewerIds(row.id), 'Vòng phỏng vấn đã hủy', reason);
    if (actor) await audit(actor, 'Hủy lịch phỏng vấn', 'rec.interview', row.id, row.status, { reason });
  }

  const cancel = async (actor: Actor, id: number, reason: string) => cancelInterview(actor, (await repo.findInterview(id)) ?? notFound('Vòng phỏng vấn'), reason);

  // F06.4, BR-REC-08. Chốt 13/12/2026: còn phiếu chưa nộp thì HR chỉ chốt được khi ghi rõ lý do.
  async function recordResult(actor: Actor, id: number, input: { result: InterviewResult; note: string | null; force: boolean; forceReason?: string | null }) {
    const row = (await repo.findInterview(id)) ?? notFound('Vòng phỏng vấn');
    const application = (await repo.findApplication(row.applicationId))!;
    if (!(await candidates.canRecordResult(actor, application.jobId))) forbidden('Chỉ HR hoặc trưởng bộ phận đang tuyển được chốt kết quả vòng.');
    if (!hasHappened(row)) fail('VALIDATION', 'Chỉ ghi kết quả sau giờ phỏng vấn.');
    const status = interviewMachine.next(row.status, 'COMPLETE');
    const missing = await missingCards(id);
    if (missing.length) {
      if (!input.force) fail('NEEDS_CONFIRM', t('Còn {n} phiếu đánh giá phỏng vấn chưa nộp. Chốt kết quả khi thiếu phiếu cần ghi rõ lý do.', { n: missing.length }), 409);
      if (!input.forceReason) fail('VALIDATION', 'Vui lòng ghi rõ lý do chốt kết quả khi còn thiếu phiếu đánh giá phỏng vấn.');
    }
    const forceReason = missing.length ? (input.forceReason ?? null) : null;
    await tx(async () => {
      await repo.updateInterview(id, { status, result: input.result, note: input.note, forceReason });
      await audit(actor, missing.length ? 'Chốt kết quả phỏng vấn khi thiếu phiếu' : 'Ghi kết quả phỏng vấn', 'rec.interview', id, row.status, { result: input.result, note: input.note, forceReason, missing });
      await refreshOutcome(row.applicationId);
    });
    return repo.findInterview(id);
  }

  async function markNoShow(actor: Actor, id: number) {
    const row = (await repo.findInterview(id)) ?? notFound('Vòng phỏng vấn');
    if (!hasHappened(row)) fail('VALIDATION', 'Chỉ đánh dấu vắng sau giờ phỏng vấn.');
    await repo.updateInterview(id, { status: interviewMachine.next(row.status, 'NO_SHOW') });
    await audit(actor, 'Đánh dấu ứng viên vắng', 'rec.interview', id);
    return repo.findInterview(id);
  }

  // REC mục 2.2: Manager xem lịch của phòng ban và các vòng mình được phân công ở phòng khác.
  const interviewScope = (actor: Actor) => recScope(actor, 'rec.interview', { assigned: repo.interviewsAssignedTo(actor.employeeId ?? 0), withDepartment: true });

  async function list(actor: Actor, from: string, to: string) {
    const rows = await repo.listInterviews(await interviewScope(actor), from, to);
    return Promise.all(rows.map(async (r) => ({ ...r, interviewerIds: await repo.interviewerIds(r.id) })));
  }

  // NTF-REC-04.
  async function runReminders() {
    for (const interview of await repo.dueReminders(addMinutes(nowStr(), setting('rec.reminder_minutes')))) {
      await notifier.toEmployees(await repo.interviewerIds(interview.id), () => ({ code: 'NTF-REC-04', title: t('Sắp đến giờ phỏng vấn: {name}', { name: interview.name }), body: interview.startAt.slice(0, 16), link: '/tuyen-dung/phong-van' }));
      await repo.updateInterview(interview.id, { reminded: nowStr() });
    }
  }

  return {
    // Người có thể được chọn làm interviewer (CORE quyết định).
    interviewers: core.interviewerCandidates,
    suggest,
    create,
    update,
    cancel,
    cancelInterview,
    recordResult,
    markNoShow,
    list,
    runReminders,
  };
}
