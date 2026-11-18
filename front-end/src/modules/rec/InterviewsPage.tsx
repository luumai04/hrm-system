import { CalendarDays, List } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { DataBlock, PageHeader, Panel, StatusBadge, ViewSwitch } from '@/components/data/page';
import { DataTable } from '@/components/data/table';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Textarea } from '@/components/ui/textarea';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fmtDateTime, shiftDate, todayText } from '@/lib/format';
import { useAction, useFetch } from '@/lib/hooks';
import { CRITERION_KINDS, INTERVIEW_MODES, RECOMMENDATIONS } from '@/lib/labels';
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

interface ScorecardData {
  interview: { id: number; name: string; startAt: string };
  criteria: { id: number; name: string; level: string; weight: number; kind: string }[];
  scorecard: { status: string; comment: string | null; recommendation: string | null; score: number | null } | null;
  items: { criterionName: string; score: number }[];
}

const SCALE = [1, 2, 3, 4, 5];

export function ScorecardDialog({ interviewId, onClose }: { interviewId: number; onClose: () => void }) {
  const { data } = useFetch<ScorecardData>(`/rec/interviews/${interviewId}/scorecard`);
  const [scores, setScores] = useState<Record<number, number>>({});
  const [comment, setComment] = useState('');
  const [recommendation, setRecommendation] = useState('');
  useEffect(() => {
    if (!data) return;
    setComment(data.scorecard?.comment ?? '');
    setRecommendation(data.scorecard?.recommendation ?? '');
    setScores(Object.fromEntries(data.criteria.flatMap((c) => {
      const saved = data.items.find((i) => i.criterionName === c.name);
      return saved ? [[c.id, saved.score]] : [];
    })));
  }, [data]);
  const save = useAction((submit: boolean) => api.put(`/rec/interviews/${interviewId}/scorecard`, {
    comment,
    recommendation: recommendation || null,
    scores: Object.entries(scores).map(([criterionId, score]) => ({ criterionId: Number(criterionId), score })),
    submit,
  }), { refresh: '/rec', success: 'Đã lưu phiếu đánh giá.', onDone: onClose });
  const submitted = data?.scorecard?.status === 'SUBMITTED';
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Phiếu đánh giá</DialogTitle>
          <DialogDescription>{data?.interview.name}. Chấm từ 1 (rất kém) đến 5 (rất tốt).</DialogDescription>
        </DialogHeader>
        {data ? (
          <div className="space-y-4">
            {data.criteria.map((c) => (
              <fieldset key={c.id} disabled={submitted}>
                <legend className="font-medium">
                  {c.name} <span className="text-muted-foreground text-xs font-normal">{c.level}, {c.weight}%, {CRITERION_KINDS[c.kind]}</span>
                </legend>
                <RadioGroup className="mt-1 flex gap-3" value={scores[c.id] ? String(scores[c.id]) : ''} onValueChange={(v) => setScores({ ...scores, [c.id]: Number(v) })}>
                  {SCALE.map((n) => (
                    <label key={n} className="flex items-center gap-1">
                      <RadioGroupItem value={String(n)} />
                      <span className="num">{n}</span>
                    </label>
                  ))}
                </RadioGroup>
              </fieldset>
            ))}
            <div className="space-y-1.5">
              <Label htmlFor="sc-comment">Nhận xét chung</Label>
              <Textarea id="sc-comment" disabled={submitted} value={comment} onChange={(e) => setComment(e.target.value)} />
            </div>
            <fieldset disabled={submitted}>
              <legend className="font-medium">Đề xuất</legend>
              <RadioGroup className="mt-1 flex gap-4" value={recommendation} onValueChange={setRecommendation}>
                {Object.entries(RECOMMENDATIONS).map(([value, label]) => (
                  <label key={value} className="flex items-center gap-1">
                    <RadioGroupItem value={value} />
                    {label}
                  </label>
                ))}
              </RadioGroup>
            </fieldset>
            {submitted ? <p className="text-muted-foreground">Phiếu đã nộp với điểm {data.scorecard?.score}. Cần HR mở lại để sửa.</p> : null}
          </div>
        ) : null}
        {!submitted ? (
          <DialogFooter>
            <Button variant="outline" disabled={save.isPending} onClick={() => save.mutate(false)}>Lưu nháp</Button>
            <Button disabled={save.isPending} onClick={() => save.mutate(true)}>Nộp phiếu</Button>
          </DialogFooter>
        ) : null}
      </DialogContent>
    </Dialog>
  );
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
                actions={canScore ? (r) => (r.status === 'SCHEDULED' ? <Button size="sm" variant="ghost" onClick={() => setScoring(r.id)}>Phiếu đánh giá</Button> : null) : undefined}
              />
            )}
          </DataBlock>
        </Panel>
      ) : null}
      {scoring ? <ScorecardDialog interviewId={scoring} onClose={() => setScoring(null)} /> : null}
    </>
  );
}
