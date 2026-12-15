import { CalendarDays, List } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { DataBlock, PageHeader, Panel, StatusBadge, ViewSwitch } from '@/components/data/page';
import { DataTable } from '@/components/data/table';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/lib/auth';
import { fmtDateTime, shiftDate, todayText } from '@/lib/format';
import { useFetch } from '@/lib/hooks';
import { INTERVIEW_MODES } from '@/lib/labels';
import { InterviewWeek } from './InterviewWeek';
import { ScorecardDialog } from './ScorecardDialog';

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
  { value: 'list', label: 'Danh sách', icon: List },
  { value: 'week', label: 'Lịch tuần', icon: CalendarDays },
];

export function InterviewsPage() {
  const { can } = useAuth();
  const navigate = useNavigate();
  const [scoring, setScoring] = useState<number | null>(null);
  const [view, setView] = useState('week');
  const canScore = can('rec.evaluation', 'create');
  const query = useFetch<InterviewRow[]>(view === 'list' ? '/rec/interviews' : null, { from: shiftDate(todayText(), -14), to: shiftDate(todayText(), 30) });
  return (
    <>
      <PageHeader title="Lịch phỏng vấn" note={view === 'list' ? '14 ngày trước đến 30 ngày tới' : undefined} actions={<ViewSwitch value={view} onChange={setView} options={VIEWS} />} />
      {view === 'week' ? <InterviewWeek onScore={canScore ? setScoring : undefined} /> : null}
      {view === 'list' ? (
        <Panel>
          <DataBlock query={query}>
            {(rows) => (
              <DataTable
                rows={rows}
                rowKey={(r) => r.id}
                empty="Không có lịch phỏng vấn."
                onRowClick={(r) => navigate(`/tuyen-dung/ho-so/${r.applicationId}`)}
                columns={[
                  { header: 'Thời gian', cell: (r) => <span className="num">{fmtDateTime(r.startAt)}</span> },
                  { header: 'Ứng viên', cell: (r) => r.fullName, primary: true },
                  { header: 'Vị trí', cell: (r) => r.jobTitle },
                  { header: 'Vòng', cell: (r) => r.name },
                  { header: 'Hình thức', cell: (r) => INTERVIEW_MODES[r.mode] },
                  { header: 'Trạng thái', cell: (r) => <StatusBadge code={r.status} /> },
                ]}
                actions={canScore ? (r) => (r.status === 'SCHEDULED' ? <Button size="sm" variant="ghost" onClick={() => setScoring(r.id)}>Phiếu phỏng vấn</Button> : null) : undefined}
              />
            )}
          </DataBlock>
        </Panel>
      ) : null}
      {scoring ? <ScorecardDialog interviewId={scoring} onClose={() => setScoring(null)} /> : null}
    </>
  );
}
