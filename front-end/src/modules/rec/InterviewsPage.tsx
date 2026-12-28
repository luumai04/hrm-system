import { CalendarDays, List } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { t } from '@i18n';
import { DataBlock, PageHeader, Panel, StatusBadge, ViewSwitch } from '@/components/data/page';
import { DataTable } from '@/components/data/table';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/lib/auth';
import { fmtDateTime, shiftDate, todayText } from '@/lib/format';
import { useFetch } from '@/lib/hooks';
import { INTERVIEW_MODES } from '@/lib/labels';
import { InterviewWeek } from './InterviewWeek';

export interface InterviewRow {
  id: number;
  applicationId: number;
  name: string;
  startAt: string;
  durationMinutes: number;
  mode: string;
  status: string;
  fullName: string;
  jobTitle: string;
}

const VIEWS = [
  { value: 'list', label: t('Danh sách'), icon: List },
  { value: 'week', label: t('Lịch tuần'), icon: CalendarDays },
];

export function InterviewsPage() {
  const { can } = useAuth();
  const navigate = useNavigate();
  const [view, setView] = useState('week');
  const openCard = (id: number) => navigate(`/tuyen-dung/phong-van/${id}/phieu`);
  const canScore = can('rec.evaluation', 'create');
  const query = useFetch<InterviewRow[]>(view === 'list' ? '/rec/interviews' : null, { from: shiftDate(todayText(), -14), to: shiftDate(todayText(), 30) });
  return (
    <>
      <PageHeader title={t('Lịch phỏng vấn')} note={view === 'list' ? t('14 ngày trước đến 30 ngày tới') : undefined} actions={<ViewSwitch value={view} onChange={setView} options={VIEWS} />} />
      {view === 'week' ? <InterviewWeek onScore={canScore ? openCard : undefined} /> : null}
      {view === 'list' ? (
        <Panel>
          <DataBlock query={query}>
            {(rows) => (
              <DataTable
                rows={rows}
                rowKey={(r) => r.id}
                empty={t('Không có lịch phỏng vấn.')}
                onRowClick={(r) => navigate(`/tuyen-dung/ho-so/${r.applicationId}`)}
                columns={[
                  { header: t('Thời gian'), cell: (r) => <span className="num">{fmtDateTime(r.startAt)}</span> },
                  { header: t('Ứng viên'), cell: (r) => r.fullName, primary: true },
                  { header: t('Vị trí'), cell: (r) => r.jobTitle },
                  { header: t('Vòng'), cell: (r) => r.name },
                  { header: t('Hình thức@@phỏng vấn'), cell: (r) => INTERVIEW_MODES[r.mode] },
                  { header: t('Trạng thái'), cell: (r) => <StatusBadge code={r.status} /> },
                ]}
                actions={canScore ? (r) => (r.status === 'SCHEDULED' ? <Button size="sm" variant="ghost" onClick={() => openCard(r.id)}>{t('Phiếu đánh giá phỏng vấn')}</Button> : null) : undefined}
              />
            )}
          </DataBlock>
        </Panel>
      ) : null}
    </>
  );
}
