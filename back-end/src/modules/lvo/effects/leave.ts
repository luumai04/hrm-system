import { identityTemplate, options, templateField as f, type EffectDef } from '../../core/index.ts';

const SESSIONS = options(['ALL', 'Cả ngày'], ['AM', 'Buổi sáng'], ['PM', 'Buổi chiều']);

// Đầu vào effect của đơn nghỉ: khoảng ngày kèm buổi đầu, buổi cuối để tính số ngày trừ phép.
export const leaveEffect: EffectDef = {
  spec: {
    params: [
      { name: 'period', label: 'Thời gian nghỉ', types: ['daterange'], required: true },
      { name: 'firstSession', label: 'Buổi đầu', types: ['select'], required: false, values: ['ALL', 'AM', 'PM'] },
      { name: 'lastSession', label: 'Buổi cuối', types: ['select'], required: false, values: ['ALL', 'AM', 'PM'] },
      { name: 'reason', label: 'Lý do', types: ['text', 'textarea'], required: true },
      { name: 'files', label: 'Đính kèm', types: ['file'], required: false },
    ],
  },
  template: identityTemplate(
    [
      f('period', 'daterange', 'Thời gian nghỉ', true),
      f('firstSession', 'select', 'Buổi đầu', false, { options: SESSIONS }),
      f('lastSession', 'select', 'Buổi cuối', false, { options: SESSIONS }),
      f('reason', 'textarea', 'Lý do', true),
      f('files', 'file', 'Đính kèm', false),
    ],
    { period: ['period', 'firstSession', 'lastSession'], reason: ['reason'], files: ['files'] },
  ),
};
