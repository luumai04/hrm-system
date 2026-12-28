import { statusLabel } from '@/lib/labels';
import { needsConsiderWarning } from '../PipelineBoard';
import { NEXT, OPEN_STAGES, type ApplicationDetail } from './types';
import type { ApplicationDialog } from './useApplicationActions';

type StageAction = { label: string; run: () => void };

interface Handlers {
  open: (dialog: ApplicationDialog) => void;
  moveTo: (stage: string) => void;
  canMail: boolean;
}

// Đã tuyển mà chưa chuyển thành nhân viên vẫn đóng được: ứng viên không đến hoặc công ty thu hồi.
export const canEnd = (app: ApplicationDetail) => OPEN_STAGES.includes(app.stage) || (app.stage === 'HIRED' && !app.employeeId);

// Đầu trang chỉ có một nút chính theo giai đoạn (và nút Loại); việc ít dùng vào menu ⋯ (chốt 15/12/2026).
export function stageActions(app: ApplicationDetail, { open, moveTo: go, canMail }: Handlers): { primary: StageAction | null; more: StageAction[] } {
  const moveTo = (to: string): StageAction => ({ label: `Chuyển sang ${statusLabel(to)}`, run: () => (needsConsiderWarning(app.outcome, to) ? open({ kind: 'consider' }) : go(to)) });
  const scheduleStep: StageAction = { label: 'Tạo lịch phỏng vấn', run: () => open({ kind: 'interview' }) };
  const next = NEXT[app.stage];
  const more: StageAction[] = [];
  let primary: StageAction | null = null;
  if (app.stage === 'CONFIRMING') primary = { label: 'Xác nhận hồ sơ', run: () => open({ kind: 'confirm' }) };
  else if (app.stage === 'INTERVIEW') {
    // Đã chốt Đạt thì bước tiếp là Đề nghị, chưa thì xếp thêm vòng.
    const passed = app.outcome === 'PASS';
    primary = passed ? moveTo('OFFER') : scheduleStep;
    more.push(passed ? scheduleStep : moveTo('OFFER'));
  } else if (next) primary = moveTo(next);
  else if (app.stage === 'HIRED' && !app.employeeId) primary = { label: 'Chuyển thành nhân viên', run: () => open({ kind: 'convert' }) };
  else if (app.stage === 'REJECTED' || app.stage === 'WITHDRAWN') {
    const reopenStep: StageAction = { label: 'Mở lại hồ sơ', run: () => open({ kind: 'reopen' }) };
    primary = reopenStep;
    // Chốt 17/12/2026: HR gửi email từ chối; chưa gửi thì đó là việc còn thiếu nên làm nút chính.
    if (app.stage === 'REJECTED' && app.email && canMail) {
      const mailStep: StageAction = { label: app.rejectionEmailedAt ? 'Gửi lại email từ chối' : 'Gửi email từ chối', run: () => open({ kind: 'rejectionMail' }) };
      if (app.rejectionEmailedAt) more.push(mailStep);
      else {
        primary = mailStep;
        more.push(reopenStep);
      }
    }
  }
  if (app.stage === 'SCREENING') more.push({ label: 'Kết quả sàng lọc', run: () => open({ kind: 'tag' }) });
  if (app.stage !== 'ANONYMIZED' && app.stage !== 'CONFIRMING') more.push({ label: 'Sửa thông tin', run: () => open({ kind: 'edit' }) });
  if (['SCREENING', 'INTERVIEW', 'OFFER'].includes(app.stage)) more.push({ label: 'Lùi giai đoạn', run: () => open({ kind: 'back' }) });
  if (canEnd(app)) more.push({ label: 'Ứng viên rút hồ sơ', run: () => open({ kind: 'withdraw' }) });
  return { primary, more };
}
