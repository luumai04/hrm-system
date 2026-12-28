import type { ReactNode } from 'react';
import { t } from '@i18n';
import { KeyValues, Panel } from '@/components/data/page';
import { useAuth } from '@/lib/auth';
import { fmtDate, fmtDateTime, fmtNumber } from '@/lib/format';
import { EDUCATION_LEVELS } from '@/lib/labels';
import { AiScore } from '../PipelineBoard';
import type { ApplicationDetail } from './types';

// Khối thông tin chỉ hiện trường đã có dữ liệu, sửa ở menu Sửa thông tin.
const filled = (items: { label: string; value: ReactNode }[]) => items.filter((i) => i.value !== null && i.value !== undefined && i.value !== '');

export function CandidateInfo({ app }: { app: ApplicationDetail }) {
  const { hasRole, actsAsHr } = useAuth();
  const seesAll = actsAsHr || hasRole('BOARD');
  return (
    <Panel title={t('Thông tin ứng viên')}>
      <KeyValues
        items={filled([
          ...(seesAll
            ? [
                { label: 'Email', value: app.email },
                { label: t('Số điện thoại'), value: app.phone },
                { label: t('Ngày sinh'), value: fmtDate(app.birthDate) },
                { label: t('Địa chỉ'), value: app.address },
              ]
            : []),
          { label: t('Giới tính'), value: app.gender },
          { label: t('Công ty hiện tại'), value: app.currentCompany },
          { label: t('Chức danh hiện tại'), value: app.currentTitle },
          { label: t('Số năm kinh nghiệm'), value: app.yearsExperience === null ? null : t('{yearsExperience} năm', { yearsExperience: fmtNumber(app.yearsExperience, 1) }) },
          { label: t('Trình độ'), value: app.educationLevel ? EDUCATION_LEVELS[app.educationLevel] : null },
          { label: t('Trường'), value: app.school },
          { label: t('Chuyên ngành'), value: app.major },
          { label: t('Ngày có thể đi làm'), value: fmtDate(app.availableDate) },
          ...(seesAll
            ? [
                { label: t('Mức lương mong muốn'), value: app.expectedSalary ? t('{expectedSalary} đ', { expectedSalary: fmtNumber(app.expectedSalary, 0) }) : null },
                { label: t('Đường dẫn hồ sơ'), value: app.profileLink ? <a className="break-all underline" href={app.profileLink} target="_blank" rel="noreferrer">{app.profileLink}</a> : null },
                { label: t('Nguồn'), value: app.source && t(app.source) },
                { label: t('Ghi chú nội bộ'), value: app.note },
                { label: t('Lưu hồ sơ cho cơ hội sau'), value: app.retainConsentAt ? t('Đồng ý từ {retainConsentAt}', { retainConsentAt: fmtDate(app.retainConsentAt.slice(0, 10)) }) : t('Không, xóa 30 ngày sau khi kết thúc') },
              ]
            : []),
          ...(seesAll || hasRole('MANAGER') ? [{ label: t('Điểm AI'), value: app.aiHidden ? <span className="text-muted-foreground">{t('Hiện sau khi bạn nộp phiếu đánh giá phỏng vấn')}</span> : <AiScore score={app.aiScore} stale={app.aiStale} empty={t('Chưa có')} /> }] : []),
          { label: t('Lý do kết thúc'), value: app.endReason },
          { label: t('Đã gửi email từ chối'), value: fmtDateTime(app.rejectionEmailedAt) },
        ])}
      />
    </Panel>
  );
}
