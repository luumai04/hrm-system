import { z } from 'zod';
import { controller, dateStr, idParam, optionalText, parse } from '../../../shared/http.ts';
import { LANGUAGES } from '../../../shared/i18n/index.ts';
import type { LetterService } from '../services/letter.service.ts';
import type { OfferService } from '../services/offer.service.ts';

const languageSchema = z.object({ language: z.enum(LANGUAGES).default('vi') });
const letterSchema = languageSchema.extend({
  subject: z.string().trim().min(1, 'Vui lòng nhập tiêu đề thư.').max(200),
  body: z.string().trim().min(1, 'Vui lòng nhập nội dung thư.').max(10000),
});
const offerSchema = languageSchema.extend({
  startDate: dateStr,
  contractType: z.enum(['PROBATION', 'FIXED_TERM', 'INDEFINITE'], { error: 'Vui lòng chọn loại hợp đồng đầu tiên.' }),
  workplace: optionalText(255),
  deadline: dateStr,
  salary: z.coerce.number({ error: 'Vui lòng nhập lương chính thức.' }).int().positive('Lương phải lớn hơn 0.').max(2_000_000_000, 'Mức lương quá lớn.'),
  probationSalary: z.coerce.number().int().positive().max(2_000_000_000).nullish().transform((v) => v ?? null),
  note: optionalText(1000),
});
const decisionSchema = z.object({ reason: z.string().trim().max(500).optional() });
const tokenSchema = z.string().regex(/^[A-Za-z0-9_-]{20,100}$/, 'Đường dẫn không hợp lệ.');
const respondSchema = z.object({ accept: z.boolean(), note: optionalText(1000) });

// REC-06: thư mời phỏng vấn (HR bấm gửi, kèm .ics) và thư mời nhận việc; HR xem, sửa thư trước khi gửi.
export function createOfferController({ offers, letters }: { offers: OfferService; letters: LetterService }) {
  return controller({
    async previewInvite(req, res) {
      res.json(await letters.previewInvite(req.user, idParam(req), parse(languageSchema, req.query).language));
    },
    async sendInvite(req, res) {
      res.json(await letters.sendInvite(req.user, idParam(req), parse(letterSchema, req.body)));
    },
    async list(req, res) {
      res.json(await offers.offersOf(req.user, idParam(req)));
    },
    async preview(req, res) {
      res.json(await offers.previewOffer(req.user, idParam(req), parse(offerSchema, req.body)));
    },
    async submit(req, res) {
      res.status(201).json(await offers.submitOffer(req.user, idParam(req), parse(offerSchema.extend(letterSchema.shape), req.body)));
    },
    async send(req, res) {
      res.json(await offers.sendOffer(req.user, idParam(req)));
    },
    async approve(req, res) {
      await offers.approve(req.user, idParam(req));
      res.json({ ok: true });
    },
    async reject(req, res) {
      await offers.reject(req.user, idParam(req), parse(decisionSchema, req.body).reason ?? '');
      res.json({ ok: true });
    },
    async previewRejection(req, res) {
      res.json(await letters.previewRejection(req.user, idParam(req), parse(languageSchema, req.query).language));
    },
    async sendRejection(req, res) {
      res.json(await letters.sendRejection(req.user, idParam(req), parse(letterSchema, req.body)));
    },
    async cancel(req, res) {
      res.json(await offers.cancelOffer(req.user, idParam(req)));
    },

    // Ứng viên mở link trong thư, không cần tài khoản. Chỉ có token trong link mới xem được.
    async publicView(req, res) {
      res.json(await offers.publicView(parse(tokenSchema, req.params.token)));
    },
    async respond(req, res) {
      res.json(await offers.respond(parse(tokenSchema, req.params.token), parse(respondSchema, req.body)));
    },
  });
}

export type OfferController = ReturnType<typeof createOfferController>;
