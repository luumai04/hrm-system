import { Plus, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ReasonDialog } from '@/components/data/form';
import { StatusBadge } from '@/components/data/page';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Textarea } from '@/components/ui/textarea';
import { api } from '@/lib/api';
import { fmtDateTime, fmtNumber } from '@/lib/format';
import { useAction, useFetch } from '@/lib/hooks';
import { CRITERION_KINDS, RECOMMENDATIONS } from '@/lib/labels';
import { cn } from '@/lib/utils';

export interface ScoreItem {
  id: number;
  criterionName: string;
  requirement: string | null;
  weight: number;
  kind: string;
  score: number | null;
  unrated: boolean;
  note: string | null;
}

export interface CardQuestion {
  id: number | null;
  section: 'GENERAL' | 'SPECIFIC';
  source?: string;
  criterionName: string | null;
  question: string;
  expected: string | null;
  answer: string | null;
}

interface ScorecardData {
  interview: { id: number; name: string; startAt: string; status: string };
  scorecard: { id: number; status: string; comment: string | null; recommendation: string | null; score: number | null } | null;
  items: ScoreItem[];
  questions: CardQuestion[];
  canEdit: boolean;
  canScore: boolean;
  canReopen: boolean;
}

const SCALE = [1, 2, 3, 4, 5];
const SOURCES: Record<string, string> = { JOB: 'Câu hỏi của vị trí', AI: 'AI gợi ý', HR: 'HR thêm', INTERVIEWER: 'Bạn thêm' };
const SECTIONS = [
  { value: 'GENERAL', title: '2. Câu hỏi chung', note: 'Hỏi mọi ứng viên của vị trí như nhau để so sánh công bằng.' },
  { value: 'SPECIFIC', title: '3. Câu hỏi riêng', note: 'Làm rõ những điểm trong CV của ứng viên này.' },
] as const;

// Cùng công thức với back-end: "Chưa đánh giá được" bỏ khỏi mẫu số (chốt 13/12/2026).
export function liveScore(items: ScoreItem[]) {
  const rated = items.filter((i) => i.score !== null && !i.unrated);
  const weight = rated.reduce((sum, i) => sum + i.weight, 0);
  return {
    score: weight ? (rated.reduce((sum, i) => sum + (i.score! / 5) * i.weight, 0) * 100) / weight : null,
    rated: rated.length,
    needsCheck: items.some((i) => i.kind === 'REQUIRED' && i.unrated),
  };
}

function ScoreChoice({ item, disabled, onChange }: { item: ScoreItem; disabled: boolean; onChange: (patch: Partial<ScoreItem>) => void }) {
  const option = (active: boolean, label: string, patch: Partial<ScoreItem>, wide = false) => (
    <button
      key={label}
      type="button"
      disabled={disabled}
      aria-pressed={active}
      onClick={() => onChange(patch)}
      className={cn(
        'h-9 rounded-md border px-3 text-sm font-medium disabled:opacity-60',
        wide ? 'min-w-0' : 'num w-10',
        active ? 'border-primary bg-primary text-primary-foreground' : 'bg-background hover:bg-muted',
      )}
    >
      {label}
    </button>
  );
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label={`Điểm ${item.criterionName}`}>
      {SCALE.map((n) => option(!item.unrated && item.score === n, String(n), { score: n, unrated: false }))}
      {option(item.unrated, 'Chưa đánh giá được', { score: null, unrated: true }, true)}
    </div>
  );
}

