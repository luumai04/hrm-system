import type { EventBus } from '../../shared/events.ts';
import type { Notifier } from '../../shared/notifier.ts';
import type { Job } from '../../shared/scheduler.ts';
import { defineSettings, setting } from '../../shared/settings.ts';
import type { RecApi } from '../rec/index.ts';
import { createAiModelController } from './controllers/ai-model.controller.ts';
import { createReviewController } from './controllers/review.controller.ts';
import { createAieRoutes } from './routes.ts';
import { createModelService } from './services/ai-model.service.ts';
import { createPipeline } from './services/pipeline.service.ts';
import { createReviewService } from './services/review.service.ts';

const WORKER_INTERVAL_MS = 5000;

const scoreSetting = (key: string, label: string, value: number) => ({ key, label, type: 'number' as const, min: 0, max: 100, default: value, group: 'Bảng quy đổi mức đáp ứng sang điểm' });

defineSettings('aie', [
  { key: 'aie.auto_run', label: 'Tự động đánh giá khi có CV mới', type: 'bool', default: true },
  { key: 'aie.anonymize', label: 'Ẩn thông tin cá nhân trước khi chấm', type: 'bool', default: true, help: 'Họ tên, email, SĐT, địa chỉ, ngày sinh, giới tính, tình trạng hôn nhân, link mạng xã hội. Dùng dịch vụ bên ngoài thì luôn ẩn.' },
  scoreSetting('aie.score_exceeds', 'Vượt yêu cầu', 100),
  scoreSetting('aie.score_meets', 'Đáp ứng', 100),
  scoreSetting('aie.score_partial', 'Đáp ứng một phần', 50),
  scoreSetting('aie.score_not_met', 'Không đáp ứng', 0),
  scoreSetting('aie.score_unknown', 'Không đủ thông tin', 0),
]);

defineSettings('aieops', [
  { key: 'aie.max_pages', label: 'Số trang CV tối đa được xử lý', type: 'number', min: 1, max: 20, default: 10, unit: 'trang' },
  { key: 'aie.timeout_seconds', label: 'Thời gian tối đa mỗi lượt', type: 'number', min: 30, max: 600, default: 180, unit: 'giây' },
  { key: 'aie.retries', label: 'Số lần thử lại khi lỗi', type: 'number', min: 0, max: 5, default: 2, unit: 'lần' },
  { key: 'aie.concurrency', label: 'Số lượt xử lý song song', type: 'number', min: 1, max: 10, default: 2, unit: 'lượt' },
  { key: 'aie.allow_external', label: 'Cho phép gửi CV ra ngoài', type: 'bool', default: false, help: 'Bật để dùng dịch vụ AI không nằm trên máy chủ nội bộ. Khi đó thông tin cá nhân luôn được ẩn trước khi chấm.' },
]);

export function createAieModule({ rec, events, notifier }: { rec: RecApi; events: EventBus; notifier: Notifier }) {
  const models = createModelService();
  const pipeline = createPipeline({ rec, models, notifier });
  const review = createReviewService({ rec });

  events.on('rec.cv.added', async ({ applicationId, confirming }) => {
    // Hồ sơ chờ xác nhận vẫn cần trích xuất để HR đỡ nhập tay (REC F05.2).
    if (confirming || setting<boolean>('aie.auto_run')) await pipeline.enqueue(applicationId);
  });
  events.on('rec.application.confirmed', ({ applicationId }) => pipeline.onConfirmed(applicationId));
  events.on('rec.criteria.changed', ({ jobId }) => pipeline.onCriteriaChanged(jobId));
  // BR-AIE-14, AIE mục 8.5: xóa cùng lúc REC ẩn danh ứng viên.
  events.on('rec.application.anonymized', ({ applicationId }) => pipeline.forget(applicationId));

  const jobs: Job[] = [];

  return {
    // MVC: controller nhận service, routes.ts nối URL vào controller.
    router: createAieRoutes({ review: createReviewController({ pipeline, review }), model: createAiModelController({ models }) }),
    jobs,
    services: { models, pipeline, review },
    seed: async () => {
      await models.checkVector();
    },
    // Lượt đang chạy dở lúc tắt máy được chạy lại. Quét mỗi 5 giây để HR không phải chờ tròn phút như việc định kỳ.
    startWorker: async () => {
      await pipeline.requeueInterrupted();
      return setInterval(() => pipeline.tick().catch((error: Error) => console.error('Hàng đợi đánh giá AI lỗi:', error)), WORKER_INTERVAL_MS);
    },
  };
}
