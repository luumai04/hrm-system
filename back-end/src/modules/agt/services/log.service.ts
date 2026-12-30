import { addDays, today } from '../../../shared/clock.ts';
import { functionName } from '../../core/index.ts';
import * as repo from '../models/agt.repo.ts';

export type LogService = ReturnType<typeof createLogService>;

// AGT-02: Admin xem nhật ký trợ lý. Chỉ có ai, công cụ nào, quyền và phạm vi, kết quả; không có tham số
// và nội dung hội thoại (chủ dự án chốt 13/12/2026).
export function createLogService() {
  async function list(filter: repo.LogFilter) {
    const { rows, ...page } = await repo.listLog(filter);
    return { ...page, rows: rows.map((r) => ({ ...r, functionName: r.functionKey && functionName(r.functionKey) })), usage: await repo.usage(filter.from, filter.to) };
  }

  // Hết thời hạn lưu thì xóa hội thoại và nhật ký; thẻ xác nhận quá 30 phút thì hết hạn.
  async function cleanup(retentionDays: number, now: string) {
    await repo.expireProposed(now);
    await repo.deleteBefore(`${addDays(today(), -retentionDays)} 00:00:00`);
  }

  return { list, cleanup };
}
