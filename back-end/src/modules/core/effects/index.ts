import type { EffectSpec } from '../../../shared/form/index.ts';
import type { ApprovalType } from '../models/schema.ts';

// Đơn xin nghỉ việc: ngày làm việc cuối để tính hậu quả nghỉ việc.
const resignationEffect: EffectSpec = {
  params: [
    { name: 'lastDate', label: 'Ngày nghỉ việc dự kiến', types: ['date'], required: true },
    { name: 'reason', label: 'Lý do', types: ['text', 'textarea'], required: true },
  ],
};

// Đơn đề xuất chỉ duyệt, không tác động gì sau đó; số tiền dùng để chọn cấp duyệt.
const proposalEffect: EffectSpec = {
  params: [
    { name: 'title', label: 'Tiêu đề', types: ['text'], required: true },
    { name: 'reason', label: 'Nội dung', types: ['text', 'textarea'], required: true },
    { name: 'amount', label: 'Số tiền dự kiến', types: ['money'], required: false },
  ],
};

export const coreEffects: Partial<Record<ApprovalType, EffectSpec>> = { resignation: resignationEffect, proposal: proposalEffect };
