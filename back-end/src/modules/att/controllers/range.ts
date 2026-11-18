import { today } from '../../../shared/clock.ts';
import type { Query } from '../../../shared/http.ts';
import { setting } from '../../../shared/settings.ts';
import { periodRange } from '../models/policy.ts';

// Không gửi from, to thì lấy kỳ công hiện tại.
export function rangeFrom(query: Query) {
  const { start, end } = periodRange(today(), setting('att.period_start'));
  return { from: query.from ?? start, to: query.to ?? end };
}
