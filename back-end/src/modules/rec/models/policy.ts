import { t } from '../../../shared/i18n/index.ts';
import { addMinutes, round2 } from '../../../shared/clock.ts';
import { createStateMachine } from '../../../shared/state-machine.ts';

export type RequestReason = 'REPLACE' | 'EXPAND' | 'NEW';
// Trạng thái phụ của nhu cầu đang Chờ duyệt: HR soạn JD, người tạo xác nhận, rồi mới tới người duyệt (chốt 22/12/2026).
// Trạng thái chính vẫn là Chờ duyệt, Đã duyệt, Từ chối, Đã hủy, Hoàn thành của bộ duyệt chung; hết Chờ duyệt thì không còn trạng thái phụ.
// Đã xác nhận thì hết trạng thái phụ: chỉ còn Chờ duyệt như mọi đơn khác (hạn chế thêm trạng thái, chốt 22/12/2026).
export type RequestSubStatus = 'DRAFTING' | 'CONFIRMING';
export const REQUEST_SUB_LABELS: Record<RequestSubStatus, string> = {
  DRAFTING: 'Chờ HR soạn JD',
  CONFIRMING: 'Chờ người tạo xác nhận',
};
// Duyệt, từ chối, hủy đi qua bộ duyệt chung (core/approval.ts); ở đây là các bước trước khi tới người duyệt.
export const requestSubMachine = createStateMachine<RequestSubStatus, 'SUBMIT' | 'RETURN'>('Yêu cầu tuyển dụng', {
  SUBMIT: { from: ['DRAFTING'], to: 'CONFIRMING' },
  RETURN: { from: ['CONFIRMING'], to: 'DRAFTING' },
}, REQUEST_SUB_LABELS);

export type JobStatus = 'DRAFT' | 'OPEN' | 'PAUSED' | 'CLOSED';
export type ApplicationStage = 'CONFIRMING' | 'NEW' | 'SCREENING' | 'INTERVIEW' | 'OFFER' | 'HIRED' | 'REJECTED' | 'WITHDRAWN' | 'ANONYMIZED';
export type CriterionKind = 'REQUIRED' | 'PREFERRED';
export type InterviewMode = 'ONSITE' | 'ONLINE';
export type InterviewStatus = 'SCHEDULED' | 'DONE' | 'NO_SHOW' | 'CANCELLED';
// Kết quả vòng và tag kết quả của hồ sơ dùng chung 3 giá trị (chốt 13/12/2026).
export type InterviewResult = 'PASS' | 'FAIL' | 'CONSIDER';
export type Outcome = InterviewResult;
export const OUTCOME_LABELS: Record<Outcome, string> = { PASS: 'Đạt', FAIL: 'Không đạt', CONSIDER: 'Cân nhắc' };
export type QuestionSection = 'GENERAL' | 'SPECIFIC';
export type QuestionSource = 'JOB' | 'AI' | 'HR' | 'INTERVIEWER';
export type ScorecardStatus = 'DRAFT' | 'SUBMITTED';
export type Recommendation = 'PASS' | 'FAIL' | 'CONSIDER';

export const STAGE_LABELS: Record<ApplicationStage, string> = {
  CONFIRMING: 'Chờ xác nhận',
  NEW: 'Mới',
  SCREENING: 'Sàng lọc',
  INTERVIEW: 'Phỏng vấn',
  OFFER: 'Mời nhận việc',
  HIRED: 'Đã tuyển',
  REJECTED: 'Không trúng tuyển',
  WITHDRAWN: 'Ứng viên rút hồ sơ',
  ANONYMIZED: 'Đã ẩn danh',
};

// REC mục 6.5.
export const jobMachine = createStateMachine<JobStatus, 'OPEN' | 'PAUSE' | 'CLOSE'>('Vị trí', {
  OPEN: { from: ['DRAFT', 'PAUSED'], to: 'OPEN' },
  PAUSE: { from: ['OPEN'], to: 'PAUSED' },
  CLOSE: { from: ['DRAFT', 'OPEN', 'PAUSED'], to: 'CLOSED' },
}, { DRAFT: 'Nháp', OPEN: 'Đang tuyển', PAUSED: 'Tạm dừng', CLOSED: 'Đã đóng' });

