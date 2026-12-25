import type { Actor } from '../../../shared/actor.ts';
import { actorDepartmentIds } from '../../core/index.ts';
import * as repo from '../models/rec.repo.ts';

interface Assigned {
  // Phần dữ liệu người này được phân công (vòng phỏng vấn, hồ sơ, vị trí).
  assigned: repo.RowScope;
  // Phạm vi phòng ban cộng thêm phần được phân công ở phòng khác.
  withDepartment?: boolean;
}

// Phạm vi xem vị trí, hồ sơ, vòng phỏng vấn theo quyền: ALL không giới hạn, DEPT theo phòng đang tuyển, còn lại chỉ phần được phân công.
export async function recScope(actor: Actor, fn: string, { assigned, withDepartment = false }: Assigned): Promise<repo.RowScope> {
  const scope = actor.perms[fn]?.scope;
  if (scope === 'ALL') return undefined;
  return scope === 'DEPT' ? repo.jobsInDepartments(await actorDepartmentIds(actor), withDepartment ? assigned : undefined) : assigned;
}
