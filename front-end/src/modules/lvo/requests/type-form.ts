import type { Field, FormValues, Option } from '@/components/data/form';
import type { LeaveType, RequestType } from './types-admin';

// Ô thông tin của loại đơn ở trang chi tiết; loại nghỉ có thêm thuộc tính riêng.
export function infoFields(leave: boolean): Field[] {
  const isLeave = () => leave;
  return [
    { name: 'code', label: 'Mã', required: true, help: leave ? 'Viết tắt, tối đa 5 ký tự; hiện trên bảng công' : 'Viết tắt, không trùng loại khác' },
    { name: 'name', label: 'Tên loại đơn', required: true },
    { name: 'countsAsWork', label: 'Tính là đi làm', type: 'bool', help: 'WFH, đào tạo, hội nghị: tính công như ngày đi làm, không trừ phép', when: isLeave },
    { name: 'remoteWork', label: 'Là đơn làm việc từ xa', type: 'bool', help: 'Ngày được duyệt thì chấm Online được; người làm từ xa không cần đơn này', when: (v) => leave && Boolean(v.countsAsWork) },
    { name: 'requirePunch', label: 'Duyệt xong vẫn phải chấm công', type: 'bool', help: 'Tắt thì ngày được duyệt đủ công, không cần chấm. Chỉ áp dụng cho đơn gửi sau khi đổi', when: (v) => leave && Boolean(v.countsAsWork) },
    { name: 'paid', label: 'Có lương', type: 'bool', when: (v) => leave && !v.countsAsWork },
    { name: 'deductAnnual', label: 'Trừ phép năm', type: 'bool', when: (v) => leave && Boolean(v.paid) && !v.countsAsWork },
    { name: 'allowHalfDay', label: 'Cho phép nửa ngày', type: 'bool', when: isLeave },
    { name: 'requireAttachment', label: 'Bắt buộc đính kèm', type: 'bool', when: isLeave },
    { name: 'noticeDays', label: 'Báo trước tối thiểu (ngày)', type: 'number', when: isLeave },
    { name: 'backdateDays', label: 'Đăng ký ngày đã qua (ngày)', type: 'number', help: '0 là không cho', when: isLeave },
    { name: 'maxDays', label: 'Số ngày tối đa mỗi đơn', type: 'number', step: '0.5', help: 'Bỏ trống là không giới hạn', when: isLeave },
    { name: 'description', label: 'Hướng dẫn cho người gửi', type: 'textarea', help: 'Hiện ở form tạo đơn', full: true },
  ];
}

interface WorkflowOption {
  id: number;
  name: string;
  defaultFor: string | null;
}

// Loại nghỉ để trống là dùng quy trình mặc định của đơn nghỉ: mục để trống mang đúng tên quy trình đó như ở danh sách,
// nên quy trình đó không lặp lại trong ô, trừ khi loại đã chọn đích danh nó.
export function workflowField(leave: boolean, workflows: WorkflowOption[], current: unknown): Field {
  const options = (rows: WorkflowOption[]): Option[] => rows.map((w) => ({ value: String(w.id), label: w.name }));
  if (!leave) return { name: 'workflowId', label: 'Quy trình duyệt', type: 'select', required: true, options: options(workflows), placeholder: 'Chọn quy trình' };
  const fallback = workflows.find((w) => w.defaultFor === 'leave');
  const shown = workflows.filter((w) => w !== fallback || String(w.id) === String(current ?? ''));
  return { name: 'workflowId', label: 'Quy trình duyệt', type: 'select', options: options(shown), noneLabel: fallback?.name ?? 'Quy trình mặc định', help: 'Để mục đầu là dùng quy trình mặc định của đơn nghỉ' };
}

// Loại nghỉ mới: có lương, không trừ phép, cho nửa ngày, báo trước 1 ngày; HR chỉnh ở trang chi tiết.
export const LEAVE_DEFAULTS = { paid: true, deductAnnual: false, countsAsWork: false, remoteWork: false, requirePunch: false, allowHalfDay: true, noticeDays: 1, backdateDays: 0, maxDays: null, requireAttachment: false, workflowId: null, description: null };

export function leaveBody(v: FormValues) {
  const work = Boolean(v.countsAsWork);
  const paid = work || Boolean(v.paid);
  return {
    code: v.code,
    name: v.name,
    description: v.description || null,
    allowHalfDay: Boolean(v.allowHalfDay),
    requireAttachment: Boolean(v.requireAttachment),
    noticeDays: v.noticeDays,
    backdateDays: v.backdateDays,
    countsAsWork: work,
    remoteWork: work && Boolean(v.remoteWork),
    requirePunch: work && Boolean(v.requirePunch),
    paid,
    deductAnnual: paid && !work ? Boolean(v.deductAnnual) : false,
    maxDays: v.maxDays === '' || v.maxDays === undefined ? null : v.maxDays,
    workflowId: v.workflowId ? Number(v.workflowId) : null,
  };
}

export const requestBody = (r: RequestType, v: FormValues = {}) => ({
  code: v.code ?? r.code,
  name: v.name ?? r.name,
  base: r.base,
  workflowId: Number(v.workflowId ?? r.workflowId),
  description: (v.description ?? r.description) || null,
  status: v.status ?? r.status,
});

// Giá trị ô nhập của trang chi tiết từ loại đang có.
export const infoValues = (t: LeaveType | RequestType): FormValues => ({ ...t, workflowId: t.workflowId ? String(t.workflowId) : undefined });
