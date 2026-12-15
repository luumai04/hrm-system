import { setting } from '../../../shared/settings.ts';
import type { WorkType } from '../../core/models/schema.ts';

// Giới hạn OT tháng, năm theo hình thức làm việc; giới hạn theo ngày dùng chung (chốt 13/12/2026).
export const otLimitsFor = (workType: WorkType | undefined) =>
  workType === 'PART_TIME'
    ? { month: setting<number>('att.ot_limit_month_part'), year: setting<number>('att.ot_limit_year_part') }
    : { month: setting<number>('att.ot_limit_month'), year: setting<number>('att.ot_limit_year') };