export const interviewMachine = createStateMachine<InterviewStatus, 'COMPLETE' | 'NO_SHOW' | 'CANCEL' | 'RESCHEDULE' | 'REOPEN'>('Vòng phỏng vấn', {
  COMPLETE: { from: ['SCHEDULED'], to: 'DONE' },
  NO_SHOW: { from: ['SCHEDULED'], to: 'NO_SHOW' },
  CANCEL: { from: ['SCHEDULED'], to: 'CANCELLED' },
  RESCHEDULE: { from: ['SCHEDULED'], to: 'SCHEDULED' },
  // HR mở lại phiếu sau khi đã chốt vòng: kết quả vòng quay về chờ chốt lại (chốt 13/12/2026).
  REOPEN: { from: ['DONE'], to: 'SCHEDULED' },
}, { SCHEDULED: 'Đã lên lịch', DONE: 'Hoàn thành', NO_SHOW: 'Ứng viên vắng', CANCELLED: 'Đã hủy' });

export const scorecardMachine = createStateMachine<ScorecardStatus, 'SUBMIT' | 'REOPEN'>('Phiếu đánh giá phỏng vấn', {
  SUBMIT: { from: ['DRAFT'], to: 'SUBMITTED' },
  REOPEN: { from: ['SUBMITTED'], to: 'DRAFT' },
}, { DRAFT: 'Chưa nộp', SUBMITTED: 'Đã nộp' });

// BR-REC-11: pipeline tiến hoặc lùi đúng 1 bước.
// Tải nhiều CV: chốt tối đa 10 file mỗi lần (15/12/2026), vì HR xác nhận lần lượt từng hồ sơ và AI đọc từng CV một.
export const MAX_BULK_CV = 10;

export const PIPELINE: ApplicationStage[] = ['NEW', 'SCREENING', 'INTERVIEW', 'OFFER', 'HIRED'];
export const ENDED: ApplicationStage[] = ['REJECTED', 'WITHDRAWN'];
export const isOpenStage = (stage: ApplicationStage) => PIPELINE.includes(stage) && stage !== 'HIRED';

export function moveDirection(from: ApplicationStage, to: ApplicationStage): 'FORWARD' | 'BACK' | null {
  const start = PIPELINE.indexOf(from);
  const end = PIPELINE.indexOf(to);
  if (start < 0 || end < 0) return null;
  if (end === start + 1) return 'FORWARD';
  return end === start - 1 && from !== 'HIRED' ? 'BACK' : null;
}

export interface CriterionInput {
  name: string;
  groupName: string;
  level: string;
  weight: number;
  kind: 'REQUIRED' | 'PREFERRED';
  interviewOnly?: boolean;
}

// BR-REC-03: 1 đến 20 tiêu chí, tên duy nhất, tổng trọng số 100.
export function criteriaProblem(items: { name: string; weight: number; interviewOnly?: boolean }[]) {
  if (!items.length || items.length > 20) return t('Bộ tiêu chí gồm 1 đến 20 tiêu chí.');
  if (new Set(items.map((i) => i.name.trim().toLowerCase())).size !== items.length) return t('Tên tiêu chí phải khác nhau.');
  const total = items.reduce((sum, i) => sum + i.weight, 0);
  if (total !== 100) return t('Tổng trọng số hiện là {total}%, phải bằng 100%.', { total });
  // Chốt 13/12/2026: AI chấm CV trên các tiêu chí không có cờ "Chỉ PV", nên phải còn ít nhất một tiêu chí như vậy.
  return items.every((i) => i.interviewOnly) ? t('Cần ít nhất 1 tiêu chí đánh giá được từ CV (không đánh dấu "Chỉ PV").') : null;
}

