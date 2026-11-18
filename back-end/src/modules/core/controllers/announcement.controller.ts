import { z } from 'zod';
import { blankToNull, controller, dateStr, id, idParam, parse } from '../../../shared/http.ts';
import type { AnnouncementService } from '../services/announcement.service.ts';

const inputSchema = z.object({
  title: z.string().trim().min(1, 'Vui lòng nhập tiêu đề.').max(200, 'Tiêu đề tối đa 200 ký tự.'),
  body: z.string().trim().min(1, 'Vui lòng nhập nội dung.').max(5000, 'Nội dung tối đa 5000 ký tự.'),
  pinned: z.boolean().default(false),
  departmentIds: z.array(id).default([]),
  visibleUntil: blankToNull(dateStr),
});

// HOME-01: bảng tin nội bộ.
export function createAnnouncementController({ announcements }: { announcements: AnnouncementService }) {
  return controller({
    async list(req, res) {
      res.json(await announcements.list(req.user));
    },
    async create(req, res) {
      res.status(201).json(await announcements.create(req.user, parse(inputSchema, req.body)));
    },
    async update(req, res) {
      res.json(await announcements.update(req.user, idParam(req), parse(inputSchema, req.body)));
    },
    async remove(req, res) {
      await announcements.remove(req.user, idParam(req));
      res.json({ ok: true });
    },
    async markRead(req, res) {
      await announcements.markRead(req.user, idParam(req));
      res.json({ ok: true });
    },
    async readers(req, res) {
      res.json(await announcements.readers(idParam(req)));
    },
  });
}

export type AnnouncementController = ReturnType<typeof createAnnouncementController>;
