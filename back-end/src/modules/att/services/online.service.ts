import { nowStr, today, toMin } from '../../../shared/clock.ts';
import { setting } from '../../../shared/settings.ts';
import type { CoreApi } from '../../core/index.ts';
import { remoteAt } from '../models/policy.ts';
import * as schedule from '../models/schedule.repo.ts';
import type { AbsencePort } from '../ports.ts';

export type OnlineService = ReturnType<typeof createOnlineService>;

// Ai được chấm Online, tức không xét bán kính công ty và giới hạn IP (chế độ làm việc, chốt 17/12/2026; lịch Hybrid, chốt 25/12/2026).
export function createOnlineService({ core, absence }: { core: CoreApi; absence: AbsencePort }) {
  // Người Từ xa, và người Hybrid khi công ty chọn "Tự do mọi ngày", chấm Online mọi ngày nên không cần đơn Làm việc từ xa.
  async function alwaysOnline(employeeId: number) {
    const mode = (await core.employee(employeeId))?.workMode;
    return mode === 'REMOTE' || (mode === 'HYBRID' && setting<string>('att.hybrid_mode') === 'FREE');
  }

  // Người khác chấm Online được vào ngày HR đánh dấu "Hình thức chấm: Online", hoặc trong buổi có đơn làm từ xa đã duyệt.
  async function onlineToday(employeeId: number) {
    if ((await alwaysOnline(employeeId)) || (await schedule.isOnlineDay(employeeId, today()))) return true;
    const absences = await absence.absencesOn(employeeId, today());
    return remoteAt(absences, await schedule.effectiveShifts(employeeId, today()), toMin(nowStr().slice(11, 16)));
  }

  return { alwaysOnline, onlineToday };
}
