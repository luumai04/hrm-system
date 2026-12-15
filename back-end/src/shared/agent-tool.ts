import type { z } from 'zod';
import type { Action, Actor } from './actor.ts';

// Tool mà mỗi module cung cấp cho AI HR Agent (mục 9 trong tài liệu từng module).
// Đặt ở shared để module tầng dưới khai báo tool của mình mà không phải import AGT (tầng trên cùng).
export type ToolKind = 'READ' | 'WRITE';

export interface ConfirmCard {
  title: string;
  fields: { label: string; value: string }[];
}

export interface AgentTool<I = unknown> {
  name: string;
  // Mô tả cho mô hình: khi nào dùng, trả về gì.
  description: string;
  kind: ToolKind;
  // "Quyền áp dụng" trong bảng tool: AGT kiểm tra trước khi gọi, service vẫn tự kiểm tra phạm vi dữ liệu.
  fn: string;
  action: Action;
  input: z.ZodType<I>;
  // Tool Ghi trả { ref: mã đơn vừa tạo } để ghi vào nhật ký trợ lý.
  run: (actor: Actor, input: I) => Promise<unknown>;
  // Chỉ tool Ghi: kiểm tra đủ BR rồi tóm tắt lên thẻ xác nhận; vi phạm thì báo ngay, không đợi người dùng bấm.
  confirm?: (actor: Actor, input: I) => Promise<ConfirmCard>;
}

// Giữ kiểu input của từng tool khi gom nhiều tool vào một mảng.
export const defineTool = <I>(tool: AgentTool<I>) => tool as unknown as AgentTool;
