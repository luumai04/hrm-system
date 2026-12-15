import { RefreshCw, Sparkles } from 'lucide-react';
import { Fragment, useEffect, useRef, useState } from 'react';
import { ConfirmDialog, FormDialog, ReasonDialog } from '@/components/data/form';
import { DataBlock, Dash, ErrorBlock, KeyValues, Panel, StatusBadge } from '@/components/data/page';
import { DataTable } from '@/components/data/table';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { api, type ApiError } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { useAction, useFetch, useRefreshWhile } from '@/lib/hooks';
import { EDUCATION_LEVELS, MATCH_LEVELS } from '@/lib/labels';
import { AiStatus, isBusy } from './AiRanking';
import { CriteriaFromJd } from './CriteriaFromJd';

interface Result {
  id: number;
  name: string;
  groupName: string;
  requirement: string;
  weight: number;
  kind: 'REQUIRED' | 'PREFERRED';
  aiLevel: string;
  finalLevel: string;
  score: number;
  reason: string;
  evidence: string[];
  adjustedBy: string | null;
  adjustReason: string | null;
}

interface Run {
  id: number;
  status: string;
  cvVersion: number;
  criteriaVersion: number | null;
  llmModel: string | null;
  embeddingModel: string | null;
  promptVersion: string | null;
  aiScore: number | null;
  finalScore: number | null;
  queuedAt: string;
}

interface Profile {
  fullName: string | null;
  email: string | null;
  phone: string | null;
  education: { school: string | null; level: string | null; major: string | null; graduationYear: number | null }[];
  experience: { company: string | null; title: string | null; fromYear: number | null; fromMonth: number | null; toYear: number | null; toMonth: number | null; isCurrent: boolean; description: string | null }[];
  skills: string[];
  certificates: { name: string; issuer: string | null; year: number | null }[];
  languages: { language: string; level: string | null }[];
}

interface AiDetail {
  note: string;
  canManage: boolean;
  // Chốt 13/12/2026: người còn phiếu phỏng vấn chưa nộp chưa xem kết quả AI.
  hiddenUntilSubmit: boolean;
  status: string | null;
  evaluation: (Run & { summary: string | null; warnings: string[]; errorMessage: string | null; scoringText: string | null; anonymized: boolean | null; confirmedBy: string | null; confirmedAt: string | null }) | null;
  results: Result[];
  coverage: { known: number; total: number; needsCheck: boolean } | null;
  explanation: { strengths: Result[]; weaknesses: Result[]; unmet: Result[] };
  document: { profileSummary: string | null; pages: number; pagesRead: number; ocrPages: number; language: string; experienceMonths: number; warning: string | null; profile: Profile | null } | null;
  history: Run[];
}

const LEVEL_OPTIONS = Object.entries(MATCH_LEVELS).map(([value, { label }]) => ({ value, label }));
const WAITING_TEXT: Record<string, string> = {
  QUEUED: 'Hồ sơ đang trong hàng đợi. Nếu chờ lâu, hãy báo Admin kiểm tra mô hình AI.',
  PROCESSING: 'AI đang đọc CV và đối chiếu tiêu chí.',
  WAITING_CRITERIA: 'Vị trí chưa có bộ tiêu chí hợp lệ (tổng trọng số 100%). Lưu bộ tiêu chí xong, hồ sơ sẽ tự chạy tiếp.',
  WAITING_CONFIRM: 'Đã trích xuất thông tin từ CV. Xác nhận hồ sơ để AI bắt đầu chấm.',
};

