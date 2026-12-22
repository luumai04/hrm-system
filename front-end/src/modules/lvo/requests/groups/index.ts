import type { RequestKind } from '../model';
import { absenceGroup } from './absence';
import { attendanceGroup } from './attendance';
import { hrGroup } from './hr';
import { locationGroup } from './location';
import { proposalGroup } from './proposal';

// 5 nhóm đơn (3 nhóm chốt 13/12/2026, thêm Đơn đề xuất 18/12/2026, tách Địa điểm làm việc 22/12/2026); thứ tự này dùng cho ô chọn loại đơn, bộ lọc và trang Loại đơn.
export const GROUPS = [absenceGroup, locationGroup, attendanceGroup, hrGroup, proposalGroup];
export const groupOf = (kind: RequestKind) => GROUPS.find((g) => g.kinds.includes(kind))!;
