import { z } from 'zod';
import { defineTool } from '../../../shared/agent-tool.ts';
import { addDays, today } from '../../../shared/clock.ts';
import { dateStr, id } from '../../../shared/http.ts';
import { employeeIdOf, hasRole, seesEverything } from '../../core/index.ts';
import type { ApplicationStage } from '../models/policy.ts';
import type { CandidateService } from '../services/candidate.service.ts';
import type { InterviewService } from '../services/interview.service.ts';
import type { JobService } from '../services/job.service.ts';
import type { PipelineService } from '../services/pipeline.service.ts';
import type { ScorecardService } from '../services/scorecard.service.ts';

interface Deps {
  jobs: JobService;
  candidates: CandidateService;
  pipeline: PipelineService;
  interviews: InterviewService;
  scorecards: ScorecardService;
}

// REC mục 9.1: chỉ mở tool Đọc. Email, SĐT ứng viên và điểm AI đã được service cắt theo vai trò (REC mục 2.3).
export function createRecTools({ jobs, candidates, pipeline, interviews, scorecards }: Deps) {
  const applicationRow = (a: Awaited<ReturnType<CandidateService['search']>>[number]) => ({
    applicationId: a.id,
    fullName: a.fullName,
    email: a.email ?? undefined,
    phone: a.phone ?? undefined,
    stage: a.stage,
    aiScore: a.aiScore ?? undefined,
    interviewScore: a.interviewScore ?? undefined,
  });

  return [
    defineTool({
      name: 'list_job_openings',
      description: 'Vị trí tuyển dụng người hỏi được xem: trạng thái, số lượng cần tuyển, hạn, số hồ sơ theo giai đoạn (HIRED là đã tuyển), kèm jobId.',
      kind: 'READ',
      fn: 'rec.job',
      action: 'view',
      input: z.object({}),
      async run(actor) {
        return (await jobs.listJobs(actor)).map((j) => ({ jobId: j.id, code: j.code, title: j.title, department: j.departmentName, status: j.status, quantity: j.quantity, deadline: j.deadline, owner: j.ownerName, stageCounts: j.stageCounts }));
      },
    }),
    // Chủ dự án chốt 25/12/2026: mở báo cáo cho trợ lý, cùng số liệu và quyền với trang Báo cáo tuyển dụng.
    defineTool({
      name: 'get_recruitment_report',
      description: 'Báo cáo hiệu quả tuyển dụng theo hồ sơ nộp trong khoảng ngày (mặc định 90 ngày gần nhất): số hồ sơ, đã tuyển, thời gian tuyển trung bình, phễu theo giai đoạn, thư mời nhận việc, nguồn ứng viên, lý do loại hoặc rút, từng vị trí. Chỉ tiêu và hạn của vị trí xem ở list_job_openings.',
      kind: 'READ',
      fn: 'rec.report',
      action: 'view',
      input: z.object({ from: dateStr.optional(), to: dateStr.optional(), jobId: id.optional() }),
      run: (_actor, input) => pipeline.report({ from: input.from ?? addDays(today(), -89), to: input.to ?? today(), jobId: input.jobId }),
    }),
    defineTool({
      name: 'get_pipeline_summary',
      description: 'Danh sách hồ sơ của một vị trí (jobId) theo giai đoạn, kèm điểm AI và điểm phỏng vấn nếu người hỏi được xem.',
      kind: 'READ',
      fn: 'rec.pipeline',
      action: 'view',
      input: z.object({ jobId: id }),
      async run(actor, { jobId }) {
        const job = await jobs.detail(actor, jobId);
        const board = await pipeline.board(actor, jobId);
        return { job: { code: job.code, title: job.title, status: job.status }, applications: board.applications.map(applicationRow) };
      },
    }),
    defineTool({
      name: 'search_candidates',
      description: 'Tìm hồ sơ ứng viên theo tên, vị trí (jobId) hoặc giai đoạn; trả tối đa 30 hồ sơ kèm applicationId.',
      kind: 'READ',
      fn: 'rec.candidate',
      action: 'view',
      input: z.object({ q: z.string().trim().max(100).optional(), jobId: id.optional(), stage: z.string().optional() }),
      async run(actor, input) {
        return (await candidates.search(actor, { q: input.q, jobId: input.jobId, stage: input.stage as ApplicationStage | undefined })).slice(0, 30).map(applicationRow);
      },
    }),
    defineTool({
      name: 'get_candidate_summary',
      description: 'Tóm tắt một hồ sơ ứng viên (applicationId): thông tin chính, giai đoạn, lịch sử giai đoạn, các vòng phỏng vấn. Giải thích điểm AI xem bằng get_evaluation_explanation.',
      kind: 'READ',
      fn: 'rec.candidate',
      action: 'view',
      input: z.object({ applicationId: id }),
      async run(actor, { applicationId }) {
        const { cvs: _files, otherApplications, interviews: rounds, ...detail } = await candidates.detail(actor, applicationId);
        // Interviewer không thấy kết luận của vòng (REC mục 2.3), chỉ thấy lịch.
        const seesResult = seesEverything(actor) || hasRole(actor, 'MANAGER');
        return {
          ...detail,
          interviews: rounds.map((r) => ({ round: r.round, name: r.name, startAt: r.startAt, status: r.status, ...(seesResult ? { result: r.result, note: r.note } : {}) })),
          otherApplications,
        };
      },
    }),
    defineTool({
      name: 'get_my_interviews',
      description: 'Lịch phỏng vấn người hỏi được phân công trong 30 ngày tới và các phiếu đánh giá phỏng vấn đã tới giờ mà chưa nộp.',
      kind: 'READ',
      fn: 'rec.interview',
      action: 'view',
      input: z.object({}),
      async run(actor) {
        const self = employeeIdOf(actor);
        const upcoming = (await interviews.list(actor, today(), addDays(today(), 30))).filter((i) => i.interviewerIds.includes(self));
        return {
          upcoming: upcoming.map(({ interviewerIds: _ids, ...i }) => i),
          scorecardsToSubmit: await scorecards.pendingScorecards(self),
        };
      },
    }),
  ];
}
