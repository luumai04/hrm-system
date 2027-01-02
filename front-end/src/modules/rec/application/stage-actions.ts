import { t } from '@i18n';
import { statusLabel } from '@/lib/labels';
import { needsConsiderWarning, needsHireReason } from '../PipelineBoard';
import { NEXT, OPEN_STAGES, type ApplicationDetail } from './types';
import type { ApplicationDialog } from './useApplicationActions';

type StageAction = { label: string; run: () => void; danger?: boolean };

interface Handlers {
  open: (dialog: ApplicationDialog) => void;
  moveTo: (stage: string) => void;
  canMail: boolean;
}

// Đã tuyển mà chưa chuyển thành nhân viên vẫn đóng được: ứng viên không đến hoặc công ty thu hồi.
export const canEnd = (app: ApplicationDetail) => OPEN_STAGES.includes(app.stage) || (app.stage === 'HIRED' && !app.employeeId);

// Đầu trang chỉ có một nút chính theo giai đoạn (và nút Loại); việc ít dùng vào menu ⋯ (chốt 15/12/2026).
export function stageActions(app: ApplicationDetail, { open, moveTo: go, canMail }: Handlers): { primary: StageAction | null; more: StageAction[] } {
  const moveTo = (to: string): StageAction => ({ label: t('Chuyển sang {to}', { to: statusLabel(to) }), run: () => (needsConsiderWarning(app.outcome, to) ? open({ kind: 'consider' }) : needsHireReason(app.offerAccepted, to) ? open({ kind: 'hire' }) : go(to)) });
  const scheduleStep: StageAction = { label: t('Tạo lịch phỏng vấn'), run: () => open({ kind: 'interview' }) };
  const next = NEXT[app.stage];
  const more: StageAction[] = [];
  let primary: StageAction | null = null;
  if (app.stage === 'CONFIRMING') primary = { label: t('Xác nhận hồ sơ'), run: () => open({ kind: 'confirm' }) };
  else if (app.stage === 'INTERVIEW') {
    // Đã chốt Đạt thì bước tiếp là Đề nghị, chưa thì xếp thêm vòng.
    const passed = app.outcome === 'PASS';
    primary = passed ? moveTo('OFFER') : scheduleStep;
    more.push(passed ? scheduleStep : moveTo('OFFER'));
  } else if (next) primary = moveTo(next);
  else if (app.stage === 'HIRED' && !app.employeeId) primary = { label: t('Chuyển thành nhân viên'), run: () => open({ kind: 'convert' }) };
  else if (app.stage === 'REJECTED' || app.stage === 'WITHDRAWN') {
    const reopenStep: StageAction = { label: t('Mở lại hồ sơ'), run: () => open({ kind: 'reopen' }) };
    primary = reopenStep;
    // Chốt 17/12/2026: HR gửi email từ chối; chưa gửi thì đó là việc còn thiếu nên làm nút chính.
    if (app.stage === 'REJECTED' && app.email && canMail) {
      const mailStep: StageAction = { label: app.rejectionEmailedAt ? t('Gửi lại email từ chối') : t('Gửi email từ chối'), run: () => open({ kind: 'rejectionMail' }) };
      if (app.rejectionEmailedAt) more.push(mailStep);
      else {
        primary = mailStep;
        more.push(reopenStep);
      }
    }
  }
  if (app.stage === 'SCREENING') more.push({ label: t('Kết quả sàng lọc'), run: () => open({ kind: 'tag' }) });
  if (app.stage !== 'ANONYMIZED' && app.stage !== 'CONFIRMING') more.push({ label: t('Sửa thông tin'), run: () => open({ kind: 'edit' }) });
  if (['SCREENING', 'INTERVIEW', 'OFFER'].includes(app.stage)) more.push({ label: t('Lùi giai đoạn'), run: () => open({ kind: 'back' }) });
  if (canEnd(app)) more.push({ label: t('Ứng viên rút hồ sơ'), danger: true, run: () => open({ kind: 'withdraw' }) });
  return { primary, more };
}
