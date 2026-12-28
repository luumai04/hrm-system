import { t } from '@i18n';
import type { Field, FormValues } from '@/components/data/form';
import type { LeaveType, RequestType } from './types-admin';

// Ô thông tin của loại đơn ở trang chi tiết; loại nghỉ có thêm thuộc tính riêng.
export function infoFields(leave: boolean): Field[] {
  const isLeave = () => leave;
  return [
    { name: 'code', label: t('Mã'), required: true, help: leave ? t('Viết tắt, tối đa 5 ký tự; hiện trên bảng công') : t('Viết tắt, không trùng loại khác') },
    { name: 'name', label: t('Tên loại đơn'), required: true },
    { name: 'countsAsWork', label: t('Tính là đi làm'), type: 'bool', help: t('WFH, đào tạo, hội nghị: tính công như ngày đi làm, không trừ phép'), when: isLeave },
    { name: 'remoteWork', label: t('Là đơn làm việc từ xa'), type: 'bool', help: t('Ngày được duyệt thì chấm Online được; người làm từ xa không cần đơn này'), when: (v) => leave && Boolean(v.countsAsWork) },
    { name: 'requirePunch', label: t('Duyệt xong vẫn phải chấm công'), type: 'bool', help: t('Tắt thì ngày được duyệt đủ công, không cần chấm. Chỉ áp dụng cho đơn gửi sau khi đổi'), when: (v) => leave && Boolean(v.countsAsWork) },
    { name: 'paid', label: t('Có lương'), type: 'bool', when: (v) => leave && !v.countsAsWork },
    { name: 'deductAnnual', label: t('Trừ phép năm'), type: 'bool', when: (v) => leave && Boolean(v.paid) && !v.countsAsWork },
    { name: 'allowHalfDay', label: t('Cho phép nửa ngày'), type: 'bool', when: isLeave },
    { name: 'requireAttachment', label: t('Bắt buộc đính kèm'), type: 'bool', when: isLeave },
    { name: 'noticeDays', label: t('Báo trước tối thiểu (ngày)'), type: 'number', when: isLeave },
    { name: 'backdateDays', label: t('Đăng ký ngày đã qua (ngày)'), type: 'number', help: t('0 là không cho'), when: isLeave },
    { name: 'maxDays', label: t('Số ngày tối đa mỗi đơn'), type: 'number', step: '0.5', help: t('Bỏ trống là không giới hạn'), when: isLeave },
    { name: 'description', label: t('Hướng dẫn cho người gửi'), type: 'textarea', help: t('Hiện ở biểu mẫu tạo đơn'), full: true },
  ];
}

// Loại nghỉ mới: có lương, không trừ phép, cho nửa ngày, báo trước 1 ngày; HR chỉnh ở trang chi tiết.
export const LEAVE_DEFAULTS = { paid: true, deductAnnual: false, countsAsWork: false, remoteWork: false, requirePunch: false, allowHalfDay: true, noticeDays: 1, backdateDays: 0, maxDays: null, requireAttachment: false, description: null };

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
  };
}

export const requestBody = (r: RequestType, v: FormValues = {}) => ({
  code: v.code ?? r.code,
  name: v.name ?? r.name,
  base: r.base,
  description: (v.description ?? r.description) || null,
  status: v.status ?? r.status,
});

// Giá trị ô nhập của trang chi tiết từ loại đang có.
export const infoValues = (item: LeaveType | RequestType): FormValues => ({ ...item });
