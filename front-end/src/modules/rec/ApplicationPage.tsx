import { MoreHorizontal } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { FormDialog, ReasonDialog, toFormData, type Field, type FormValues } from '@/components/data/form';
import { DataBlock, Dash, KeyValues, PageHeader, Panel, StatusBadge } from '@/components/data/page';
import { DataTable } from '@/components/data/table';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { api, ApiError, fileUrl } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fmtDate, fmtDateTime, fmtNumber } from '@/lib/format';
import { useAction, useEmployeeOptions, useFetch, useOptions } from '@/lib/hooks';
import { EDUCATION_LEVELS, INTERVIEW_MODES, OUTCOMES, RECOMMENDATIONS, statusLabel, toOptions } from '@/lib/labels';
import { AiEvaluation } from '@/modules/aie/AiEvaluation';
import { InterviewQuestions } from '@/modules/aie/InterviewQuestions';
import { InterviewSummary } from '@/modules/aie/InterviewSummary';
import { employeeFields } from '@/modules/core/EmployeesPage';
import { CANDIDATE_PROFILE_KEYS, CONSENT_FIELD, candidateProfileFields, RETAIN_FIELD } from './candidateFields';
import { InterviewSlots } from './InterviewSlots';
import { ScorecardDialog, type CardQuestion, type ScoreItem } from './ScorecardDialog';
import { InviteDialog, OfferPanel, RejectionDialog } from './Letters';
import { AiScore, ConsiderDialog, needsConsiderWarning, OutcomeTag as OutcomeBadge } from './PipelineBoard';

interface Interview {
  id: number;
  round: number;
  name: string;
  startAt: string;
  durationMinutes: number;
  mode: string;
  location: string | null;
  link: string | null;
  status: string;
  invitedAt: string | null;
  result: string | null;
}

interface ApplicationDetail {
  id: number;
  candidateId: number;
  jobId: number;
  jobTitle: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  source: string | null;
  note: string | null;
  birthDate: string | null;
  gender: string | null;
  address: string | null;
  currentCompany: string | null;
  currentTitle: string | null;
  yearsExperience: number | null;
  educationLevel: string | null;
  school: string | null;
  major: string | null;
  expectedSalary: number | null;
  availableDate: string | null;
  profileLink: string | null;
  retainConsentAt: string | null;
  stage: string;
  // Tag kết quả theo giai đoạn hiện tại (chốt 13/12/2026).
  outcome: string | null;
  aiScore: number | null;
  aiHidden: boolean;
  aiStale: boolean;
  employeeId: number | null;
  endReason: string | null;
  rejectionEmailedAt: string | null;
  canRecordResult: boolean;
  cvs: { id: number; fileId: number; version: number; createdAt: string }[];
  history: { id: number; fromStage: string | null; toStage: string; actorName: string; reason: string | null; at: string }[];
  interviews: Interview[];
}

const profileOf = (app: ApplicationDetail) => Object.fromEntries(CANDIDATE_PROFILE_KEYS.map((key) => [key, app[key as keyof ApplicationDetail]]));

interface SubmittedCard {
  scorecard: { id: number; score: number | null; recommendation: string; comment: string };
  round: number;
  interviewName: string;
  interviewerName: string;
  items: ScoreItem[];
  questions: CardQuestion[];
  coverage: { rated: number; total: number; needsCheck: boolean };
}

interface Evaluation {
  blind: boolean;
  cards: SubmittedCard[];
  rounds: { interviewId: number; cards: { employeeId: number; name: string; scorecardId: number | null; status: string | null }[] }[];
  interviewScore: number | null;
  requiredWarning: boolean;
}

