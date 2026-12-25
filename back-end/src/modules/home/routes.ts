import { Router } from 'express';
import { can, requireLogin } from '../core/index.ts';
import type { HomeController } from './controllers/home.controller.ts';

// Mỗi dòng: URL, quyền, hàm của controller.
export function createHomeRoutes(home: HomeController) {
  const router = Router();
  router.use('/home', requireLogin);
  router.get('/home', home.summary);
  router.get('/home/inbox', home.inbox);
  router.get('/home/board', can('home.board'), home.board);
  router.get('/home/todos', home.todos);
  router.get('/home/absent-today', home.absentToday);
  router.get('/home/attendance-trend', home.attendanceTrend);
  router.get('/home/alerts', home.alerts);
  router.get('/home/celebrations', home.celebrations);
  router.get('/home/hr', can('core.contract', 'create'), home.hrTasks);
  router.get('/home/incomplete-profiles', can('core.employee', 'create'), home.incompleteProfiles);
  router.get('/home/admin', can('core.account'), home.adminOverview);
  return router;
}
