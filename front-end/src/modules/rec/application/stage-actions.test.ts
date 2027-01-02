import { describe, expect, it, vi } from 'vitest';
import { canEnd, stageActions } from './stage-actions';
import type { ApplicationDetail } from './types';

const app = (fields: Partial<ApplicationDetail>) => ({ stage: 'NEW', outcome: null, email: 'a@b.vn', employeeId: null, rejectionEmailedAt: null, ...fields }) as ApplicationDetail;
const run = (fields: Partial<ApplicationDetail>, canMail = true) => {
  const open = vi.fn();
  const moveTo = vi.fn();
  return { ...stageActions(app(fields), { open, moveTo, canMail }), open, moveTo };
};

describe('nút theo giai đoạn của hồ sơ', () => {
  it('phỏng vấn chưa Đạt thì nút chính là xếp thêm vòng', () => {
    const { primary, more, open } = run({ stage: 'INTERVIEW' });
    expect(primary?.label).toBe('Tạo lịch phỏng vấn');
    primary!.run();
    expect(open).toHaveBeenCalledWith({ kind: 'interview' });
    expect(more.map((m) => m.label)).toContain('Lùi giai đoạn');
  });

  it('phỏng vấn đã Đạt thì chuyển thẳng sang Mời nhận việc', () => {
    const { primary, moveTo } = run({ stage: 'INTERVIEW', outcome: 'PASS' });
    primary!.run();
    expect(moveTo).toHaveBeenCalledWith('OFFER');
  });

  it('kết quả Cân nhắc thì hỏi lại trước khi sang Mời nhận việc', () => {
    const { more, open, moveTo } = run({ stage: 'INTERVIEW', outcome: 'CONSIDER' });
    more[0].run();
    expect(open).toHaveBeenCalledWith({ kind: 'consider' });
    expect(moveTo).not.toHaveBeenCalled();
  });

  it('ứng viên chưa nhận thư mời thì hỏi lý do trước khi sang Đã tuyển; đã nhận thì chuyển thẳng', () => {
    const waiting = run({ stage: 'OFFER', offerAccepted: false });
    waiting.primary!.run();
    expect(waiting.open).toHaveBeenCalledWith({ kind: 'hire' });
    expect(waiting.moveTo).not.toHaveBeenCalled();
    const accepted = run({ stage: 'OFFER', offerAccepted: true });
    accepted.primary!.run();
    expect(accepted.moveTo).toHaveBeenCalledWith('HIRED');
  });

  it('hồ sơ bị loại chưa gửi email thì nút chính là gửi email từ chối', () => {
    expect(run({ stage: 'REJECTED' }).primary?.label).toBe('Gửi email từ chối');
    expect(run({ stage: 'REJECTED' }, false).primary?.label).toBe('Mở lại hồ sơ');
    expect(run({ stage: 'REJECTED', rejectionEmailedAt: '2026-12-20 09:00:00' }).primary?.label).toBe('Mở lại hồ sơ');
  });

  it('đã tuyển chỉ kết thúc được khi chưa thành nhân viên', () => {
    expect(canEnd(app({ stage: 'HIRED' }))).toBe(true);
    expect(canEnd(app({ stage: 'HIRED', employeeId: 5 }))).toBe(false);
  });
});
