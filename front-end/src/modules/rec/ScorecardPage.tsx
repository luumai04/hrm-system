import { Plus, Printer, Trash2 } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { useParams } from 'react-router-dom';
import { t } from '@i18n';
import { ReasonDialog } from '@/components/data/form';
import { BackButton, StatusBadge } from '@/components/data/page';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { api } from '@/lib/api';
import { fmtDateTime, fmtNumber } from '@/lib/format';
import { useAction, useFetch } from '@/lib/hooks';
import { CRITERION_KINDS, INTERVIEW_MODES, RECOMMENDATIONS } from '@/lib/labels';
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
  interview: { id: number; applicationId: number; name: string; startAt: string; durationMinutes: number; mode: string; location: string | null; link: string | null; status: string; fullName: string; jobTitle: string };
  interviewerName: string;
  scorecard: { id: number; status: string; comment: string | null; recommendation: string | null; score: number | null; submittedAt: string | null } | null;
  items: ScoreItem[];
  questions: CardQuestion[];
  canEdit: boolean;
  canScore: boolean;
  canReopen: boolean;
}

const SCALE = [1, 2, 3, 4, 5];
const SOURCES: Record<string, string> = { JOB: t('Câu hỏi của vị trí'), AI: t('AI gợi ý'), HR: t('HR thêm'), INTERVIEWER: t('Bạn thêm') };
const SECTIONS = [
  { value: 'GENERAL', title: t('II. Câu hỏi chung'), note: t('Hỏi mọi ứng viên của vị trí như nhau để so sánh công bằng.') },
  { value: 'SPECIFIC', title: t('III. Câu hỏi riêng'), note: t('Làm rõ những điểm trong CV của ứng viên này.') },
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

// Ô nhập của biểu mẫu: còn sửa được thì là ô nhập, đã khóa thì in ra chữ để đọc và in rõ.
function FormText({ value, editable, label, placeholder, onChange, className }: { value: string; editable: boolean; label: string; placeholder?: string; onChange: (value: string) => void; className?: string }) {
  if (!editable) return <p className={cn('min-h-6 whitespace-pre-wrap', !value && 'text-muted-foreground', className)}>{value || '–'}</p>;
  return <Textarea aria-label={label} rows={1} className={cn('field-sizing-content min-h-9 print:resize-none print:text-sm print:shadow-none print:placeholder:text-transparent', className)} placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} />;
}

function Info({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex gap-2 border-b border-dashed py-1.5">
      <dt className="text-muted-foreground w-32 flex-none">{label}</dt>
      <dd className="min-w-0 font-medium">{children}</dd>
    </div>
  );
}

function SectionTitle({ title, note }: { title: string; note: string }) {
  return (
    <div className="mb-2">
      <h2 className="text-base font-semibold uppercase">{title}</h2>
      <p className="text-muted-foreground text-xs">{note}</p>
    </div>
  );
}

function ScoreRadio({ item, value, disabled, onChange }: { item: ScoreItem; value: 'unrated' | number; disabled: boolean; onChange: () => void }) {
  const checked = value === 'unrated' ? item.unrated : !item.unrated && item.score === value;
  const label = value === 'unrated' ? t('Chưa đánh giá được') : t('{value} điểm', { value });
  return (
    <label className={cn('flex size-11 items-center justify-center', disabled ? 'cursor-default' : 'cursor-pointer')}>
      <input type="radio" name={`score-${item.id}`} className="accent-primary size-4" aria-label={`${item.criterionName}: ${label}`} checked={checked} disabled={disabled} onChange={onChange} />
    </label>
  );
}

const pick = (value: 'unrated' | number): Partial<ScoreItem> => (value === 'unrated' ? { score: null, unrated: true } : { score: value, unrated: false });
const itemMeta = (item: ScoreItem) => [item.requirement, CRITERION_KINDS[item.kind]].filter(Boolean).join(', ');

