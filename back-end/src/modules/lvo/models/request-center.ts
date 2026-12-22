import type { Actor } from '../../../shared/actor.ts';
import { dmy, eachDay } from '../../../shared/clock.ts';
import type { RequestGroup } from '../../core/index.ts';

// Một dạng chung cho mọi đơn ở màn Đơn từ, để giao diện không phải biết bảng của từng loại.
export type RequestKind = 'leave' | 'onsite' | 'adjustment' | 'shift-change' | 'ot' | 'late-early' | 'resignation' | 'profile' | 'proposal' | 'hr-service';

export interface RequestRow {
  kind: RequestKind;
  id: number;
  code: string;
  title: string;
  employeeId: number;
  employeeName: string;
  // Các ngày đơn phủ, để vẽ lịch biểu.
  dates: string[];
  when: string;
  status: string;
  reason: string | null;
  decisionReason: string | null;
  createdAt: string;
  // API của đơn: giao diện gọi `${path}/approve`, `/reject`, `/cancel`, `/approval`...
  path: string;
  // Đơn cập nhật hồ sơ: các trường đổi và file minh chứng.
  profile?: { changes: unknown[]; files: unknown[] };
  // Loại đơn trong danh mục, để hiện tên loại HR tự tạo.
  requestTypeId?: number | null;
  // Số liệu nằm ở tiêu đề mặc định, giữ lại ở `when` khi tên loại HR tạo thay tiêu đề.
  summary?: string;
}

// Strategy theo nhóm đơn: mỗi nhóm tự đọc các loại đơn của mình và đưa về dạng chung.
export interface RequestGroupStrategy {
  group: RequestGroup;
  list(actor: Actor): Promise<RequestRow[]>;
}

interface Source {
  id: number;
  employeeId: number;
  status: string;
  decisionReason: string | null;
  createdAt: string;
  requestTypeId?: number | null;
}

export const requestRow = (
  kind: RequestKind,
  base: string,
  r: Source,
  view: Pick<RequestRow, 'code' | 'title' | 'employeeName' | 'dates' | 'when' | 'reason' | 'profile' | 'summary'>,
): RequestRow => ({ kind, id: r.id, employeeId: r.employeeId, status: r.status, decisionReason: r.decisionReason, createdAt: r.createdAt, requestTypeId: r.requestTypeId, path: `${base}/${r.id}`, ...view });

export const rangeText = (from: string, to: string) => (from === to ? dmy(from) : `${dmy(from)} – ${dmy(to)}`);

// Lịch biểu chỉ cần hai tháng đầu của một đơn rất dài.
export const daysCovered = (from: string, to: string) => eachDay(from, to).slice(0, 62);
