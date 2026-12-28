import type { ReactNode } from 'react';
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
    <Panel title="Thông tin ứng viên">
      <KeyValues
        items={filled([
          ...(seesAll
            ? [
                { label: 'Email', value: app.email },
                { label: 'Số điện thoại', value: app.phone },
                { label: 'Ngày sinh', value: fmtDate(app.birthDate) },
                { label: 'Địa chỉ', value: app.address },
              ]
            : []),
          { label: 'Giới tính', value: app.gender },
          { label: 'Công ty hiện tại', value: app.currentCompany },
          { label: 'Chức danh hiện tại', value: app.currentTitle },
          { label: 'Số năm kinh nghiệm', value: app.yearsExperience === null ? null : `${fmtNumber(app.yearsExperience, 1)} năm` },
          { label: 'Trình độ', value: app.educationLevel ? EDUCATION_LEVELS[app.educationLevel] : null },
          { label: 'Trường', value: app.school },
          { label: 'Chuyên ngành', value: app.major },
          { label: 'Ngày có thể đi làm', value: fmtDate(app.availableDate) },
          ...(seesAll
            ? [
                { label: 'Mức lương mong muốn', value: app.expectedSalary ? `${fmtNumber(app.expectedSalary, 0)} đ` : null },
                { label: 'Đường dẫn hồ sơ', value: app.profileLink ? <a className="break-all underline" href={app.profileLink} target="_blank" rel="noreferrer">{app.profileLink}</a> : null },
                { label: 'Nguồn', value: app.source },
                { label: 'Ghi chú nội bộ', value: app.note },
                { label: 'Lưu hồ sơ cho cơ hội sau', value: app.retainConsentAt ? `Đồng ý từ ${fmtDate(app.retainConsentAt.slice(0, 10))}` : 'Không, xóa 30 ngày sau khi kết thúc' },
              ]
            : []),
          ...(seesAll || hasRole('MANAGER') ? [{ label: 'Điểm AI', value: app.aiHidden ? <span className="text-muted-foreground">Hiện sau khi bạn nộp phiếu đánh giá phỏng vấn</span> : <AiScore score={app.aiScore} stale={app.aiStale} empty="Chưa có" /> }] : []),
          { label: 'Lý do kết thúc', value: app.endReason },
          { label: 'Đã gửi email từ chối', value: fmtDateTime(app.rejectionEmailedAt) },
        ])}
      />
    </Panel>
  );
}
