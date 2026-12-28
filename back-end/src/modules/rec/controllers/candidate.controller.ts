import { z } from 'zod';
import { blankToNull, controller, dateStr, id, idParam, optionalId, optionalText, parse, queryOf } from '../../../shared/http.ts';
import type { ApplicationStage } from '../models/policy.ts';
import type { CandidateService } from '../services/candidate.service.ts';
import { educationLevel } from './schemas.ts';

const outcomeSchema = z.enum(['PASS', 'FAIL', 'CONSIDER']);

const bool = z.union([z.boolean(), z.literal('true'), z.literal('false')]).transform((v) => v === true || v === 'true');

const candidateProfileSchema = z.object({
  birthDate: blankToNull(dateStr),
  gender: blankToNull(z.enum(['Nam', 'Nữ', 'Khác'])),
  address: optionalText(255),
  currentCompany: optionalText(255),
  currentTitle: optionalText(100),
  yearsExperience: blankToNull(z.coerce.number().min(0, 'Số năm kinh nghiệm từ 0 đến 50.').max(50, 'Số năm kinh nghiệm từ 0 đến 50.')),
  educationLevel: blankToNull(educationLevel),
  school: optionalText(255),
  major: optionalText(100),
  expectedSalary: blankToNull(z.coerce.number().int().min(0, 'Mức lương không âm.')),
  availableDate: blankToNull(dateStr),
  profileLink: blankToNull(z.string().trim().url('Đường dẫn hồ sơ không hợp lệ, cần bắt đầu bằng https://').max(500)),
});

const candidateSchema = candidateProfileSchema.extend({
  fullName: z.string().trim().min(2, 'Họ tên từ 2 đến 100 ký tự.').max(100),
  email: blankToNull(z.string().trim().toLowerCase().email('Email không hợp lệ.')),
  phone: blankToNull(z.string().regex(/^0\d{9}$/, 'Số điện thoại gồm 10 chữ số, bắt đầu bằng 0.')),
  source: z.string().trim().min(1, 'Vui lòng chọn nguồn.'),
  referrerId: optionalId,
  consent: bool.default(false),
  retainConsent: bool.default(false),
  note: optionalText(1000),
});

// Ứng viên và hồ sơ ứng tuyển: thêm (kèm CV), tìm, sửa, thay CV, xác nhận hồ sơ tải hàng loạt.
export function createCandidateController({ candidates }: { candidates: CandidateService }) {
  return controller({
    async search(req, res) {
      const q = queryOf(req);
      res.json(await candidates.search(req.user, { q: q.q, jobId: Number(q.jobId) || undefined, stage: q.stage as ApplicationStage | undefined, source: q.source, outcome: parse(outcomeSchema.optional(), q.outcome || undefined), from: q.from, to: q.to }));
    },
    async setOutcome(req, res) {
      res.json(await candidates.setOutcome(req.user, idParam(req), parse(z.object({ outcome: outcomeSchema.nullable() }), req.body).outcome));
    },
    async create(req, res) {
      const confirmNew = req.body.confirmNew === 'true';
      res.status(201).json(await candidates.create(req.user, idParam(req), parse(candidateSchema, req.body), req.file, confirmNew));
    },
    async attach(req, res) {
      res.status(201).json(await candidates.attach(req.user, parse(id, req.body.candidateId), idParam(req), req.file));
    },
    async bulkUpload(req, res) {
      res.status(201).json(await candidates.bulkUpload(req.user, idParam(req), (req.files ?? []) as Express.Multer.File[]));
    },
    async update(req, res) {
      res.json(await candidates.update(req.user, idParam(req), parse(candidateSchema.omit({ referrerId: true, consent: true }), req.body)));
    },

    async application(req, res) {
      res.json(await candidates.detail(req.user, idParam(req)));
    },
    async replaceCv(req, res) {
      res.json(await candidates.replaceCv(req.user, idParam(req), req.file!));
    },
    async discard(req, res) {
      await candidates.discard(req.user, idParam(req));
      res.status(204).end();
    },
    async confirm(req, res) {
      const body = parse(candidateSchema.extend({ useCandidateId: optionalId }), req.body);
      res.json(await candidates.confirm(req.user, idParam(req), body, body.useCandidateId));
    },
  });
}

export type CandidateController = ReturnType<typeof createCandidateController>;
