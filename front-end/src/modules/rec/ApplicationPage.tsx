import { Plus } from 'lucide-react';
import { useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { FormDialog, ReasonDialog, toFormData, type Field, type FormValues } from '@/components/data/form';
import { DataBlock, Dash, KeyValues, PageHeader, Panel, StatusBadge } from '@/components/data/page';
import { DataTable } from '@/components/data/table';
import { Button } from '@/components/ui/button';
import { api, ApiError, fileUrl } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fmtDate, fmtDateTime, fmtNumber } from '@/lib/format';
import { useAction, useEmployeeOptions, useFetch, useOptions } from '@/lib/hooks';
import { EDUCATION_LEVELS, INTERVIEW_MODES, RECOMMENDATIONS, statusLabel, toOptions } from '@/lib/labels';
import { AiEvaluation } from '@/modules/aie/AiEvaluation';
import { InterviewQuestions } from '@/modules/aie/InterviewQuestions';
import { InterviewSummary } from '@/modules/aie/InterviewSummary';
import { employeeFields } from '@/modules/core/EmployeesPage';
import { CANDIDATE_PROFILE_KEYS, candidateProfileFields } from './candidateFields';
import { InterviewSlots } from './InterviewSlots';
import { ScorecardDialog } from './InterviewsPage';
import { InviteButton, OfferPanel } from './Letters';
import { AiScore } from './PipelineBoard';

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
  stage: string;
  aiScore: number | null;
  aiStale: boolean;
  employeeId: number | null;
  endReason: string | null;
  cvs: { id: number; fileId: number; version: number; createdAt: string }[];
  history: { id: number; fromStage: string | null; toStage: string; actorName: string; reason: string | null; at: string }[];
  interviews: Interview[];
}

const profileOf = (app: ApplicationDetail) => Object.fromEntries(CANDIDATE_PROFILE_KEYS.map((key) => [key, app[key as keyof ApplicationDetail]]));

interface Evaluation {
  cards: { scorecard: { id: number; score: number; recommendation: string; comment: string }; round: number; interviewerName: string; items: { criterionName: string; score: number }[] }[];
  interviewScore: number | null;
  requiredWarning: boolean;
}

type Dialog = 'interview' | 'reject' | 'withdraw' | 'reopen' | 'convert' | 'confirm' | 'edit' | null;

const NEXT: Record<string, string> = { NEW: 'SCREENING', SCREENING: 'INTERVIEW', INTERVIEW: 'OFFER', OFFER: 'HIRED' };

function Evaluations({ id }: { id: number }) {
  const { can } = useAuth();
  const [reopening, setReopening] = useState<number | null>(null);
  const query = useFetch<Evaluation>(`/rec/applications/${id}/evaluations`);
  const reopen = useAction((reason: string) => api.post(`/rec/scorecards/${reopening}/reopen`, { reason }), { refresh: '/rec', success: 'Đã mở lại phiếu.', onDone: () => setReopening(null) });
  return (
    <Panel title="Tổng hợp đánh giá">
      <DataBlock query={query}>
        {(data) => (
          <>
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
                { header: 'Đề xuất', cell: (c) => RECOMMENDATIONS[c.scorecard.recommendation] },
                { header: 'Nhận xét', cell: (c) => c.scorecard.comment },
              ]}
              actions={can('rec.interview', 'update') ? (c) => <Button size="sm" variant="ghost" onClick={() => setReopening(c.scorecard.id)}>Mở lại</Button> : undefined}
            />
          </>
        )}
      </DataBlock>
      <ReasonDialog open={Boolean(reopening)} onOpenChange={() => setReopening(null)} title="Mở lại phiếu đánh giá" submitLabel="Mở lại" busy={reopen.isPending} onSubmit={(reason) => reopen.mutate(reason)} />
    </Panel>
  );
}

