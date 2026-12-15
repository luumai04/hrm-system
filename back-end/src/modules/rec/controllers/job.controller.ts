import { z } from 'zod';
import { blankToNull, controller, dateStr, id, idParam, optionalId, optionalText, parse } from '../../../shared/http.ts';
import type { HiringService } from '../services/hiring.service.ts';
import { educationLevel } from './schemas.ts';

const jobSchema = z.object({
  title: z.string().trim().min(1, 'Vui lòng nhập tiêu đề.').max(200),
  departmentId: id,
  positionId: id,
  quantity: z.coerce.number().int().min(1).max(100),
  description: optionalText(10000),
  requirements: optionalText(10000),
  benefits: optionalText(10000),
  deadline: blankToNull(dateStr),
  ownerId: optionalId,
  requestId: optionalId,
  workType: z.enum(['FULL_TIME', 'PART_TIME']).default('FULL_TIME'),
  workplace: optionalText(255),
  salaryMin: blankToNull(z.coerce.number().int().min(0, 'Mức lương không âm.')),
  salaryMax: blankToNull(z.coerce.number().int().min(0, 'Mức lương không âm.')),
  experience: optionalText(100),
  educationLevel: blankToNull(educationLevel),
});

const criterionSchema = z.object({
  name: z.string().trim().min(1, 'Vui lòng nhập tên tiêu chí.').max(100),
  groupName: z.string().trim().min(1, 'Vui lòng chọn nhóm.'),
  level: z.string().trim().min(1, 'Vui lòng nhập mức yêu cầu.').max(200),
  weight: z.coerce.number().int().min(1).max(100),
  kind: z.enum(['REQUIRED', 'PREFERRED']).default('PREFERRED'),
  interviewOnly: z.boolean().default(false),
});

const questionSchema = z.object({
  question: z.string().trim().min(1, 'Vui lòng nhập câu hỏi.').max(1000),
  expected: optionalText(1000),
});

const statusSchema = z.object({ action: z.enum(['OPEN', 'PAUSE', 'CLOSE']) });
const copySchema = z.object({ fromJobId: id });

// Tin tuyển dụng (JD) và tiêu chí đánh giá.
export function createJobController({ hiring }: { hiring: HiringService }) {
  return controller({
    async list(req, res) {
      res.json(await hiring.listJobs(req.user));
    },
    async create(req, res) {
      res.status(201).json(await hiring.createJob(req.user, parse(jobSchema, req.body)));
    },
    async detail(req, res) {
      res.json(await hiring.detail(req.user, idParam(req)));
    },
    async update(req, res) {
      res.json(await hiring.updateJob(req.user, idParam(req), parse(jobSchema, req.body)));
    },
    async changeStatus(req, res) {
      res.json(await hiring.changeJobStatus(req.user, idParam(req), parse(statusSchema, req.body).action));
    },
    async saveCriteria(req, res) {
      res.json(await hiring.saveCriteria(req.user, idParam(req), parse(z.array(criterionSchema), req.body)));
    },
    async saveQuestions(req, res) {
      res.json(await hiring.saveQuestions(req.user, idParam(req), parse(z.array(questionSchema), req.body)));
    },
    async copyCriteria(req, res) {
      res.json(await hiring.copyCriteria(req.user, idParam(req), parse(copySchema, req.body).fromJobId));
    },
  });
}

export type JobController = ReturnType<typeof createJobController>;