// BR-REC-10.
// Chốt 13/12/2026: "Chưa đánh giá được" bỏ khỏi mẫu số; điểm phiếu chia lại theo trọng số các tiêu chí đã đánh giá.
export interface ScoreItem {
  score: number | null;
  unrated: boolean;
  weight: number;
  kind: CriterionKind;
}
const rated = <T extends ScoreItem>(items: T[]) => items.filter((i): i is T & { score: number } => i.score !== null && !i.unrated);
export function scorecardScore(items: ScoreItem[]) {
  const done = rated(items);
  const weight = done.reduce((sum, i) => sum + i.weight, 0);
  return weight ? round2((done.reduce((sum, i) => sum + (i.score / 5) * i.weight, 0) * 100) / weight) : null;
}
// "Đã đánh giá x/y"; tiêu chí bắt buộc chưa đánh giá được thì cần xác minh.
export const scorecardCoverage = (items: ScoreItem[]) => ({ rated: rated(items).length, total: items.length, needsCheck: items.some((i) => i.kind === 'REQUIRED' && i.unrated) });
// Chốt 13/12/2026: mỗi điểm phải có ghi chú bằng chứng; phiếu nộp phải đủ kết luận.
export function scorecardProblem(items: (ScoreItem & { criterionName: string; note: string | null })[], comment: string | null, recommendation: string | null) {
  const missing = items.find((i) => i.score === null && !i.unrated);
  if (missing) return t('Chưa chấm tiêu chí "{criterionName}". Chọn điểm 1–5 hoặc "Chưa đánh giá được".', { criterionName: missing.criterionName });
  const noNote = rated(items).find((i) => !i.note?.trim());
  if (noNote) return t('Tiêu chí "{criterionName}" cần ghi chú dẫn chứng cho điểm đã chấm.', { criterionName: noNote.criterionName });
  if (!comment?.trim()) return t('Vui lòng nhập nhận xét chung.');
  if (!recommendation) return t('Vui lòng chọn đề xuất.');
  return null;
}
const averageScore = (scores: number[]) => (scores.length ? round2(scores.reduce((sum, s) => sum + s, 0) / scores.length) : null);
// BR-REC-10: mỗi dòng là một vòng Hoàn thành ghép phiếu đã nộp (score null khi vòng không có phiếu nào).
export function interviewScore(rows: { round: number; score: number | null }[]) {
  const latest = Math.max(...rows.map((r) => r.round));
  return averageScore(rows.flatMap((r) => (r.round === latest && r.score !== null ? [r.score] : [])));
}
export const failsRequired = (items: ScoreItem[]) => rated(items).some((i) => i.kind === 'REQUIRED' && i.score <= 2);

// --- REC-04: gợi ý khung giờ phỏng vấn ------------------------------------------

const toMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const toTime = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

interface SlotInput {
  dates: string[];
  employeeIds: number[];
  windows: { employeeId: number; date: string; start: string; end: string }[];
  busy: { employeeId: number; startAt: string; durationMinutes: number }[];
  durationMinutes: number;
  stepMinutes: number;
  notBefore: string;
  limit: number;
}

// Khung giờ cả nhóm cùng rảnh: mọi interviewer có mặt trọn khung (trong ca, ngoài giờ nghỉ) và không vướng vòng phỏng vấn khác.
export function freeSlots({ dates, employeeIds, windows, busy, durationMinutes, stepMinutes, notBefore, limit }: SlotInput) {
  const slots: { startAt: string; endAt: string }[] = [];
  for (const date of dates) {
    for (let start = 0; start + durationMinutes <= 24 * 60 && slots.length < limit; start += stepMinutes) {
      const end = start + durationMinutes;
      const startAt = `${date} ${toTime(start)}:00`;
      if (startAt < notBefore) continue;
      const free = employeeIds.every(
        (id) =>
          windows.some((w) => w.employeeId === id && w.date === date && toMinutes(w.start) <= start && end <= toMinutes(w.end)) &&
          !busy.some((b) => {
            if (b.employeeId !== id || b.startAt.slice(0, 10) !== date) return false;
            const from = toMinutes(b.startAt.slice(11, 16));
            return from < end && start < from + b.durationMinutes;
          }),
      );
      if (free) slots.push({ startAt, endAt: `${date} ${toTime(end)}:00` });
    }
  }
  return slots;
}

// --- REC-06: thư mời phỏng vấn và thư mời nhận việc ----------------------------

export type OfferContract = 'PROBATION' | 'FIXED_TERM' | 'INDEFINITE';
export type OfferStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'SENT' | 'ACCEPTED' | 'DECLINED' | 'EXPIRED' | 'CANCELLED';
export const OFFER_CONTRACTS: Record<OfferContract, string> = { PROBATION: 'Thử việc', FIXED_TERM: 'Xác định thời hạn', INDEFINITE: 'Không xác định thời hạn' };

