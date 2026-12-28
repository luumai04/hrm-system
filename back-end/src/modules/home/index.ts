import type { Notifier } from '../../shared/notifier.ts';
import type { Job } from '../../shared/scheduler.ts';
import { defineSettings } from '../../shared/settings.ts';
import type { AttApi } from '../att/index.ts';
import type { CoreApi } from '../core/index.ts';
import type { LvoApi } from '../lvo/index.ts';
import type { RecApi } from '../rec/index.ts';
import { createHomeController } from './controllers/home.controller.ts';
import { createHomeRoutes } from './routes.ts';
import { createHomeService } from './services/home.service.ts';

// SHR-04: ngưỡng cảnh báo quá tải; giới hạn OT lấy từ cấu hình Chấm công.
defineSettings('alerts', [
  { key: 'alerts.ot_percent', label: 'Cảnh báo khi làm thêm giờ đạt', type: 'number', min: 50, max: 100, default: 80, unit: '% giới hạn tháng, năm' },
  { key: 'alerts.streak_days', label: 'Cảnh báo khi làm liền không nghỉ', type: 'number', min: 3, max: 31, default: 7, unit: 'ngày' },
  { key: 'alerts.carry_days', label: 'Cảnh báo phép năm trước sắp hết hạn trước', type: 'number', min: 1, max: 90, default: 30, unit: 'ngày' },
]);

// Tầng trên cùng: chỉ đọc qua api của các module, không có bảng riêng.
export function createHomeModule(deps: { core: CoreApi; att: AttApi; lvo: LvoApi; rec: RecApi; notifier: Notifier }) {
  const home = createHomeService(deps);
  // MVC: controller nhận service, routes.ts nối URL vào controller.
  const router = createHomeRoutes(createHomeController({ home }));
  const jobs: Job[] = [
    { name: 'home.remind', run: home.remindOverdue },
    { name: 'home.alerts', run: home.runAlerts },
  ];
  return { router, jobs, services: { home } };
}