// Phiếu đã nộp, chỉ đọc, cho HR và quản lý xem lại.
function CardView({ card, onClose }: { card: SubmittedCard; onClose: () => void }) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Phiếu của {card.interviewerName}</DialogTitle>
          <DialogDescription>Vòng {card.round}: {card.interviewName}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <section>
            <h3 className="font-semibold">Khung năng lực</h3>
            <ul className="mt-1 space-y-2">
              {card.items.map((i) => (
                <li key={i.id}>
                  <span className="font-medium">{i.criterionName}</span>: {i.unrated ? <span className="text-muted-foreground">Chưa đánh giá được</span> : <b className="num">{i.score}/5</b>}
                  {i.note ? <span className="text-muted-foreground block text-xs">{i.note}</span> : null}
                </li>
              ))}
            </ul>
          </section>
          {(['GENERAL', 'SPECIFIC'] as const).map((section) =>
            card.questions.some((q) => q.section === section) ? (
              <section key={section}>
                <h3 className="font-semibold">{section === 'GENERAL' ? 'Câu hỏi chung' : 'Câu hỏi riêng'}</h3>
                <ol className="mt-1 list-decimal space-y-2 pl-5">
                  {card.questions.filter((q) => q.section === section).map((q, index) => (
                    <li key={index}>
                      {q.question}
                      <span className="text-muted-foreground block text-xs">{q.answer || 'Không ghi chép.'}</span>
                    </li>
                  ))}
                </ol>
              </section>
            ) : null,
          )}
          <section>
            <h3 className="font-semibold">Kết luận</h3>
            <p>
              Điểm <b className="num">{card.scorecard.score === null ? '–' : fmtNumber(card.scorecard.score, 1)}</b>, đã đánh giá <span className="num">{card.coverage.rated}/{card.coverage.total}</span> tiêu chí. Đề xuất: {RECOMMENDATIONS[card.scorecard.recommendation]}.
            </p>
            <p className="mt-1 whitespace-pre-line">{card.scorecard.comment}</p>
          </section>
        </div>
      </DialogContent>
    </Dialog>
  );
}

type Dialog = 'interview' | 'reject' | 'withdraw' | 'reopen' | 'convert' | 'confirm' | 'edit' | null;

const NEXT: Record<string, string> = { NEW: 'SCREENING', SCREENING: 'INTERVIEW', INTERVIEW: 'OFFER', OFFER: 'HIRED' };
const OPEN_STAGES = ['NEW', 'SCREENING', 'INTERVIEW', 'OFFER'];

type StageAction = { label: string; run: () => void };
// Khối thông tin chỉ hiện trường đã có dữ liệu, sửa ở menu Sửa thông tin.
const filled = (items: { label: string; value: ReactNode }[]) => items.filter((i) => i.value !== null && i.value !== undefined && i.value !== '');

function Evaluations({ id }: { id: number }) {
  const { can } = useAuth();
  const [reopening, setReopening] = useState<number | null>(null);
  const [viewing, setViewing] = useState<SubmittedCard | null>(null);
  const query = useFetch<Evaluation>(`/rec/applications/${id}/evaluations`);
  const reopen = useAction((reason: string) => api.post(`/rec/scorecards/${reopening}/reopen`, { reason }), { refresh: ['/rec', '/aie'], success: 'Đã mở lại phiếu.', onDone: () => setReopening(null) });
  return (
    <Panel title="Tổng hợp đánh giá">
      <DataBlock query={query}>
        {(data) => (
          <>
            {data.blind ? <p className="tone-info mb-2 rounded-md px-3 py-2 text-sm">Bạn còn phiếu phỏng vấn chưa nộp ở hồ sơ này. Điểm AI, điểm phỏng vấn và phiếu của người khác hiện sau khi bạn nộp phiếu.</p> : null}
            <p className="mb-2">
              Điểm phỏng vấn: <b className="num">{data.interviewScore ?? '–'}</b>
              {data.requiredWarning ? <span className="ml-2"><StatusBadge tone="bad" label="Chưa đạt tiêu chí bắt buộc" /></span> : null}
            </p>
            <DataTable
              rows={data.cards}
              rowKey={(c) => c.scorecard.id}
              empty="Chưa có phiếu đánh giá."
              columns={[
                { header: 'Vòng', cell: (c) => c.round, width: '60px' },
                { header: 'Người phỏng vấn', cell: (c) => c.interviewerName, primary: true },
                { header: 'Điểm', cell: (c) => c.scorecard.score, align: 'right' },
                {
                  header: 'Đã đánh giá',
                  cell: (c) => (
                    <span className="flex flex-wrap items-center gap-1.5">
                      <span className="num">{c.coverage.rated}/{c.coverage.total}</span>
                      {c.coverage.needsCheck ? <StatusBadge tone="warn" label="Cần xác minh" /> : null}
                    </span>
                  ),
                },
                { header: 'Đề xuất', cell: (c) => RECOMMENDATIONS[c.scorecard.recommendation] },
                { header: 'Nhận xét', cell: (c) => c.scorecard.comment },
              ]}
              onRowClick={setViewing}
              actions={(c) => (
                <>
                  <Button size="sm" variant="ghost" onClick={() => setViewing(c)}>Xem</Button>
                  {can('rec.interview', 'update') ? <Button size="sm" variant="ghost" onClick={() => setReopening(c.scorecard.id)}>Mở lại</Button> : null}
                </>
              )}
            />
          </>
        )}
      </DataBlock>
      <ReasonDialog open={Boolean(reopening)} onOpenChange={() => setReopening(null)} title="Mở lại phiếu phỏng vấn" submitLabel="Mở lại" busy={reopen.isPending} onSubmit={(reason) => reopen.mutate(reason)} />
      {viewing ? <CardView card={viewing} onClose={() => setViewing(null)} /> : null}
    </Panel>
  );
}