// Phiếu phỏng vấn dạng biểu mẫu, in được (chốt 24/12/2026). Nội dung 4 phần giữ như chốt 13/12/2026.
export function ScorecardPage() {
  const interviewId = Number(useParams().id);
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
    (submit: boolean) =>
      api.put(`/rec/interviews/${interviewId}/scorecard`, {
        comment,
        recommendation: recommendation || null,
        items: items.map(({ id, score, unrated, note }) => ({ id, score, unrated, note: note?.trim() || null })),
        questions: questions.map(({ id, section, criterionName, question, expected, answer }) => ({ id, section, criterionName, question, expected, answer })),
        submit,
      }),
    { refresh: ['/rec', '/aie'], success: t('Đã lưu phiếu đánh giá phỏng vấn.') },
  );
  const reopen = useAction((reason: string) => api.post(`/rec/scorecards/${data?.scorecard?.id}/reopen`, { reason }), { refresh: ['/rec', '/aie'], success: t('Đã mở lại phiếu.'), onDone: () => setReopening(false) });

  const editItem = (id: number, patch: Partial<ScoreItem>) => setItems((list) => list.map((i) => (i.id === id ? { ...i, ...patch } : i)));
  const editQuestion = (index: number, patch: Partial<CardQuestion>) => setQuestions((list) => list.map((q, i) => (i === index ? { ...q, ...patch } : q)));
  const addQuestion = (section: CardQuestion['section']) => setQuestions((list) => [...list, { id: null, section, source: 'INTERVIEWER', criterionName: null, question: '', expected: null, answer: null }]);
  const live = liveScore(items);
  const card = data?.scorecard;
  const canEdit = Boolean(data?.canEdit);
  const canScore = Boolean(data?.canScore);
  const interview = data?.interview;

  return (
    <div className="mx-auto max-w-[960px]">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 print:hidden">
        <BackButton to="/tuyen-dung/phong-van" className="-ml-2" />
        {card ? <Button variant="outline" onClick={() => window.print()}><Printer />{t('In phiếu')}</Button> : null}
      </div>
      {error ? <p className="text-destructive">{error.message}</p> : null}
      {isLoading ? <p className="text-muted-foreground">{t('Đang tải phiếu...')}</p> : null}
      {data && interview ? (
        <article className="bg-card space-y-6 rounded-xl border p-4 shadow-xs md:p-8 print:rounded-none print:border-0 print:p-0 print:shadow-none">
          <header className="space-y-4">
            <div className="text-center">
              <h1 className="text-xl font-bold tracking-wide uppercase">{t('Phiếu đánh giá phỏng vấn')}</h1>
              {card ? <div className="mt-1 print:hidden"><StatusBadge code={card.status} label={card.status === 'DRAFT' ? t('Chưa nộp') : undefined} /></div> : null}
            </div>
            <dl className="grid gap-x-8 md:grid-cols-2 print:grid-cols-2">
              <Info label={t('Ứng viên')}>{interview.fullName}</Info>
              <Info label={t('Vị trí ứng tuyển')}>{interview.jobTitle}</Info>
              <Info label={t('Vòng phỏng vấn')}>{interview.name}</Info>
              <Info label={t('Thời gian')}><span className="num">{fmtDateTime(interview.startAt)}</span>{t(', {durationMinutes} phút', { durationMinutes: interview.durationMinutes })}</Info>
              <Info label={t('Hình thức@@phỏng vấn')}>{[INTERVIEW_MODES[interview.mode], interview.location].filter(Boolean).join(', ')}</Info>
              <Info label={t('Người phỏng vấn')}>{data.interviewerName}</Info>
            </dl>
          </header>

          {!card ? <p className="text-muted-foreground">{t('HR chưa giao phiếu cho bạn ở vòng này. Khi được giao, bạn sẽ nhận thông báo.')}</p> : null}
          {card ? (
            <>
              {canEdit && !canScore ? <p className="tone-info rounded-md px-3 py-2 text-sm print:hidden">{t('Trước giờ phỏng vấn bạn có thể xem, sửa, thêm, bỏ câu hỏi. Chấm điểm mở từ {startAt}.', { startAt: fmtDateTime(interview.startAt) })}</p> : null}
              {!canEdit && card.status === 'DRAFT' ? <p className="tone-warn rounded-md px-3 py-2 text-sm print:hidden">{t('Vòng phỏng vấn đã có kết quả nên phiếu bị khóa.')}</p> : null}

              <section>
                <SectionTitle title={t('I. Khung năng lực')} note={t('Chấm 1 (rất kém) đến 5 (rất tốt), mỗi điểm cần ghi dẫn chứng. Không đủ thông tin thì chọn "Chưa đánh giá được": tiêu chí đó không tính vào điểm.')} />
                {/* Màn rộng và bản in: bảng tick điểm như phiếu giấy. */}
                <table className="hidden w-full border-collapse text-sm md:table print:table">
                  <thead>
                    <tr className="bg-muted/60 [&>th]:border [&>th]:px-2 [&>th]:py-1.5 [&>th]:font-medium">
                      <th className="w-[26%] text-left">{t('Tiêu chí')}</th>
                      <th className="w-16">{t('Tỷ lệ')}</th>
                      {SCALE.map((n) => <th key={n} className="num w-11">{n}</th>)}
                      <th className="w-20 text-xs leading-tight">{t('Chưa đánh giá được')}</th>
                      <th className="text-left">{t('Dẫn chứng')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((item) => (
                      <tr key={item.id} className="break-inside-avoid align-top [&>td]:border">
                        <td className="px-2 py-1.5">
                          <div className="font-medium">{item.criterionName}</div>
                          <div className="text-muted-foreground text-xs">{itemMeta(item)}</div>
                        </td>
                        <td className="num px-2 py-1.5 text-center">{item.weight}%</td>
                        {[...SCALE, 'unrated' as const].map((v) => (
                          <td key={v} className="p-0">
                            <div className="flex justify-center"><ScoreRadio item={item} value={v} disabled={!canScore} onChange={() => editItem(item.id, pick(v))} /></div>
                          </td>
                        ))}
                        <td className="p-1">
                          <FormText editable={canScore} label={t('Dẫn chứng cho {criterionName}', { criterionName: item.criterionName })} className="border-0 shadow-none" placeholder={item.unrated ? t('Lý do (không bắt buộc)') : t('Ứng viên đã nói hoặc làm gì')} value={item.note ?? ''} onChange={(note) => editItem(item.id, { note })} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {/* Điện thoại: mỗi tiêu chí một khối để nút điểm đủ lớn. */}
                <div className="divide-y rounded-lg border md:hidden print:hidden">
                  {items.map((item) => (
                    <fieldset key={item.id} className="space-y-2 p-3">
                      <legend className="contents">
                        <span className="block font-medium">{item.criterionName} <span className="num text-muted-foreground font-normal">{item.weight}%</span></span>
                      </legend>
                      <p className="text-muted-foreground text-xs">{itemMeta(item)}</p>
                      <div className="flex flex-wrap gap-1.5">
                        {[...SCALE, 'unrated' as const].map((v) => {
                          const active = v === 'unrated' ? item.unrated : !item.unrated && item.score === v;
                          return (
                            <button key={v} type="button" disabled={!canScore} aria-pressed={active} onClick={() => editItem(item.id, pick(v))} className={cn('h-11 rounded-md border px-3 text-sm font-medium disabled:opacity-60', v === 'unrated' ? '' : 'num w-11', active ? 'border-primary bg-primary text-primary-foreground' : 'bg-background')}>
                              {v === 'unrated' ? t('Chưa đánh giá được') : v}
                            </button>
                          );
                        })}
                      </div>
                      <FormText editable={canScore} label={t('Dẫn chứng cho {criterionName}', { criterionName: item.criterionName })} placeholder={item.unrated ? t('Lý do chưa đánh giá được (không bắt buộc)') : t('Dẫn chứng: ứng viên đã nói hoặc làm gì')} value={item.note ?? ''} onChange={(note) => editItem(item.id, { note })} />
                    </fieldset>
                  ))}
                </div>
              </section>

              {SECTIONS.map((section) => {
                const rows = questions.map((q, index) => ({ q, index })).filter(({ q }) => q.section === section.value);
                return (
                  <section key={section.value}>
                    <SectionTitle title={section.title} note={section.note} />
                    <div className="relative overflow-x-auto">
                      <table className="w-full min-w-[560px] border-collapse text-sm print:min-w-0">
                        <thead>
                          <tr className="bg-muted/60 [&>th]:border [&>th]:px-2 [&>th]:py-1.5 [&>th]:text-left [&>th]:font-medium">
                            <th className="w-10 text-center">{t('STT')}</th>
                            <th className="w-[45%]">{t('Câu hỏi')}</th>
                            <th>{t('Ghi chép câu trả lời')}</th>
                            {canEdit ? <th className="w-11 print:hidden"><span className="sr-only">{t('Bỏ')}</span></th> : null}
                          </tr>
                        </thead>
                        <tbody>
                          {rows.length === 0 ? (
                            <tr><td colSpan={4} className="text-muted-foreground border px-2 py-3 text-center">{t('Chưa có câu hỏi.')}</td></tr>
                          ) : null}
                          {rows.map(({ q, index }, n) => (
                            <tr key={index} className="break-inside-avoid align-top [&>td]:border">
                              <td className="num px-2 py-2 text-center">{n + 1}</td>
                              <td className="space-y-1 p-1">
                                <FormText editable={canEdit} label={t('Câu hỏi')} className="border-0 shadow-none" value={q.question} onChange={(question) => editQuestion(index, { question })} />
                                <p className="text-muted-foreground px-1 text-xs">
                                  {[q.source ? SOURCES[q.source] : null, q.criterionName ? t('Tiêu chí: {criterionName}', { criterionName: q.criterionName }) : null, q.expected ? t('Ý cần nghe: {expected}', { expected: q.expected }) : null].filter(Boolean).join('. ')}
                                </p>
                              </td>
                              <td className="p-1">
                                <FormText editable={canScore} label={t('Ghi chép câu trả lời')} className="border-0 shadow-none" placeholder={canScore ? t('Ghi chép câu trả lời') : undefined} value={q.answer ?? ''} onChange={(answer) => editQuestion(index, { answer })} />
                              </td>
                              {canEdit ? (
                                <td className="p-0 print:hidden">
                                  <Button variant="ghost" size="icon" className="size-11" aria-label={t('Bỏ câu hỏi')} onClick={() => setQuestions((list) => list.filter((_, i) => i !== index))}><Trash2 /></Button>
                                </td>
                              ) : null}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {canEdit ? <Button variant="outline" size="sm" className="mt-2 print:hidden" onClick={() => addQuestion(section.value)}><Plus />{t('Thêm câu hỏi')}</Button> : null}
                  </section>
                );
              })}

              <section className="space-y-3">
                <SectionTitle title={t('IV. Kết luận')} note={t('Điểm tự tính theo tỷ lệ của các tiêu chí đã đánh giá.')} />
                <div className="grid gap-3 rounded-lg border p-3 md:grid-cols-[auto_1fr] md:items-center print:grid-cols-[auto_1fr]">
                  <div className="md:border-r md:pr-6 print:border-r print:pr-6">
                    <div className="text-muted-foreground text-xs">{t('Điểm')}</div>
                    <div><b className="num text-2xl">{live.score === null ? '–' : fmtNumber(live.score, 1)}</b>/100</div>
                    <div className="text-muted-foreground text-xs">{t('Đã đánh giá')} <span className="num">{live.rated}/{items.length}</span> {t('tiêu chí')}</div>
                  </div>
                  <fieldset disabled={!canScore} className="space-y-1">
                    <legend className="font-medium">{t('Đề xuất')}</legend>
                    <div className="flex flex-wrap gap-x-6">
                      {Object.entries(RECOMMENDATIONS).map(([value, label]) => (
                        <label key={value} className="flex min-h-11 items-center gap-2">
                          <input type="radio" name="recommendation" className="accent-primary size-4" checked={recommendation === value} onChange={() => setRecommendation(value)} />
                          {label}
                        </label>
                      ))}
                    </div>
                    {live.needsCheck ? <StatusBadge tone="warn" label={t('Cần xác minh: tiêu chí bắt buộc chưa đánh giá được')} /> : null}
                  </fieldset>
                </div>
                <div className="space-y-1">
                  <div className="font-medium">{t('Nhận xét chung')}</div>
                  <FormText editable={canScore} label={t('Nhận xét chung')} className="min-h-20" value={comment} onChange={setComment} />
                </div>
              </section>

              <footer className="grid break-inside-avoid grid-cols-2 gap-6 pt-2 text-center">
                <div>
                  <div className="text-muted-foreground">{t('Ngày nộp')}</div>
                  <div className="num mt-1">{card.submittedAt ? fmtDateTime(card.submittedAt) : '.... / .... / ........'}</div>
                </div>
                <div>
                  <div className="font-medium">{t('Người phỏng vấn')}</div>
                  <div className="text-muted-foreground text-xs">{t('(Ký, ghi rõ họ tên)')}</div>
                  <div className="mt-14">{data.interviewerName}</div>
                </div>
              </footer>
              {card.status === 'SUBMITTED' ? <p className="text-muted-foreground print:hidden">{t('Phiếu đã nộp và bị khóa. Muốn sửa thì mở lại phiếu, sửa rồi nộp lại.')}</p> : null}
            </>
          ) : null}
        </article>
      ) : null}

      {canEdit || data?.canReopen ? (
        <div className="bg-background/95 sticky bottom-0 -mx-4 mt-4 flex justify-end gap-2 border-t px-4 py-3 backdrop-blur md:-mx-6 md:px-6 print:hidden">
          {canEdit ? (
            <>
              <Button variant="outline" disabled={save.isPending} onClick={() => save.mutate(false)}>{t('Lưu')}</Button>
              <Button disabled={save.isPending || !canScore} onClick={() => save.mutate(true)}>{t('Nộp phiếu')}</Button>
            </>
          ) : (
            <Button variant="outline" onClick={() => setReopening(true)}>{t('Mở lại phiếu')}</Button>
          )}
        </div>
      ) : null}
      <ReasonDialog open={reopening} onOpenChange={setReopening} title={t('Mở lại phiếu đánh giá phỏng vấn')} submitLabel={t('Mở lại')} busy={reopen.isPending} onSubmit={(reason) => reopen.mutate(reason)} />
    </div>
  );
}