export function ApplicationPage() {
  const { can, hasRole } = useAuth();
  const seesAll = hasRole('HR') || hasRole('BOARD');
  const { id } = useParams();
  const applicationId = Number(id);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [back, setBack] = useState(false);
  const [resulting, setResulting] = useState<Interview | null>(null);
  const [rescheduling, setRescheduling] = useState<Interview | null>(null);
  const [cancelling, setCancelling] = useState<Interview | null>(null);
  const [scoring, setScoring] = useState<number | null>(null);
  const [force, setForce] = useState<FormValues | null>(null);
  const pending = useRef<FormValues>({});
  // REC-04: giá trị đang nhập của form xếp lịch, để gợi ý khung giờ và điền giờ đã chọn.
  const [draft, setDraft] = useState<FormValues>({});
  const [slot, setSlot] = useState<FormValues | null>(null);
  const slots = <InterviewSlots interviewerIds={(draft.interviewerIds as string[] | undefined) ?? []} durationMinutes={Number(draft.durationMinutes) || 0} value={String(draft.startAt ?? '')} onPick={(startAt) => setSlot({ startAt })} />;
  const query = useFetch<ApplicationDetail>(`/rec/applications/${applicationId}`);
  const people = useEmployeeOptions();
  const { data: interviewers } = useFetch<{ employeeId: number; fullName: string }[]>('/rec/interviewers');
  const { data: settings } = useFetch<{ key: string; value: string[] }[]>(can('rec.settings') ? '/settings/rec' : null);
  const prefill = useFetch<FormValues>(dialog === 'convert' ? `/rec/applications/${applicationId}/prefill` : null);
  const departments = useOptions('/departments', { status: 'ACTIVE' });
  const positions = useOptions('/positions', { status: 'ACTIVE' });
  const refresh = '/rec';
  const close = () => setDialog(null);
  const post = (path: string) => (v: FormValues = {}) => api.post(`/rec/applications/${applicationId}/${path}`, v);
  const move = useAction(post('move'), { refresh, success: 'Đã chuyển giai đoạn.', onDone: () => setBack(false) });
  const conclude = useAction(post('conclude'), { refresh, success: 'Đã kết luận hồ sơ.', onDone: close });
  const reopen = useAction(post('reopen'), { refresh, success: 'Đã mở lại hồ sơ.', onDone: close });
  const confirm = useAction(post('confirm'), { refresh, success: 'Đã xác nhận hồ sơ.', onDone: close });
  const convert = useAction(post('convert'), { refresh: [refresh, '/employees'], success: 'Đã tạo nhân viên.', onDone: close });
  const schedule = useAction(post('interviews'), {
    refresh,
    success: 'Đã tạo lịch phỏng vấn.',
    onDone: () => { close(); setForce(null); },
    onError: (error: ApiError) => {
      if (error.code !== 'MSG-REC-07') return false;
      toast.warning(`${error.message} Bấm Lưu lần nữa để vẫn lưu.`);
      setForce(pending.current);
      return true;
    },
  });
  const result = useAction((v: FormValues) => api.post(`/rec/interviews/${resulting?.id}/result`, v), { refresh, success: 'Đã ghi kết quả vòng.', onDone: () => setResulting(null) });
  const reschedule = useAction((v: FormValues) => api.put(`/rec/interviews/${rescheduling?.id}`, v), { refresh, success: 'Đã đổi lịch.', onDone: () => setRescheduling(null) });
  const cancelRound = useAction((reason: string) => api.post(`/rec/interviews/${cancelling?.id}/cancel`, { reason }), { refresh, success: 'Đã hủy vòng phỏng vấn.', onDone: () => setCancelling(null) });
  const noShow = useAction((id: number) => api.post(`/rec/interviews/${id}/no-show`), { refresh, success: 'Đã đánh dấu ứng viên vắng.' });
  const updateCandidate = useAction((v: FormValues) => api.put(`/rec/candidates/${query.data?.candidateId}`, v), { refresh, success: 'Đã lưu thông tin ứng viên.', onDone: close });
  const uploadCv = useAction((file: File) => api.post(`/rec/applications/${applicationId}/cv`, toFormData({ cv: file })), { refresh, success: 'Đã thay CV.' });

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
        const next = NEXT[app.stage];
        const open = ['NEW', 'SCREENING', 'INTERVIEW', 'OFFER'].includes(app.stage);
        return (
          <>
            <PageHeader
              title={app.fullName}
              note={<span className="flex flex-wrap items-center gap-2">{app.jobTitle} <StatusBadge code={app.stage} /></span>}
              actions={
                isHr ? (
                  <>
                    {app.stage === 'CONFIRMING' ? <Button size="sm" onClick={() => setDialog('confirm')}>Xác nhận hồ sơ</Button> : null}
                    {app.stage !== 'ANONYMIZED' && app.stage !== 'CONFIRMING' ? <Button variant="outline" size="sm" onClick={() => setDialog('edit')}>Sửa thông tin</Button> : null}
                    {['SCREENING', 'INTERVIEW', 'OFFER'].includes(app.stage) ? <Button variant="outline" size="sm" onClick={() => setBack(true)}>Lùi giai đoạn</Button> : null}
                    {open ? <Button variant="outline" size="sm" onClick={() => setDialog('reject')}>Loại</Button> : null}
                    {open ? <Button variant="outline" size="sm" onClick={() => setDialog('withdraw')}>Ứng viên rút</Button> : null}
                    {app.stage === 'INTERVIEW' ? <Button variant="outline" size="sm" onClick={() => setDialog('interview')}><Plus />Tạo lịch phỏng vấn</Button> : null}
                    {next ? <Button size="sm" disabled={move.isPending} onClick={() => move.mutate({ to: next })}>Chuyển sang {statusLabel(next)}</Button> : null}
                    {['REJECTED', 'WITHDRAWN'].includes(app.stage) ? <Button variant="outline" size="sm" onClick={() => setDialog('reopen')}>Mở lại hồ sơ</Button> : null}
                    {app.stage === 'HIRED' && !app.employeeId ? <Button size="sm" onClick={() => setDialog('convert')}>Chuyển thành nhân viên</Button> : null}
                  </>
                ) : null
              }
            />
            <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
              <div className="space-y-4">
                {can('aie.result') ? <AiEvaluation applicationId={app.id} jobId={app.jobId} /> : null}
                <Panel title="Thông tin">
                  <KeyValues
                    items={[
                      ...(seesAll
                        ? [
                            { label: 'Email', value: app.email },
                            { label: 'Số điện thoại', value: app.phone },
                            { label: 'Ngày sinh', value: fmtDate(app.birthDate) },
                            { label: 'Địa chỉ', value: app.address },
                            { label: 'Nguồn', value: app.source },
                            { label: 'Ghi chú nội bộ', value: app.note },
                          ]
                        : []),
                      { label: 'Giới tính', value: app.gender },
                      ...(seesAll || hasRole('MANAGER') ? [{ label: 'Điểm AI', value: <AiScore score={app.aiScore} stale={app.aiStale} empty="Chưa có" /> }] : []),
                      { label: 'Lý do kết thúc', value: app.endReason },
                    ]}
                  />
                </Panel>
                <Panel title="Kinh nghiệm và học vấn">
                  <KeyValues
                    items={[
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
                          ]
                        : []),
                    ]}
                  />
                </Panel>
                <Panel title="Vòng phỏng vấn">
                  <DataTable
                    rows={app.interviews}
                    rowKey={(i) => i.id}
                    empty="Chưa có vòng phỏng vấn."
                    columns={[
                      { header: 'Vòng', cell: (i) => i.round, width: '60px' },
                      { header: 'Tên', cell: (i) => i.name, primary: true },
                      { header: 'Thời gian', cell: (i) => <span className="num">{fmtDateTime(i.startAt)}</span> },
                      { header: 'Hình thức', cell: (i) => INTERVIEW_MODES[i.mode] },
                      { header: 'Kết quả', cell: (i) => (i.result ? (i.result === 'PASS' ? 'Đạt' : 'Không đạt') : <Dash />) },
                      ...(isHr ? [{ header: 'Thư mời', hideOnMobile: true, cell: (i: Interview) => (i.invitedAt ? <span className="num text-xs">{fmtDateTime(i.invitedAt)}</span> : <Dash />) }] : []),
                      { header: 'Trạng thái', cell: (i) => <StatusBadge code={i.status} /> },
                    ]}
                    actions={(i) =>
                      i.status === 'SCHEDULED' ? (
                        <>
                          {can('rec.evaluation', 'create') ? <Button size="sm" variant="ghost" onClick={() => setScoring(i.id)}>Phiếu đánh giá</Button> : null}
                          {isHr ? <InviteButton interviewId={i.id} invitedAt={i.invitedAt} /> : null}
                          {isHr ? <Button size="sm" variant="ghost" onClick={() => setResulting(i)}>Ghi kết quả</Button> : null}
                          {isHr ? <Button size="sm" variant="ghost" onClick={() => setRescheduling(i)}>Đổi lịch</Button> : null}
                          {isHr ? <Button size="sm" variant="ghost" onClick={() => noShow.mutate(i.id)}>Ứng viên vắng</Button> : null}
                          {isHr ? <Button size="sm" variant="ghost" onClick={() => setCancelling(i)}>Hủy vòng</Button> : null}
                        </>
                      ) : null
                    }
                  />
                </Panel>
                {/* AIE-03, AIE-05: HR và Ban giám đốc; Manager, Interviewer không thấy (AC-03.11, 05.8). */}
                {seesAll && can('aie.result') && open ? <InterviewQuestions applicationId={app.id} jobId={app.jobId} /> : null}
                {seesAll || hasRole('MANAGER') ? <Evaluations id={app.id} /> : null}
                {seesAll && can('aie.result') && app.interviews.length ? <InterviewSummary applicationId={app.id} interviews={app.interviews} /> : null}
              </div>
              <div className="space-y-4">
                <OfferPanel applicationId={app.id} stage={app.stage} canEdit={isHr} defaultWorkplace={null} />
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
                    <label className="text-primary mt-2 block cursor-pointer text-xs font-medium hover:underline">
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
              initial={{ fullName: app.fullName, email: app.email, phone: app.phone, source: app.source, note: app.note, ...profileOf(app) }}
              fields={[
                { name: 'fullName', label: 'Họ và tên', required: true, full: true, section: 'Liên hệ' },
                { name: 'email', label: 'Email', type: 'email', section: 'Liên hệ' },
                { name: 'phone', label: 'Số điện thoại', section: 'Liên hệ' },
                { name: 'source', label: 'Nguồn', type: 'select', required: true, options: sources, section: 'Liên hệ' },
                ...candidateProfileFields,
                { name: 'note', label: 'Ghi chú nội bộ', type: 'textarea', full: true, section: 'Ghi chú' },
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
              initial={{ mode: 'ONSITE', durationMinutes: 60, interviewerIds: [] }}
              fields={interviewFields}
              onChange={setDraft}
              patch={slot}
              onSubmit={(v) => {
                const body = { ...v, interviewerIds: (v.interviewerIds as string[]).map(Number), force: Boolean(force) };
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
                { name: 'consent', label: 'Ứng viên đồng ý xử lý dữ liệu cá nhân', type: 'bool', full: true, section: 'Đồng ý' },
              ]}
              onSubmit={(v) => confirm.mutate(v)}
            />
            <FormDialog
              open={Boolean(resulting)}
              onOpenChange={() => setResulting(null)}
              title={`Kết quả ${resulting?.name ?? ''}`}
              busy={result.isPending}
              fields={[
                { name: 'result', label: 'Kết quả', type: 'select', required: true, options: [{ value: 'PASS', label: 'Đạt' }, { value: 'FAIL', label: 'Không đạt' }] },
                { name: 'note', label: 'Nhận xét', type: 'textarea' },
                { name: 'force', label: 'Ghi kết quả khi chưa đủ phiếu đánh giá', type: 'bool' },
              ]}
              onSubmit={(v) => result.mutate({ ...v, force: Boolean(v.force) })}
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
            {scoring ? <ScorecardDialog interviewId={scoring} onClose={() => setScoring(null)} /> : null}
          </>
        );
      }}
    </DataBlock>
  );
}
