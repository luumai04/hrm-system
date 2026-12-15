import { today } from '../../../shared/clock.ts';
import type { Query } from '../../../shared/http.ts';
import { setting } from '../../../shared/settings.ts';
import type { WorkType } from '../../core/models/schema.ts';
import { periodRange } from '../models/policy.ts';

// Lọc theo hình thức làm việc ở Bảng công và báo cáo; giá trị lạ thì bỏ qua.
export const workTypeOf = (query: Query): WorkType | undefined => (query.workType === 'FULL_TIME' || query.workType === 'PART_TIME' ? query.workType : undefined);

// Không gửi from, to thì lấy kỳ công hiện tại.
export function rangeFrom(query: Query) {
  const { start, end } = periodRange(today(), setting('att.period_start'));
  return { from: query.from ?? start, to: query.to ?? end };
}
