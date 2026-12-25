import { controller, dateStr, parse, queryOf } from '../../../shared/http.ts';
import type { createHomeService } from '../services/home.service.ts';

// Trang Tổng quan riêng theo vai trò: mỗi khối một API, giao diện gộp các khối của mọi vai trò người dùng giữ.
export function createHomeController({ home }: { home: ReturnType<typeof createHomeService> }) {
  return controller({
    async summary(req, res) {
      res.json(await home.summary(req.user));
    },
    async inbox(req, res) {
      res.json(await home.inbox(req.user));
    },
    async board(req, res) {
      const q = queryOf(req);
      res.json(await home.board(req.user, parse(dateStr, q.from), parse(dateStr, q.to)));
    },
    async todos(req, res) {
      res.json(await home.todos(req.user));
    },
    async absentToday(req, res) {
      res.json(await home.absentToday(req.user));
    },
    async attendanceTrend(req, res) {
      res.json(await home.attendanceTrend(req.user));
    },
    async alerts(req, res) {
      res.json(await home.alerts(req.user));
    },
    async celebrations(_req, res) {
      res.json(await home.celebrations());
    },
    async hrTasks(req, res) {
      res.json(await home.hrTasks(req.user));
    },
    async incompleteProfiles(_req, res) {
      res.json(await home.incompleteProfiles());
    },
    async adminOverview(_req, res) {
      res.json(await home.adminOverview());
    },
  });
}

export type HomeController = ReturnType<typeof createHomeController>;