// Trạng thái phụ của hồ sơ, suy ra từ vòng phỏng vấn, thư mời và hồ sơ nhân viên (chốt 02/01/2027).
// Giai đoạn Mới, Chờ xác nhận và hồ sơ đã kết thúc không có.
export type SubStatusCode = Outcome | Exclude<OfferStatus, 'CANCELLED'> | 'WAIT_RESULT' | 'NO_ROUND' | 'SCHEDULED' | 'WAIT_CLOSING' | 'NO_OFFER' | 'WAIT_EMPLOYEE' | 'EMPLOYEE';
export interface SubStatus {
  code: SubStatusCode;
  at?: string;
}
// openRounds: các vòng còn ở trạng thái Đã lên lịch; offer: thư mời mới nhất của lần Mời nhận việc hiện tại.
export function applicationSubStatus(app: { stage: ApplicationStage; outcome: Outcome | null; employeeId: number | null }, openRounds: { startAt: string; durationMinutes: number }[], offer: OfferStatus | null, now: string): SubStatus | null {
  if (app.stage === 'SCREENING') return { code: app.outcome ?? 'WAIT_RESULT' };
  if (app.stage === 'INTERVIEW') {
    if (openRounds.some((r) => addMinutes(r.startAt, r.durationMinutes) <= now)) return { code: 'WAIT_CLOSING' };
    const next = openRounds.map((r) => r.startAt).sort()[0];
    return next ? { code: 'SCHEDULED', at: next } : { code: app.outcome ?? 'NO_ROUND' };
  }
  if (app.stage === 'OFFER') return { code: !offer || offer === 'CANCELLED' ? 'NO_OFFER' : offer };
  if (app.stage === 'HIRED') return { code: app.employeeId ? 'EMPLOYEE' : 'WAIT_EMPLOYEE' };
  return null;
}

// Duyệt và trả lại đi qua bộ duyệt (core/approval.ts); ở đây là các bước sau đó.
export const offerMachine = createStateMachine<OfferStatus, 'SEND' | 'ACCEPT' | 'DECLINE' | 'EXPIRE' | 'CANCEL'>('Thư mời nhận việc', {
  ACCEPT: { from: ['SENT'], to: 'ACCEPTED' },
  DECLINE: { from: ['SENT'], to: 'DECLINED' },
  EXPIRE: { from: ['SENT'], to: 'EXPIRED' },
  SEND: { from: ['APPROVED'], to: 'SENT' },
  CANCEL: { from: ['PENDING', 'APPROVED', 'SENT'], to: 'CANCELLED' },
}, { PENDING: 'Chờ duyệt', APPROVED: 'Đã duyệt, chờ gửi', REJECTED: 'Người duyệt trả lại', SENT: 'Đã gửi, chờ phản hồi', ACCEPTED: 'Đã nhận', DECLINED: 'Đã từ chối', EXPIRED: 'Hết hạn', CANCELLED: 'Đã hủy' });

// Thay {bien} trong mẫu; biến không có giá trị giữ nguyên để HR thấy mà sửa trước khi gửi.
export const fillTemplate = (template: string, vars: Record<string, string>) => template.replace(/\{(\w+)\}/g, (match, key: string) => vars[key] ?? match);

// RFC 5545: thoát \ ; , và xuống dòng trong giá trị chữ.
const icsText = (text: string) => text.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
// Giờ Việt Nam là UTC+7 cố định, đổi sang UTC để mọi ứng dụng lịch hiểu đúng mà không cần khối VTIMEZONE.
const icsTime = (vnTime: string) => {
  const utc = new Date(`${vnTime.replace(' ', 'T')}+07:00`).toISOString();
  return `${utc.slice(0, 19).replace(/[-:]/g, '')}Z`;
};

