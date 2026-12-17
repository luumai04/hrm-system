import { today } from '../../../shared/clock.ts';
import { setting } from '../../../shared/settings.ts';
import type { CoreApi } from '../../core/index.ts';
import type { AbsencePort } from '../ports.ts';

export type OnlineService = ReturnType<typeof createOnlineService>;

// Ai được chấm Online, tức không xét bán kính công ty và giới hạn IP (chế độ làm việc, chốt 17/12/2026).
export function createOnlineService({ core, absence }: { core: CoreApi; absence: AbsencePort }) {
  // Từ xa luôn chấm Online; Hybrid khi công ty cho phép. Những người này không cần đơn Làm việc từ xa.
  async function alwaysOnline(employeeId: number) {
    const mode = (await core.employee(employeeId))?.workMode;
    return mode === 'REMOTE' || (mode === 'HYBRID' && setting<boolean>('att.hybrid_online'));
  }

  // Người tại văn phòng chấm Online được vào ngày có đơn làm từ xa đã duyệt.
  const onlineToday = async (employeeId: number) => (await alwaysOnline(employeeId)) || (await absence.absencesOn(employeeId, today())).some((a) => a.remote && a.requirePunch);

  return { alwaysOnline, onlineToday };
}