const period = (year: number | null, month: number | null) => (year ? `${month ? `${String(month).padStart(2, '0')}/` : ''}${year}` : '?');
const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// BR-AIE-06: bằng chứng khớp sau khi bỏ qua khoảng trắng và hoa thường, nên tô sáng cũng phải khớp như vậy.
function CvText({ text, quote }: { text: string; quote: string | null }) {
  const mark = useRef<HTMLElement>(null);
  useEffect(() => {
    mark.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [quote]);
  const parts = quote ? text.split(new RegExp(`(${quote.trim().split(/\s+/).map(escapeRegex).join('\\s+')})`, 'iu')) : [text];
  return (
    <pre className="bg-muted max-h-[480px] overflow-auto rounded-lg p-3 font-sans text-sm break-words whitespace-pre-wrap">
      {parts.map((part, index) => (index % 2 ? <mark key={index} ref={index === 1 ? mark : undefined} className="tone-warn rounded-sm px-0.5">{part}</mark> : <Fragment key={index}>{part}</Fragment>))}
    </pre>
  );
}

function ExplainList({ title, rows, tone }: { title: string; rows: Result[]; tone: 'good' | 'warn' | 'bad' }) {
  return (
    <div className="min-w-0">
      <h3 className="mb-1 text-xs font-semibold">{title}</h3>
      {rows.length ? (
        <ul className="flex flex-wrap gap-1">
          {rows.map((r) => <li key={r.id}><StatusBadge tone={tone} label={r.name} /></li>)}
        </ul>
      ) : <Dash />}
    </div>
  );
}

function ProfileView({ document }: { document: NonNullable<AiDetail['document']> }) {
  const { profile } = document;
  if (!profile) return null;
  const years = Math.floor(document.experienceMonths / 12);
  return (
    <div className="space-y-4">
      <KeyValues
        items={[
          ...(profile.fullName || profile.email || profile.phone ? [{ label: 'Họ tên', value: profile.fullName }, { label: 'Email', value: profile.email }, { label: 'Số điện thoại', value: profile.phone }] : []),
          { label: 'Tổng kinh nghiệm', value: `${years ? `${years} năm ` : ''}${document.experienceMonths % 12} tháng` },
          { label: 'Ngôn ngữ của CV', value: document.language === 'vi' ? 'Tiếng Việt' : 'Tiếng Anh' },
          { label: 'Số trang', value: `${document.pagesRead}/${document.pages}${document.ocrPages ? `, ${document.ocrPages} trang đọc bằng OCR` : ''}` },
          { label: 'Kỹ năng', value: profile.skills.join(', ') },
          { label: 'Ngoại ngữ', value: profile.languages.map((l) => `${l.language}${l.level ? ` ${l.level}` : ''}`).join(', ') },
          { label: 'Chứng chỉ', value: profile.certificates.map((c) => `${c.name}${c.year ? ` (${c.year})` : ''}`).join(', ') },
        ]}
      />
      {profile.experience.length ? (
        <div>
          <h3 className="mb-1 text-xs font-semibold">Kinh nghiệm</h3>
          <ul className="space-y-2">
            {profile.experience.map((e, index) => (
              <li key={index}>
                <span className="font-medium">{e.title ?? 'Chưa rõ chức danh'}</span>{e.company ? `, ${e.company}` : ''}
                <span className="text-muted-foreground num block text-xs">{period(e.fromYear, e.fromMonth)} – {e.isCurrent ? 'Hiện tại' : period(e.toYear, e.toMonth)}</span>
                {e.description ? <span className="block">{e.description}</span> : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {profile.education.length ? (
        <div>
          <h3 className="mb-1 text-xs font-semibold">Học vấn</h3>
          <ul className="space-y-1">
            {profile.education.map((e, index) => (
              <li key={index}>{[e.school, e.level ? EDUCATION_LEVELS[e.level] : null, e.major, e.graduationYear].filter(Boolean).join(', ')}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

// F06, F07: HR đọc giải thích, bấm bằng chứng để đối chiếu với CV, sửa mức sai rồi xác nhận.
// Chốt 13/12/2026: "Không đủ thông tin" vẫn 0 điểm, nên HR cần biết điểm dựa trên bao nhiêu tiêu chí có dữ liệu.
export function CoverageNote({ known, total, needsCheck }: { known: number; total: number; needsCheck: boolean }) {
  return (
    <p className="flex flex-wrap items-center gap-2 text-sm">
      <span>Có dữ liệu <b className="num">{known}/{total}</b> tiêu chí.</span>
      {needsCheck ? <StatusBadge tone="warn" label="Cần xác minh" /> : null}
      {needsCheck ? <span className="text-muted-foreground text-xs">Tiêu chí thiếu dữ liệu tính 0 điểm; hỏi thêm ở vòng phỏng vấn trước khi kết luận.</span> : null}
    </p>
  );
}

export function AiEvaluation({ applicationId, jobId }: { applicationId: number; jobId: number }) {
  const path = `/aie/applications/${applicationId}`;
  const query = useFetch<AiDetail>(path);
  const [tab, setTab] = useState('result');
  const [quote, setQuote] = useState<string | null>(null);
  const [adjusting, setAdjusting] = useState<Result | null>(null);
  const [dialog, setDialog] = useState<'confirm' | 'reopen' | 'rerun' | 'criteria' | null>(null);
  const refresh = ['/aie', '/rec'];
  const close = () => setDialog(null);
  const evaluationId = query.data?.evaluation?.id;
  // AC-02.19: chưa có bộ tiêu chí thì mở hộp thoại tạo từ JD thay vì chỉ báo lỗi.
  const run = useAction(() => api.post(`${path}/run`), {
    refresh,
    success: 'Đã đưa hồ sơ vào hàng đợi phân tích.',
    onDone: close,
    onError: (error: ApiError) => {
      if (error.code !== 'MSG-AIE-03') return false;
      setDialog('criteria');
      return true;
    },
  });
  const confirm = useAction(() => api.post(`/aie/evaluations/${evaluationId}/confirm`), { refresh, success: 'Đã xác nhận kết quả.', onDone: close });
  const reopen = useAction((reason: string) => api.post(`/aie/evaluations/${evaluationId}/reopen`, { reason }), { refresh, success: 'Đã mở lại kết quả.', onDone: close });
  const adjust = useAction((v: { level?: unknown; reason?: unknown }) => api.put(`/aie/results/${adjusting?.id}`, v), { refresh, success: 'Đã điều chỉnh mức đáp ứng.', onDone: () => setAdjusting(null) });
  useRefreshWhile(isBusy(query.data?.status ?? null), query.refetch);

  const showEvidence = (text: string) => {
    setQuote(text);
    setTab('cv');
  };

  return (
    <Panel
      title={<span className="inline-flex items-center gap-1.5"><Sparkles aria-hidden className="text-primary size-4" />Đánh giá AI</span>}
      actions={
        query.data?.canManage ? (
          <span className="flex flex-wrap justify-end gap-2">
            {query.data.status ? (
              <Button size="sm" variant="outline" onClick={() => setDialog('rerun')}><RefreshCw />Chạy lại</Button>
            ) : (
              <Button size="sm" disabled={run.isPending} onClick={() => run.mutate()}><Sparkles />Phân tích</Button>
            )}
            {query.data.status === 'REVIEW' ? <Button size="sm" onClick={() => setDialog('confirm')}>Xác nhận</Button> : null}
            {query.data.status === 'CONFIRMED' ? <Button size="sm" variant="outline" onClick={() => setDialog('reopen')}>Mở lại</Button> : null}
          </span>
        ) : null
      }
    >
      <DataBlock query={query} rows={4}>
        {(data) => {
          const { evaluation, results, explanation, document, history, status } = data;
          const adjusted = evaluation && evaluation.aiScore !== evaluation.finalScore;
          const finished = status === 'REVIEW' || status === 'CONFIRMED';
          return (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-3">
                {finished && evaluation ? (
                  <span className="flex items-baseline gap-1.5">
                    <span className="num text-[28px] leading-none font-semibold">{evaluation.finalScore}</span>
                    <span className="text-muted-foreground text-xs">/100{adjusted ? `, AI gốc ${evaluation.aiScore}` : ''}</span>
                  </span>
                ) : null}
                <AiStatus status={status} />
                {evaluation?.warnings.map((name) => <StatusBadge key={name} tone="bad" label={`Chưa đạt tiêu chí bắt buộc: ${name}`} />)}
              </div>

              {data.hiddenUntilSubmit ? <p className="text-muted-foreground">Bạn còn phiếu phỏng vấn chưa nộp ở hồ sơ này. Kết quả AI hiện sau khi bạn nộp phiếu, để đánh giá không bị ảnh hưởng.</p> : null}
              {!status && !data.hiddenUntilSubmit ? <p className="text-muted-foreground">{data.canManage ? 'Hồ sơ chưa được phân tích. Bấm Phân tích để AI đọc CV, ẩn thông tin cá nhân và chấm theo bộ tiêu chí của vị trí.' : 'Chưa có kết quả đã xác nhận.'}</p> : null}
              {status && WAITING_TEXT[status] ? <p className="text-muted-foreground">{WAITING_TEXT[status]}</p> : null}
              {status === 'FAILED' && evaluation?.errorMessage ? <ErrorBlock message={evaluation.errorMessage} /> : null}
              {document?.profileSummary ? (
                <div className="rounded-lg border p-3">
                  <h3 className="mb-1 text-xs font-semibold">Tóm tắt ứng viên</h3>
                  <p className="whitespace-pre-line">{document.profileSummary}</p>
                </div>
              ) : null}
              {document?.warning ? <p role="status" className="tone-warn rounded-lg px-3 py-2 text-xs">{document.warning}</p> : null}

              {finished || document ? (
                <Tabs value={tab} onValueChange={setTab}>
                  <TabsList>
                    {finished ? <TabsTrigger value="result">Kết quả</TabsTrigger> : null}
                    {document ? <TabsTrigger value="profile">Hồ sơ trích xuất</TabsTrigger> : null}
                    {evaluation?.scoringText ? <TabsTrigger value="cv">Văn bản CV</TabsTrigger> : null}
                    {history.length ? <TabsTrigger value="history">Lịch sử</TabsTrigger> : null}
                  </TabsList>
                  {finished ? (
                    <TabsContent value="result" className="space-y-4">
                      {evaluation?.summary ? <p>{evaluation.summary}</p> : null}
                      {data.coverage ? <CoverageNote {...data.coverage} /> : null}
                      <div className="grid gap-3 sm:grid-cols-3">
                        <ExplainList title="Điểm mạnh" rows={explanation.strengths} tone="good" />
                        <ExplainList title="Điểm yếu" rows={explanation.weaknesses} tone="warn" />
                        <ExplainList title="Chưa đáp ứng" rows={explanation.unmet} tone="bad" />
                      </div>
                      <DataTable
                        rows={results}
                        rowKey={(r) => r.id}
                        columns={[
                          { header: 'Tiêu chí', primary: true, wrap: true, cell: (r) => <span>{r.name}{r.kind === 'REQUIRED' ? <span className="text-muted-foreground font-normal"> (bắt buộc)</span> : null}<span className="text-muted-foreground block text-xs font-normal">{r.requirement}, {r.weight}%</span></span> },
                          {
                            header: 'Mức',
                            cell: (r) => (
                              <span className="inline-flex flex-col items-start gap-1">
                                <StatusBadge tone={MATCH_LEVELS[r.finalLevel].tone} label={MATCH_LEVELS[r.finalLevel].label} />
                                {r.adjustedBy ? <span className="text-muted-foreground text-xs">HR điều chỉnh, AI: {MATCH_LEVELS[r.aiLevel].label}</span> : null}
                              </span>
                            ),
                          },
                          { header: 'Điểm', cell: (r) => r.score, align: 'right' },
                          {
                            header: 'Lý do và bằng chứng',
                            wrap: true,
                            cell: (r) => (
                              <span className="block">
                                {r.reason}
                                {r.adjustReason ? <span className="text-muted-foreground block text-xs">HR: {r.adjustReason}</span> : null}
                                {r.evidence.map((text) => (
                                  <button key={text} type="button" className="text-primary mt-1 block cursor-pointer text-left text-xs hover:underline" onClick={() => showEvidence(text)}>“{text}”</button>
                                ))}
                              </span>
                            ),
                          },
                        ]}
                        actions={data.canManage && status === 'REVIEW' ? (r) => <Button size="sm" variant="ghost" onClick={() => setAdjusting(r)}>Điều chỉnh</Button> : undefined}
                      />
                      {evaluation?.confirmedBy ? <p className="text-muted-foreground text-xs">{evaluation.confirmedBy} xác nhận lúc {fmtDateTime(evaluation.confirmedAt)}.</p> : null}
                    </TabsContent>
                  ) : null}
                  {document ? <TabsContent value="profile"><ProfileView document={document} /></TabsContent> : null}
                  {evaluation?.scoringText ? (
                    <TabsContent value="cv" className="space-y-2">
                      <p className="text-muted-foreground text-xs">Văn bản AI dùng để chấm{evaluation.anonymized ? ', thông tin cá nhân đã được ẩn' : ''}. File gốc xem ở khối CV.</p>
                      <CvText text={evaluation.scoringText} quote={quote} />
                    </TabsContent>
                  ) : null}
                  {history.length ? (
                    <TabsContent value="history">
                      <DataTable
                        rows={history}
                        rowKey={(h) => h.id}
                        columns={[
                          { header: 'Thời điểm', cell: (h) => <span className="num">{fmtDateTime(h.queuedAt)}</span>, primary: true },
                          { header: 'Trạng thái', cell: (h) => <AiStatus status={h.status} /> },
                          { header: 'CV', cell: (h) => `Bản ${h.cvVersion}` },
                          { header: 'Bộ tiêu chí', cell: (h) => (h.criteriaVersion ? `Bản ${h.criteriaVersion}` : <Dash />) },
                          { header: 'Mô hình', cell: (h) => h.llmModel ?? <Dash />, wrap: true },
                          { header: 'Điểm AI', cell: (h) => h.aiScore ?? <Dash />, align: 'right' },
                          { header: 'Sau điều chỉnh', cell: (h) => h.finalScore ?? <Dash />, align: 'right' },
                        ]}
                      />
                    </TabsContent>
                  ) : null}
                </Tabs>
              ) : null}
              <p className="text-muted-foreground text-xs">{data.note}.</p>
            </div>
          );
        }}
      </DataBlock>
      <FormDialog
        open={Boolean(adjusting)}
        onOpenChange={() => setAdjusting(null)}
        title={`Điều chỉnh: ${adjusting?.name ?? ''}`}
        description="Mức AI gốc vẫn được lưu lại."
        busy={adjust.isPending}
        initial={{ level: adjusting?.finalLevel }}
        fields={[
          { name: 'level', label: 'Mức đáp ứng', type: 'select', required: true, options: LEVEL_OPTIONS },
          { name: 'reason', label: 'Lý do điều chỉnh', type: 'textarea', required: true },
        ]}
        onSubmit={(v) => adjust.mutate(v)}
      />
      <ConfirmDialog open={dialog === 'confirm'} onOpenChange={close} title="Xác nhận kết quả" description="Sau khi xác nhận, Manager của phòng ban xem được kết quả này." busy={confirm.isPending} onConfirm={() => confirm.mutate()} />
      <CriteriaFromJd jobId={jobId} open={dialog === 'criteria'} onClose={close} onSaved={() => run.mutate()} />
      <ConfirmDialog open={dialog === 'rerun'} onOpenChange={close} title="Chạy lại phân tích" description="Tạo một lượt đánh giá mới. Kết quả hiện tại, kể cả phần HR đã điều chỉnh, chuyển thành lịch sử." confirmLabel="Chạy" busy={run.isPending} onConfirm={() => run.mutate()} />
      <ReasonDialog open={dialog === 'reopen'} onOpenChange={close} title="Mở lại kết quả" submitLabel="Mở lại" busy={reopen.isPending} onSubmit={(reason) => reopen.mutate(reason)} />
    </Panel>
  );
}