export function buildIcs(event: { uid: string; startAt: string; endAt: string; summary: string; location: string; description: string; stamp: string }) {
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//HRM//Tuyen dung//VI',
    'METHOD:REQUEST',
    'BEGIN:VEVENT',
    `UID:${event.uid}`,
    `DTSTAMP:${icsTime(event.stamp)}`,
    `DTSTART:${icsTime(event.startAt)}`,
    `DTEND:${icsTime(event.endAt)}`,
    `SUMMARY:${icsText(event.summary)}`,
    `LOCATION:${icsText(event.location)}`,
    `DESCRIPTION:${icsText(event.description)}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
}

// --- REC-07: báo cáo hiệu quả tuyển dụng -----------------------------------------

interface ReportApplication {
  id: number;
  jobId: number;
  jobTitle: string;
  source: string | null;
  stage: ApplicationStage;
  endReason: string | null;
  aiScore: number | null;
  aiConfirmed: boolean;
  createdAt: string;
}

const FUNNEL: ApplicationStage[] = ['NEW', 'SCREENING', 'INTERVIEW', 'OFFER', 'HIRED'];
const daysBetween = (from: string, to: string) => (Date.parse(`${to.slice(0, 10)}T00:00:00Z`) - Date.parse(`${from.slice(0, 10)}T00:00:00Z`)) / 86_400_000;
const average = (values: number[]) => (values.length ? round2(values.reduce((a, b) => a + b, 0) / values.length) : null);
const rate = (part: number, whole: number) => (whole ? round2((part / whole) * 100) : null);

// Hồ sơ "đã qua" một giai đoạn khi bước xa nhất từng tới (đang ở hoặc trong lịch sử) không trước giai đoạn đó.
// Hồ sơ bị loại, rút vẫn giữ bước xa nhất; mọi hồ sơ đã qua bước Mới trừ khi còn Chờ xác nhận.
function reached(app: ReportApplication, history: { toStage: ApplicationStage }[], stage: ApplicationStage) {
  const furthest = Math.max(...[app.stage, ...history.map((h) => h.toStage)].map((s) => FUNNEL.indexOf(s)));
  const at = app.stage === 'CONFIRMING' && furthest < 0 ? -1 : Math.max(furthest, 0);
  return at >= FUNNEL.indexOf(stage);
}

export function recruitmentReport(apps: ReportApplication[], history: { applicationId: number; toStage: ApplicationStage; at: string }[], offers: { applicationId: number; status: OfferStatus }[]) {
  const historyOf = Map.groupBy(history, (h) => h.applicationId);
  const hiredAt = (app: ReportApplication) => historyOf.get(app.id)?.find((h) => h.toStage === 'HIRED')?.at;
  const passed = (app: ReportApplication, stage: ApplicationStage) => reached(app, historyOf.get(app.id) ?? [], stage);
  const daysToHire = (list: ReportApplication[]) => average(list.flatMap((a) => (hiredAt(a) ? [daysBetween(a.createdAt, hiredAt(a)!)] : [])));
  const hired = apps.filter((a) => passed(a, 'HIRED'));

  const offerCount = (status: OfferStatus) => offers.filter((o) => o.status === status).length;
  const answered = offerCount('ACCEPTED') + offerCount('DECLINED') + offerCount('EXPIRED');

  const bySource = Map.groupBy(apps, (a) => a.source || 'Không rõ');
  const byJob = Map.groupBy(apps, (a) => a.jobId);
  const ended = apps.filter((a) => (a.stage === 'REJECTED' || a.stage === 'WITHDRAWN') && a.endReason);
  const reasons = Map.groupBy(ended, (a) => `${a.stage}|${a.endReason}`);
  const scored = apps.filter((a) => a.aiConfirmed && a.aiScore !== null);
  const outcomeOf = (a: ReportApplication) => (passed(a, 'HIRED') ? 'HIRED' : a.stage === 'REJECTED' || a.stage === 'WITHDRAWN' ? 'ENDED' : 'OPEN');

  return {
    total: apps.length,
    hired: hired.length,
    avgDaysToHire: daysToHire(apps),
    funnel: FUNNEL.map((stage) => {
      const count = apps.filter((a) => passed(a, stage)).length;
      return { stage, label: t(STAGE_LABELS[stage]), count, rate: rate(count, apps.length) };
    }),
    offers: { sent: offers.length, accepted: offerCount('ACCEPTED'), declined: offerCount('DECLINED'), expired: offerCount('EXPIRED'), pending: offerCount('SENT'), acceptRate: rate(offerCount('ACCEPTED'), answered) },
    sources: [...bySource.entries()]
      .map(([source, list]) => ({ source, applications: list.length, interviewed: list.filter((a) => passed(a, 'INTERVIEW')).length, hired: list.filter((a) => passed(a, 'HIRED')).length }))
      .map((s) => ({ ...s, hireRate: rate(s.hired, s.applications) }))
      .sort((a, b) => b.hired - a.hired || b.applications - a.applications),
    endReasons: [...reasons.values()].map((list) => ({ stage: list[0].stage, reason: list[0].endReason!, count: list.length })).sort((a, b) => b.count - a.count),
    // Điểm AI chỉ tính lượt HR đã xác nhận; đặt cạnh kết quả tuyển cuối cùng để xem AI có chọn đúng người không.
    ai: (['HIRED', 'ENDED', 'OPEN'] as const).map((outcome) => {
      const list = scored.filter((a) => outcomeOf(a) === outcome);
      return { outcome, count: list.length, avgScore: average(list.map((a) => a.aiScore!)) };
    }),
    jobs: [...byJob.values()].map((list) => ({
      jobId: list[0].jobId,
      jobTitle: list[0].jobTitle,
      applications: list.length,
      interviewed: list.filter((a) => passed(a, 'INTERVIEW')).length,
      offered: list.filter((a) => passed(a, 'OFFER')).length,
      hired: list.filter((a) => passed(a, 'HIRED')).length,
      avgDaysToHire: daysToHire(list),
    })),
  };
}
