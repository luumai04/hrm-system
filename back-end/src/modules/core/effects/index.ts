import type { ApprovalType } from '../models/schema.ts';
import { identityTemplate, templateField as f, type EffectDef } from './types.ts';

// Đơn xin nghỉ việc: ngày làm việc cuối để tính hậu quả nghỉ việc.
const resignationEffect: EffectDef = {
  spec: {
    params: [
      { name: 'lastDate', label: 'Ngày nghỉ việc dự kiến', types: ['date'], required: true },
      { name: 'reason', label: 'Lý do', types: ['text', 'textarea'], required: true },
    ],
  },
  template: identityTemplate([f('lastDate', 'date', 'Ngày nghỉ việc dự kiến', true, { help: 'Ngày làm việc cuối cùng của bạn' }), f('reason', 'textarea', 'Lý do', true)], { lastDate: ['lastDate'], reason: ['reason'] }),
};

// Đơn đề xuất chỉ duyệt, không tác động gì sau đó; số tiền dùng để chọn cấp duyệt.
// Form mặc định chỉ có tiêu đề và nội dung; số tiền, file đính kèm là trường HR thêm (loại có sẵn đã có hai trường đó).
const proposalEffect: EffectDef = {
  spec: {
    params: [
      { name: 'title', label: 'Tiêu đề', types: ['text'], required: true },
      { name: 'reason', label: 'Nội dung', types: ['text', 'textarea'], required: true },
      { name: 'amount', label: 'Số tiền dự kiến', types: ['money'], required: false },
    ],
  },
  template: identityTemplate([f('title', 'text', 'Tiêu đề', true), f('reason', 'textarea', 'Nội dung', true)], { title: ['title'], reason: ['reason'] }),
};

export const coreEffects: Partial<Record<ApprovalType, EffectDef>> = { resignation: resignationEffect, proposal: proposalEffect };