// Phiếu phỏng vấn 4 phần: khung năng lực, câu hỏi chung, câu hỏi riêng, kết luận (chốt 13/12/2026).
export function ScorecardDialog({ interviewId, onClose }: { interviewId: number; onClose: () => void }) {
  const { data, isLoading, error } = useFetch<ScorecardData>(`/rec/interviews/${interviewId}/scorecard`);
  const [items, setItems] = useState<ScoreItem[]>([]);
  const [questions, setQuestions] = useState<CardQuestion[]>([]);
  const [comment, setComment] = useState('');
  const [recommendation, setRecommendation] = useState('');
  const [reopening, setReopening] = useState(false);
  useEffect(() => {
    if (!data) return;
    setItems(data.items);
    setQuestions(data.questions);
    setComment(data.scorecard?.comment ?? '');
    setRecommendation(data.scorecard?.recommendation ?? '');
  }, [data]);
  const save = useAction(
    async (submit: boolean) => {
      await api.put(`/rec/interviews/${interviewId}/scorecard`, {
        comment,
        recommendation: recommendation || null,
        items: items.map(({ id, score, unrated, note }) => ({ id, score, unrated, note: note?.trim() || null })),
        questions: questions.map(({ id, section, criterionName, question, expected, answer }) => ({ id, section, criterionName, question, expected, answer })),
        submit,
      });
      return submit;
    },
    { refresh: ['/rec', '/aie'], success: 'Đã lưu phiếu phỏng vấn.', onDone: (submit) => submit && onClose() },
  );
  const reopen = useAction((reason: string) => api.post(`/rec/scorecards/${data?.scorecard?.id}/reopen`, { reason }), { refresh: ['/rec', '/aie'], success: 'Đã mở lại phiếu.', onDone: () => setReopening(false) });

  const editItem = (id: number, patch: Partial<ScoreItem>) => setItems((list) => list.map((i) => (i.id === id ? { ...i, ...patch } : i)));
  const editQuestion = (index: number, patch: Partial<CardQuestion>) => setQuestions((list) => list.map((q, i) => (i === index ? { ...q, ...patch } : q)));
  const addQuestion = (section: CardQuestion['section']) => setQuestions((list) => [...list, { id: null, section, source: 'INTERVIEWER', criterionName: null, question: '', expected: null, answer: null }]);
  const live = liveScore(items);
  const card = data?.scorecard;
  const canEdit = Boolean(data?.canEdit);
  const canScore = Boolean(data?.canScore);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            Phiếu phỏng vấn {card ? <StatusBadge code={card.status} label={card.status === 'DRAFT' ? 'Chưa nộp' : undefined} /> : null}
          </DialogTitle>
          <DialogDescription>{data ? `${data.interview.name}, ${fmtDateTime(data.interview.startAt)}` : 'Đang tải...'}</DialogDescription>
        </DialogHeader>
        {error ? <p className="text-destructive">{error.message}</p> : null}
        {isLoading ? <p className="text-muted-foreground">Đang tải phiếu...</p> : null}
        {data && !card ? <p className="text-muted-foreground">HR chưa giao phiếu cho bạn ở vòng này. Khi được giao, bạn sẽ nhận thông báo.</p> : null}
        {data && card ? (
          <div className="space-y-5">
            {canEdit && !canScore ? <p className="tone-info rounded-md px-3 py-2 text-sm">Trước giờ phỏng vấn bạn có thể xem, sửa, thêm, bỏ câu hỏi. Chấm điểm mở từ {fmtDateTime(data.interview.startAt)}.</p> : null}
            {!canEdit && card.status === 'DRAFT' ? <p className="tone-warn rounded-md px-3 py-2 text-sm">Vòng phỏng vấn đã có kết quả nên phiếu bị khóa.</p> : null}

            <section className="space-y-3">
              <h3 className="font-semibold">1. Khung năng lực</h3>
              <p className="text-muted-foreground text-xs">Chấm 1 (rất kém) đến 5 (rất tốt), mỗi điểm cần ghi bằng chứng. Không đủ thông tin thì chọn "Chưa đánh giá được": tiêu chí đó không tính vào điểm.</p>
              {items.map((item) => (
                <fieldset key={item.id} className="space-y-1.5 border-t pt-3 first:border-t-0 first:pt-0">
                  <legend className="font-medium">
                    {item.criterionName}{' '}
                    <span className="text-muted-foreground text-xs font-normal">
                      {[item.requirement, `${item.weight}%`, CRITERION_KINDS[item.kind]].filter(Boolean).join(', ')}
                    </span>
                  </legend>
                  <ScoreChoice item={item} disabled={!canScore} onChange={(patch) => editItem(item.id, patch)} />
                  <Textarea
                    aria-label={`Bằng chứng cho ${item.criterionName}`}
                    className="min-h-9"
                    rows={1}
                    disabled={!canScore}
                    placeholder={item.unrated ? 'Lý do chưa đánh giá được (không bắt buộc)' : 'Bằng chứng: ứng viên đã nói hoặc làm gì'}
                    value={item.note ?? ''}
                    onChange={(e) => editItem(item.id, { note: e.target.value })}
                  />
                </fieldset>
              ))}
            </section>

            {SECTIONS.map((section) => (
              <section key={section.value} className="space-y-2">
                <h3 className="font-semibold">{section.title}</h3>
                <p className="text-muted-foreground text-xs">{section.note}</p>
                {questions.every((q) => q.section !== section.value) ? <p className="text-muted-foreground text-sm">Chưa có câu hỏi.</p> : null}
                <ol className="space-y-3">
                  {questions.map((q, index) =>
                    q.section === section.value ? (
                      <li key={index} className="bg-muted/50 space-y-1.5 rounded-lg p-2.5">
                        <div className="flex items-start gap-2">
                          <Textarea aria-label="Câu hỏi" className="bg-background min-h-9 flex-1" rows={1} disabled={!canEdit} value={q.question} onChange={(e) => editQuestion(index, { question: e.target.value })} />
                          {canEdit ? <Button variant="ghost" size="icon" aria-label="Bỏ câu hỏi" onClick={() => setQuestions((list) => list.filter((_, i) => i !== index))}><Trash2 /></Button> : null}
                        </div>
                        <p className="text-muted-foreground text-xs">
                          {[q.source ? SOURCES[q.source] : null, q.criterionName ? `Tiêu chí: ${q.criterionName}` : null, q.expected ? `Ý cần nghe: ${q.expected}` : null].filter(Boolean).join('. ')}
                        </p>
                        {canScore || q.answer ? (
                          <Textarea aria-label="Ghi chép câu trả lời" className="bg-background min-h-9" rows={1} disabled={!canScore} placeholder="Ghi chép câu trả lời" value={q.answer ?? ''} onChange={(e) => editQuestion(index, { answer: e.target.value })} />
                        ) : null}
                      </li>
                    ) : null,
                  )}
                </ol>
                {canEdit ? <Button variant="outline" size="sm" onClick={() => addQuestion(section.value)}><Plus />Thêm câu hỏi</Button> : null}
              </section>
            ))}

            <section className="space-y-3">
              <h3 className="font-semibold">4. Kết luận</h3>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <span>Điểm: <b className="num">{live.score === null ? '–' : fmtNumber(live.score, 1)}</b>/100</span>
                <span className="text-muted-foreground">Đã đánh giá <span className="num">{live.rated}/{items.length}</span> tiêu chí</span>
                {live.needsCheck ? <StatusBadge tone="warn" label="Cần xác minh: tiêu chí bắt buộc chưa đánh giá được" /> : null}
              </div>
              <fieldset disabled={!canScore}>
                <legend className="font-medium">Đề xuất</legend>
                <RadioGroup className="mt-1 flex flex-wrap gap-4" value={recommendation} onValueChange={setRecommendation}>
                  {Object.entries(RECOMMENDATIONS).map(([value, label]) => (
                    <label key={value} className="flex items-center gap-1.5">
                      <RadioGroupItem value={value} />
                      {label}
                    </label>
                  ))}
                </RadioGroup>
              </fieldset>
              <div className="space-y-1.5">
                <Label htmlFor="sc-comment">Nhận xét chung</Label>
                <Textarea id="sc-comment" disabled={!canScore} value={comment} onChange={(e) => setComment(e.target.value)} />
              </div>
              {card.status === 'SUBMITTED' ? <p className="text-muted-foreground">Phiếu đã nộp và bị khóa. Muốn sửa thì mở lại phiếu, sửa rồi nộp lại.</p> : null}
            </section>
          </div>
        ) : null}
        {canEdit ? (
          <DialogFooter>
            <Button variant="outline" disabled={save.isPending} onClick={() => save.mutate(false)}>Lưu</Button>
            <Button disabled={save.isPending || !canScore} onClick={() => save.mutate(true)}>Nộp phiếu</Button>
          </DialogFooter>
        ) : data?.canReopen ? (
          <DialogFooter>
            <Button variant="outline" onClick={() => setReopening(true)}>Mở lại phiếu</Button>
          </DialogFooter>
        ) : null}
        <ReasonDialog open={reopening} onOpenChange={setReopening} title="Mở lại phiếu phỏng vấn" submitLabel="Mở lại" busy={reopen.isPending} onSubmit={(reason) => reopen.mutate(reason)} />
      </DialogContent>
    </Dialog>
  );
}
