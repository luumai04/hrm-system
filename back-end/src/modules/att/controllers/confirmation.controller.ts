import { z } from 'zod';
import { controller, dateStr, idParam, parse } from '../../../shared/http.ts';
import type { ConfirmationService } from '../services/confirmation.service.ts';

const openSchema = z.object({ deadline: dateStr });
const feedbackSchema = z.object({
  dates: z.array(dateStr).min(1, 'Chọn ít nhất 1 ngày bị sai.').max(31),
  content: z.string().trim().min(1, 'Vui lòng ghi rõ ngày đó sai thế nào.').max(1000, 'Nội dung tối đa 1000 ký tự.'),
});
const replySchema = z.object({ reply: z.string().trim().min(1, 'Vui lòng nhập nội dung trả lời nhân viên.').max(500, 'Nội dung tối đa 500 ký tự.') });

// ATT-06: xác nhận bảng công. HR mở đợt, theo dõi, nhắc, xử lý phản hồi; nhân viên xác nhận hoặc báo ngày sai.
export function createConfirmationController({ confirmations }: { confirmations: ConfirmationService }) {
  return controller({
    async progress(req, res) {
      res.json(await confirmations.progress(req.user, idParam(req)));
    },
    async open(req, res) {
      res.json(await confirmations.open(req.user, idParam(req), parse(openSchema, req.body).deadline));
    },
    async remind(req, res) {
      res.json(await confirmations.remind(req.user, idParam(req)));
    },
    async mine(req, res) {
      res.json(await confirmations.mine(req.user));
    },
    async confirm(req, res) {
      res.json(await confirmations.confirm(req.user, idParam(req)));
    },
    async sendFeedback(req, res) {
      res.status(201).json(await confirmations.sendFeedback(req.user, idParam(req), parse(feedbackSchema, req.body)));
    },
    async resolve(req, res) {
      res.json(await confirmations.resolve(req.user, idParam(req), parse(replySchema, req.body).reply));
    },
  });
}

export type ConfirmationController = ReturnType<typeof createConfirmationController>;
