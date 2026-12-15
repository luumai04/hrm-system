import { z } from 'zod';
import { controller, id, idParam, parse } from '../../../shared/http.ts';
import type { ChatService } from '../services/chat.service.ts';

const sendSchema = z.object({
  conversationId: id.nullish(),
  text: z.string().trim().min(1, 'Vui lòng nhập câu hỏi.').max(2000, 'Câu hỏi tối đa 2000 ký tự.'),
});

// AGT-01, 02, 03: hội thoại của chính người đăng nhập.
export function createChatController({ chat }: { chat: ChatService }) {
  return controller({
    async state(req, res) {
      res.json(await chat.state(req.user));
    },
    async detail(req, res) {
      res.json(await chat.detail(req.user, idParam(req)));
    },
    async send(req, res) {
      res.json(await chat.send(req.user, parse(sendSchema, req.body)));
    },
    async remove(req, res) {
      await chat.remove(req.user, idParam(req));
      res.json({ ok: true });
    },
    async confirm(req, res) {
      res.json(await chat.confirm(req.user, idParam(req)));
    },
    async cancel(req, res) {
      res.json(await chat.cancel(req.user, idParam(req)));
    },
  });
}

export type ChatController = ReturnType<typeof createChatController>;
