import { nowStr } from '../../../shared/clock.ts';
import * as repo from '../models/rec.repo.ts';
import type { RecInterview } from '../models/schema.ts';

// Phần chung của lịch phỏng vấn và phiếu đánh giá về một vòng.
export const hasHappened = (i: RecInterview) => i.startAt <= nowStr();

// Người phỏng vấn chưa nộp phiếu của vòng.
export async function missingCards(interviewId: number) {
  const submitted = (await repo.scorecardsOfInterview(interviewId)).filter((c) => c.status === 'SUBMITTED').map((c) => c.employeeId);
  return (await repo.interviewerIds(interviewId)).filter((id) => !submitted.includes(id));
}

// Tag kết quả của hồ sơ ở giai đoạn Phỏng vấn = kết quả vòng Hoàn thành mới nhất (chốt 13/12/2026).
export async function refreshOutcome(applicationId: number) {
  const application = await repo.findApplication(applicationId);
  if (application?.stage === 'INTERVIEW') await repo.updateApplication(applicationId, { outcome: await repo.latestRoundResult(applicationId) });
}