export function ApplicationPage() {
  const { can, hasRole, actsAsHr, me } = useAuth();
  const seesAll = actsAsHr || hasRole('BOARD');
  const seesCards = seesAll || hasRole('MANAGER');
  const { id } = useParams();
  const applicationId = Number(id);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [back, setBack] = useState(false);
  const [considering, setConsidering] = useState(false);
  const [resulting, setResulting] = useState<Interview | null>(null);
  const [rescheduling, setRescheduling] = useState<Interview | null>(null);
  const [cancelling, setCancelling] = useState<Interview | null>(null);
  const [scoring, setScoring] = useState<number | null>(null);
  const [force, setForce] = useState<FormValues | null>(null);
  const [tagging, setTagging] = useState(false);
  const [rejectionMail, setRejectionMail] = useState(false);
  const [inviting, setInviting] = useState<number | null>(null);
  // Tạo lịch xong mở luôn thư mời để HR xem và gửi, khỏi quay lại dòng của vòng.
  const inviteAfter = useRef(false);
  const pending = useRef<FormValues>({});
  // REC-04: giá trị đang nhập của form xếp lịch, để gợi ý khung giờ và điền giờ đã chọn.
  const [draft, setDraft] = useState<FormValues>({});
  const [slot, setSlot] = useState<FormValues | null>(null);
  const slots = <InterviewSlots interviewerIds={(draft.interviewerIds as string[] | undefined) ?? []} durationMinutes={Number(draft.durationMinutes) || 0} value={String(draft.startAt ?? '')} onPick={(startAt) => setSlot({ startAt })} />;
  const query = useFetch<ApplicationDetail>(`/rec/applications/${applicationId}`);
  const evaluation = useFetch<Evaluation>(seesCards ? `/rec/applications/${applicationId}/evaluations` : null);
  const roundCards = (interviewId: number) => evaluation.data?.rounds.find((r) => r.interviewId === interviewId)?.cards;
  const people = useEmployeeOptions();
  const { data: interviewers } = useFetch<{ employeeId: number; fullName: string }[]>('/rec/interviewers');
  const { data: settings } = useFetch<{ key: string; value: string[] }[]>(can('rec.settings') ? '/settings/rec' : null);
  const prefill = useFetch<FormValues>(dialog === 'convert' ? `/rec/applications/${applicationId}/prefill` : null);
  const departments = useOptions('/departments', { status: 'ACTIVE' });
  const positions = useOptions('/positions', { status: 'ACTIVE' });
  const refresh = '/rec';
  const close = () => setDialog(null);
  const post = (path: string) => (v: FormValues = {}) => api.post(`/rec/applications/${applicationId}/${path}`, v);
  const move = useAction(post('move'), { refresh, success: 'Đã chuyển giai đoạn.', onDone: () => { setBack(false); setConsidering(false); } });
  const conclude = useAction(post('conclude'), { refresh, success: 'Đã kết luận hồ sơ.', onDone: close });
  const reopen = useAction(post('reopen'), { refresh, success: 'Đã mở lại hồ sơ.', onDone: close });
  const confirm = useAction(post('confirm'), { refresh, success: 'Đã xác nhận hồ sơ.', onDone: close });
  const convert = useAction(post('convert'), { refresh: [refresh, '/employees'], success: 'Đã tạo nhân viên.', onDone: close });
  const schedule = useAction(post('interviews'), {
    refresh,
    success: 'Đã tạo lịch phỏng vấn.',
    onDone: (row: { id: number }) => {
      close();
      setForce(null);
      if (inviteAfter.current) setInviting(row.id);
    },
    onError: (error: ApiError) => {
      if (error.code !== 'MSG-REC-07') return false;
      toast.warning(`${error.message} Bấm Lưu lần nữa để vẫn lưu.`);
      setForce(pending.current);
      return true;
    },
  });
  const result = useAction((v: FormValues) => api.post(`/rec/interviews/${resulting?.id}/result`, v), { refresh: [refresh, '/aie'], success: 'Đã chốt kết quả vòng.', onDone: () => setResulting(null) });
  const assign = useAction((interviewId: number) => api.post<{ assigned: number }>(`/rec/interviews/${interviewId}/scorecards`), { refresh, onDone: (r: { assigned: number }) => toast.success(`Đã giao ${r.assigned} phiếu phỏng vấn.`) });
  const tag = useAction((v: FormValues) => api.post(`/rec/applications/${applicationId}/outcome`, { outcome: v.outcome || null }), { refresh, success: 'Đã cập nhật tag kết quả.', onDone: () => setTagging(false) });
  const missing = resulting ? (roundCards(resulting.id) ?? []).filter((c) => c.status !== 'SUBMITTED') : [];
  const reschedule = useAction((v: FormValues) => api.put(`/rec/interviews/${rescheduling?.id}`, v), { refresh, success: 'Đã đổi lịch.', onDone: () => setRescheduling(null) });
  const cancelRound = useAction((reason: string) => api.post(`/rec/interviews/${cancelling?.id}/cancel`, { reason }), { refresh, success: 'Đã hủy vòng phỏng vấn.', onDone: () => setCancelling(null) });
  const noShow = useAction((id: number) => api.post(`/rec/interviews/${id}/no-show`), { refresh, success: 'Đã đánh dấu ứng viên vắng.' });
  const updateCandidate = useAction((v: FormValues) => api.put(`/rec/candidates/${query.data?.candidateId}`, v), { refresh, success: 'Đã lưu thông tin ứng viên.', onDone: close });
  const uploadCv = useAction((file: File) => api.post(`/rec/applications/${applicationId}/cv`, toFormData({ cv: file })), { refresh, success: 'Đã thay CV.' });

  // Đã tuyển mà chưa chuyển thành nhân viên vẫn đóng được: ứng viên không đến hoặc công ty thu hồi.
  const canEnd = (app: ApplicationDetail) => OPEN_STAGES.includes(app.stage) || (app.stage === 'HIRED' && !app.employeeId);

  // Đầu trang chỉ có một nút chính theo giai đoạn (và nút Loại); việc ít dùng vào menu ⋯ (chốt 15/12/2026).
  function stageActions(app: ApplicationDetail): { primary: StageAction | null; more: StageAction[] } {
    const moveTo = (to: string): StageAction => ({ label: `Chuyển sang ${statusLabel(to)}`, run: () => (needsConsiderWarning(app.outcome, to) ? setConsidering(true) : move.mutate({ to })) });
    const scheduleStep: StageAction = { label: 'Tạo lịch phỏng vấn', run: () => setDialog('interview') };
    const next = NEXT[app.stage];
    const more: StageAction[] = [];
    let primary: StageAction | null = null;
    if (app.stage === 'CONFIRMING') primary = { label: 'Xác nhận hồ sơ', run: () => setDialog('confirm') };
    else if (app.stage === 'INTERVIEW') {
      // Đã chốt Đạt thì bước tiếp là Đề nghị, chưa thì xếp thêm vòng.
      const passed = app.outcome === 'PASS';
      primary = passed ? moveTo('OFFER') : scheduleStep;
      more.push(passed ? scheduleStep : moveTo('OFFER'));
    } else if (next) primary = moveTo(next);
    else if (app.stage === 'HIRED' && !app.employeeId) primary = { label: 'Chuyển thành nhân viên', run: () => setDialog('convert') };
    else if (app.stage === 'REJECTED' || app.stage === 'WITHDRAWN') {
      const reopenStep: StageAction = { label: 'Mở lại hồ sơ', run: () => setDialog('reopen') };
      primary = reopenStep;
      // Chốt 17/12/2026: HR gửi email từ chối; chưa gửi thì đó là việc còn thiếu nên làm nút chính.
      if (app.stage === 'REJECTED' && app.email && can('rec.candidate', 'update')) {
        const mailStep: StageAction = { label: app.rejectionEmailedAt ? 'Gửi lại email từ chối' : 'Gửi email từ chối', run: () => setRejectionMail(true) };
        if (app.rejectionEmailedAt) more.push(mailStep);
        else {
          primary = mailStep;
          more.push(reopenStep);
        }
      }
    }
    if (app.stage === 'SCREENING') more.push({ label: 'Tag kết quả', run: () => setTagging(true) });
    if (app.stage !== 'ANONYMIZED' && app.stage !== 'CONFIRMING') more.push({ label: 'Sửa thông tin', run: () => setDialog('edit') });
    if (['SCREENING', 'INTERVIEW', 'OFFER'].includes(app.stage)) more.push({ label: 'Lùi giai đoạn', run: () => setBack(true) });
    if (canEnd(app)) more.push({ label: 'Ứng viên rút', run: () => setDialog('withdraw') });
    return { primary, more };
  }

  const interviewFields: Field[] = [
    { name: 'name', label: 'Tên vòng', required: true },
    { name: 'startAt', label: 'Ngày giờ bắt đầu', type: 'datetime-local', required: true },
    { name: 'durationMinutes', label: 'Thời lượng (phút)', type: 'number', required: true },
    { name: 'mode', label: 'Hình thức', type: 'select', required: true, options: toOptions(INTERVIEW_MODES) },
    { name: 'location', label: 'Địa điểm', when: (v) => v.mode === 'ONSITE' },
    { name: 'link', label: 'Link họp', when: (v) => v.mode === 'ONLINE' },
    { name: 'interviewerIds', label: 'Người phỏng vấn', type: 'multi', required: true, options: (interviewers ?? []).map((i) => ({ value: String(i.employeeId), label: i.fullName })) },
  ];
  const rejectReasons = (settings?.find((s) => s.key === 'rec.reject_reasons')?.value ?? []).map((value) => ({ value, label: value }));
  const sources = (settings?.find((s) => s.key === 'rec.sources')?.value ?? []).map((value) => ({ value, label: value }));

  return (
    <DataBlock query={query} rows={8}>
      {(app) => {
        const isHr = can('rec.pipeline', 'update');
        const open = OPEN_STAGES.includes(app.stage);
        // Từ Phỏng vấn trở đi, vòng phỏng vấn và đánh giá lên đầu, Đánh giá AI xuống cuối.
        const interviewing = ['INTERVIEW', 'OFFER', 'HIRED'].includes(app.stage);
        const { primary, more } = stageActions(app);
        const aiBlock = can('aie.result') ? <AiEvaluation key="ai" applicationId={app.id} jobId={app.jobId} /> : null;
        const infoBlock = (
          <Panel key="info" title="Thông tin ứng viên">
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
                      { label: 'Link hồ sơ', value: app.profileLink ? <a className="break-all underline" href={app.profileLink} target="_blank" rel="noreferrer">{app.profileLink}</a> : null },
                      { label: 'Nguồn', value: app.source },
                      { label: 'Ghi chú nội bộ', value: app.note },
                      { label: 'Lưu hồ sơ cho cơ hội sau', value: app.retainConsentAt ? `Đồng ý từ ${fmtDate(app.retainConsentAt.slice(0, 10))}` : 'Không, xóa 30 ngày sau khi kết thúc' },
                    ]
                  : []),
                ...(seesAll || hasRole('MANAGER') ? [{ label: 'Điểm AI', value: app.aiHidden ? <span className="text-muted-foreground">Hiện sau khi bạn nộp phiếu phỏng vấn</span> : <AiScore score={app.aiScore} stale={app.aiStale} empty="Chưa có" /> }] : []),
                { label: 'Lý do kết thúc', value: app.endReason },
              { label: 'Đã gửi email từ chối', value: fmtDateTime(app.rejectionEmailedAt) },
              ])}
            />
          </Panel>
        );
        const interviewBlock = app.interviews.length || app.stage === 'INTERVIEW' ? (
          <div key="interviews" className="space-y-4">
            <Panel title="Vòng phỏng vấn">
              <DataTable
                rows={app.interviews}
                rowKey={(i) => i.id}
                empty="Chưa có vòng phỏng vấn."
                columns={[
                  { header: 'Vòng', cell: (i) => `${i.round}. ${i.name}`, primary: true },
                  {
                    header: 'Thời gian',
                    cell: (i) => (
                      <span className="block">
                        <span className="num">{fmtDateTime(i.startAt)}</span>
                        {isHr && i.invitedAt ? <span className="text-muted-foreground block text-xs">Đã gửi thư mời {fmtDateTime(i.invitedAt)}</span> : null}
                      </span>
                    ),
                  },
                  { header: 'Hình thức', cell: (i) => INTERVIEW_MODES[i.mode] },
                  { header: 'Kết quả', cell: (i) => (i.result ? <OutcomeBadge outcome={i.result} /> : <Dash />) },
                  ...(seesCards
                    ? [
                        {
                          header: 'Phiếu',
                          cell: (i: Interview) => {
                            const cards = roundCards(i.id) ?? [];
                            const given = cards.filter((c) => c.status).length;
                            if (!given) return <span className="text-muted-foreground text-xs">Chưa giao</span>;
                            return <span className="num text-xs" title={cards.map((c) => `${c.name}: ${c.status === 'SUBMITTED' ? 'đã nộp' : c.status ? 'chưa nộp' : 'chưa giao'}`).join('\n')}>{cards.filter((c) => c.status === 'SUBMITTED').length}/{cards.length} đã nộp</span>;
                          },
                        },
                      ]
                    : []),
                  { header: 'Trạng thái', cell: (i) => <StatusBadge code={i.status} /> },
                ]}
                actions={(i) => {
                  if (i.status !== 'SCHEDULED') return null;
                  const mine = can('rec.evaluation', 'create') && (!roundCards(i.id) || roundCards(i.id)!.some((c) => c.employeeId === me?.employeeId && c.status));
                  if (!isHr) {
                    return mine || app.canRecordResult ? (
                      <>
                        {mine ? <Button size="sm" variant="ghost" onClick={() => setScoring(i.id)}>Phiếu của tôi</Button> : null}
                        {app.canRecordResult ? <Button size="sm" variant="ghost" onClick={() => setResulting(i)}>Chốt kết quả</Button> : null}
                      </>
                    ) : null;
                  }
                  // Mỗi vòng một nút theo việc còn thiếu: giao phiếu, gửi thư mời, rồi chốt kết quả; việc khác vào menu.
                  const unassigned = (roundCards(i.id) ?? []).some((c) => !c.status);
                  const assignStep = { label: 'Giao phiếu', run: () => assign.mutate(i.id) };
                  const inviteStep = { label: i.invitedAt ? 'Gửi lại thư mời' : 'Gửi thư mời', run: () => setInviting(i.id) };
                  const resultStep = { label: 'Chốt kết quả', run: () => setResulting(i) };
                  const main = unassigned ? assignStep : !i.invitedAt ? inviteStep : resultStep;
                  const rest = [
                    ...[inviteStep, resultStep].filter((s) => s !== main),
                    ...(mine ? [{ label: 'Phiếu của tôi', run: () => setScoring(i.id) }] : []),
                    { label: 'Đổi lịch', run: () => setRescheduling(i) },
                    { label: 'Ứng viên vắng', run: () => noShow.mutate(i.id) },
                    { label: 'Hủy vòng', run: () => setCancelling(i) },
                  ];
                  return (
                    <>
                      <Button size="sm" variant="ghost" disabled={assign.isPending} onClick={main.run}>{main.label}</Button>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" className="size-8" aria-label={`Thao tác khác với ${i.name}`}><MoreHorizontal /></Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          {rest.map((item) => <DropdownMenuItem key={item.label} onSelect={item.run}>{item.label}</DropdownMenuItem>)}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </>
                  );
                }}
              />
            </Panel>
            {/* AIE-03, AIE-05: HR và Ban giám đốc; Manager, Interviewer không thấy (AC-03.11, 05.8). */}
            {seesAll && can('aie.result') && open ? <InterviewQuestions applicationId={app.id} jobId={app.jobId} /> : null}
            {(seesAll || hasRole('MANAGER')) && app.interviews.length ? <Evaluations id={app.id} /> : null}
            {seesAll && can('aie.result') && app.interviews.length ? <InterviewSummary applicationId={app.id} interviews={app.interviews} /> : null}
          </div>
        ) : null;
        return (
          <>
            <PageHeader
              title={app.fullName}
              note={<span className="flex flex-wrap items-center gap-2">{app.jobTitle} <StatusBadge code={app.stage} /> <OutcomeBadge outcome={app.outcome} /></span>}
              actions={
                isHr ? (
                  <>
                    {canEnd(app) ? <Button variant="outline" size="sm" onClick={() => setDialog('reject')}>Loại</Button> : null}
                    {primary ? <Button size="sm" disabled={move.isPending} onClick={primary.run}>{primary.label}</Button> : null}
                    {more.length ? (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="outline" size="icon" className="size-8" aria-label="Thao tác khác với hồ sơ"><MoreHorizontal /></Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          {more.map((item) => <DropdownMenuItem key={item.label} onSelect={item.run}>{item.label}</DropdownMenuItem>)}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    ) : null}
                  </>
                ) : null
              }
            />
            <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
              <div className="space-y-4">
                {interviewing ? [interviewBlock, infoBlock, aiBlock] : [aiBlock, infoBlock, interviewBlock]}
              </div>
              <div className="space-y-4">
                {/* Thư mời nhận việc chỉ có từ giai đoạn Đề nghị; hồ sơ đã kết thúc vẫn xem lại thư đã gửi. */}
                {can('rec.pipeline') && !['CONFIRMING', 'NEW', 'SCREENING'].includes(app.stage) ? <OfferPanel applicationId={app.id} stage={app.stage} canEdit={isHr} defaultWorkplace={null} /> : null}
                <Panel title="CV">
                  <ul className="space-y-1">
                    {app.cvs.map((cv, index) => (
                      <li key={cv.id}>
                        <a className="text-primary font-medium hover:underline" href={fileUrl(cv.fileId)} target="_blank" rel="noreferrer">Phiên bản {cv.version}</a>
                        {index === 0 ? <span className="text-muted-foreground"> hiện hành</span> : null}
                      </li>
                    ))}
                  </ul>
                  {can('rec.candidate', 'update') ? (
                    <label className="text-primary relative mt-2 block cursor-pointer text-xs font-medium hover:underline">
                      Thay CV mới
                      <input type="file" accept=".pdf,.docx" className="sr-only" onChange={(e) => e.target.files?.[0] && uploadCv.mutate(e.target.files[0])} />
                    </label>
                  ) : null}
                </Panel>
                <Panel title="Lịch sử giai đoạn">
                  <ul className="space-y-2 text-xs">
                    {app.history.map((h) => (
                      <li key={h.id}>
                        <span className="font-medium">{statusLabel(h.toStage)}</span>
                        <span className="text-muted-foreground block">{fmtDateTime(h.at)}, {h.actorName}{h.reason ? `. ${h.reason}` : ''}</span>
                      </li>
                    ))}
                  </ul>
                </Panel>
              </div>
            </div>

            <FormDialog
              open={dialog === 'edit'}
              onOpenChange={close}
              title="Sửa thông tin ứng viên"
              wide
              busy={updateCandidate.isPending}
              initial={{ fullName: app.fullName, email: app.email, phone: app.phone, source: app.source, note: app.note, retainConsent: Boolean(app.retainConsentAt), ...profileOf(app) }}
              fields={[
                { name: 'fullName', label: 'Họ và tên', required: true, full: true, section: 'Liên hệ' },
                { name: 'email', label: 'Email', type: 'email', section: 'Liên hệ' },
                { name: 'phone', label: 'Số điện thoại', section: 'Liên hệ' },
                { name: 'source', label: 'Nguồn', type: 'select', required: true, options: sources, section: 'Liên hệ' },
                ...candidateProfileFields,
                { name: 'note', label: 'Ghi chú nội bộ', type: 'textarea', full: true, section: 'Ghi chú' },
                RETAIN_FIELD,
              ]}
              onSubmit={(v) => updateCandidate.mutate(v)}
            />
            <FormDialog
              open={Boolean(rescheduling)}
              onOpenChange={() => setRescheduling(null)}
              title="Đổi lịch phỏng vấn"
              wide
              busy={reschedule.isPending}
              initial={rescheduling ? { ...rescheduling, startAt: rescheduling.startAt.slice(0, 16).replace(' ', 'T'), interviewerIds: [] } : undefined}
              fields={interviewFields}
              onChange={setDraft}
              patch={slot}
              onSubmit={(v) => reschedule.mutate({ name: v.name, startAt: v.startAt, durationMinutes: v.durationMinutes, mode: v.mode, location: v.location, link: v.link, interviewerIds: (v.interviewerIds as string[]).map(Number), force: true })}
            >
              {rescheduling ? slots : null}
            </FormDialog>
            <ReasonDialog open={Boolean(cancelling)} onOpenChange={() => setCancelling(null)} title="Hủy vòng phỏng vấn" submitLabel="Hủy vòng" busy={cancelRound.isPending} onSubmit={(reason) => cancelRound.mutate(reason)} />
            <ConsiderDialog open={considering} onClose={() => setConsidering(false)} busy={move.isPending} onConfirm={() => move.mutate({ to: 'OFFER' })} />
            <ReasonDialog open={back} onOpenChange={setBack} title="Lùi giai đoạn" busy={move.isPending} onSubmit={(reason) => move.mutate({ to: Object.keys(NEXT).find((k) => NEXT[k] === app.stage), reason })} />
            <FormDialog open={dialog === 'reject'} onOpenChange={close} title="Loại hồ sơ" busy={conclude.isPending} fields={[{ name: 'reason', label: 'Lý do', type: 'select', required: true, options: rejectReasons }, { name: 'note', label: 'Ghi chú', type: 'textarea' }]} onSubmit={(v) => conclude.mutate({ ...v, stage: 'REJECTED' })} />
            <ReasonDialog open={dialog === 'withdraw'} onOpenChange={close} title="Ứng viên rút" busy={conclude.isPending} onSubmit={(reason) => conclude.mutate({ stage: 'WITHDRAWN', reason })} />
            <ReasonDialog open={dialog === 'reopen'} onOpenChange={close} title="Mở lại hồ sơ" busy={reopen.isPending} onSubmit={(reason) => reopen.mutate({ reason })} />
            <FormDialog
              open={dialog === 'interview'}
              onOpenChange={close}
              title="Tạo lịch phỏng vấn"
              wide
              busy={schedule.isPending}
              initial={{ mode: 'ONSITE', durationMinutes: 60, interviewerIds: [], sendInvite: true }}
              fields={[...interviewFields, { name: 'sendInvite', label: 'Gửi thư mời cho ứng viên ngay sau khi lưu', type: 'bool', full: true }]}
              onChange={setDraft}
              patch={slot}
              onSubmit={(v) => {
                const { sendInvite, ...rest } = v;
                inviteAfter.current = Boolean(sendInvite);
                const body = { ...rest, interviewerIds: (v.interviewerIds as string[]).map(Number), force: Boolean(force) };
                pending.current = body;
                schedule.mutate(body);
              }}
            >
              {dialog === 'interview' ? slots : null}
            </FormDialog>
            <FormDialog
              open={dialog === 'confirm'}
              onOpenChange={close}
              title="Xác nhận hồ sơ"
              description="Kiểm tra thông tin ứng viên trước khi đưa vào pipeline."
              wide
              busy={confirm.isPending}
              initial={{ fullName: app.fullName, email: app.email, phone: app.phone, ...profileOf(app) }}
              fields={[
                { name: 'fullName', label: 'Họ và tên', required: true, full: true, section: 'Liên hệ' },
                { name: 'email', label: 'Email', type: 'email', section: 'Liên hệ' },
                { name: 'phone', label: 'Số điện thoại', section: 'Liên hệ' },
                { name: 'source', label: 'Nguồn', type: 'select', required: true, options: sources, section: 'Liên hệ' },
                ...candidateProfileFields,
                CONSENT_FIELD,
                RETAIN_FIELD,
              ]}
              onSubmit={(v) => confirm.mutate(v)}
            />
            <FormDialog
              open={Boolean(resulting)}
              onOpenChange={() => setResulting(null)}
              title={`Chốt kết quả ${resulting?.name ?? ''}`}
              description={missing.length ? `Còn ${missing.length} phiếu chưa nộp: ${missing.map((c) => c.name).join(', ')}. Chốt khi thiếu phiếu cần ghi rõ lý do.` : 'Kết quả vòng là tag kết quả của hồ sơ ở giai đoạn Phỏng vấn.'}
              busy={result.isPending}
              fields={[
                { name: 'result', label: 'Kết quả', type: 'select', required: true, options: Object.entries(OUTCOMES).map(([value, o]) => ({ value, label: o.label })) },
                { name: 'note', label: 'Nhận xét', type: 'textarea' },
                ...(missing.length ? [{ name: 'forceReason', label: 'Lý do chốt khi thiếu phiếu', type: 'textarea' as const, required: true }] : []),
              ]}
              onSubmit={(v) => result.mutate({ ...v, force: missing.length > 0 })}
            />
            <FormDialog
              open={dialog === 'convert' && Boolean(prefill.data)}
              onOpenChange={close}
              title="Chuyển thành nhân viên"
              wide
              submitLabel="Tạo nhân viên"
              busy={convert.isPending}
              initial={prefill.data ? { ...prefill.data, departmentId: String(prefill.data.departmentId), positionId: String(prefill.data.positionId), employeeType: 'PROBATION' } : undefined}
              fields={employeeFields(departments, positions, people)}
              onSubmit={(v) => convert.mutate(v)}
            />
            {inviting ? <InviteDialog interviewId={inviting} onClose={() => setInviting(null)} /> : null}
            {rejectionMail ? <RejectionDialog applicationId={app.id} onClose={() => setRejectionMail(false)} /> : null}
            {scoring ? <ScorecardDialog interviewId={scoring} onClose={() => setScoring(null)} /> : null}
            <FormDialog
              open={tagging}
              onOpenChange={setTagging}
              title="Tag kết quả sàng lọc"
              description="Tag gắn với giai đoạn hiện tại và tự xóa khi hồ sơ chuyển giai đoạn."
              busy={tag.isPending}
              initial={{ outcome: app.outcome ?? '' }}
              fields={[{ name: 'outcome', label: 'Tag', type: 'select', options: Object.entries(OUTCOMES).map(([value, o]) => ({ value, label: o.label })) }]}
              onSubmit={(v) => tag.mutate(v)}
            />
          </>
        );
      }}
    </DataBlock>
  );
}
