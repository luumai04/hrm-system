import { Sparkles } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { t } from '@i18n';
import { ReasonDialog } from '@/components/data/form';
import { DataBlock, EmptyBlock, StatusBadge } from '@/components/data/page';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fmtDate } from '@/lib/format';
import { useAction, useFetch } from '@/lib/hooks';
import { jobStatusLabel, REQUEST_REASONS } from '@/lib/labels';
import { cn } from '@/lib/utils';
import { SuggestCriteria } from '@/modules/aie/SuggestCriteria';
import { allPicked, jdLines, pickedJd, sameAsDraft, type Picked } from './jd-lines';
import { CriteriaRows, totalWeight, fromSuggestion, type Criterion } from './CriteriaRows';
import { RequestStatus, waitingForJob, type RequestRow } from './RequestsPanel';

interface Jd {
  description: string;
  requirements: string;
  benefits: string;
}

interface Clarified extends Jd {
  issues: string[];
}

// Cờ quyền do back-end tính theo bước hiện tại của nhu cầu và người đang xem.
interface RequestDetailData extends RequestRow {
  replacedEmployeeId: number | null;
  createdByName: string | null;
  decisionReason: string | null;
  criteria: Criterion[];
  can: { edit: boolean; editCriteria: boolean; clarify: boolean; submit: boolean; confirm: boolean; decide: boolean; cancel: boolean };
}

const JD_PARTS: { key: keyof Jd; label: string }[] = [
  { key: 'description', label: t('Mô tả công việc') },
  { key: 'requirements', label: t('Yêu cầu ứng viên') },
  { key: 'benefits', label: t('Quyền lợi') },
];

const STEP_HINTS: Record<string, string> = {
  DRAFTING: t('HR làm rõ JD và lập tiêu chí, trọng số, rồi gửi người tạo yêu cầu tuyển dụng xác nhận.'),
  CONFIRMING: t('Người tạo yêu cầu tuyển dụng xem JD, tiêu chí và trọng số rồi xác nhận hoặc trả lại HR.'),
};

const jdOf = (row: RequestRow): Jd => ({ description: row.description ?? '', requirements: row.requirements ?? '', benefits: row.benefits ?? '' });

// Nhu cầu tuyển dụng: JD nháp của Trưởng phòng, HR làm rõ bằng AI và lập tiêu chí, người tạo xác nhận, rồi duyệt (chốt 22/12/2026).
export function RequestDetail({ id, onClose, onOpenJob }: { id: number; onClose: () => void; onOpenJob: (request: RequestRow) => void }) {
  const query = useFetch<RequestDetailData>(`/rec/requests/${id}`);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-4xl">
        <DataBlock query={query} rows={5}>
          {(row) => <RequestBody row={row} onClose={onClose} onOpenJob={onOpenJob} />}
        </DataBlock>
      </DialogContent>
    </Dialog>
  );
}

function RequestBody({ row, onClose, onOpenJob }: { row: RequestDetailData; onClose: () => void; onOpenJob: (request: RequestRow) => void }) {
  const { can } = useAuth();
  const [jd, setJd] = useState<Jd>(jdOf(row));
  const [rows, setRows] = useState<Criterion[]>(row.criteria);
  const [clarified, setClarified] = useState<Clarified | null>(null);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [asking, setAsking] = useState<'return' | 'reject' | 'cancel' | null>(null);
  useEffect(() => setJd(jdOf(row)), [row.description, row.requirements, row.benefits]);
  useEffect(() => setRows(row.criteria), [row.criteria]);

  const refresh = ['/rec', '/home'];
  const path = `/rec/requests/${row.id}`;
  const done = (success: string, onDone?: () => void) => ({ refresh, success, onDone });
  const saveJd = useAction(() => api.put(path, { departmentId: row.departmentId, positionId: row.positionId, quantity: row.quantity, reason: row.reason, replacedEmployeeId: row.replacedEmployeeId, neededBy: row.neededBy, summary: row.summary, ...jd }), done(t('Đã lưu JD.')));
  const saveCriteria = useAction(() => api.put(`${path}/criteria`, rows), done(t('Đã lưu tiêu chí.')));
  const clarify = useAction(() => api.post<Clarified>(`${path}/clarify-jd`), {
    onDone: (result: Clarified) => {
      setClarified(result);
      setPicked(allPicked(result));
    },
  });
  const submit = useAction(() => api.post(`${path}/submit`), done(t('Đã gửi người tạo xác nhận.'), onClose));
  const confirm = useAction(() => api.post(`${path}/confirm`), done(t('Đã xác nhận, yêu cầu tuyển dụng chờ duyệt.'), onClose));
  const approve = useAction(() => api.post(`${path}/approve`), done(t('Đã duyệt yêu cầu tuyển dụng.'), onClose));
  const ask = useAction((reason: string) => api.post(`${path}/${asking === 'return' ? 'return' : asking === 'reject' ? 'reject' : 'cancel'}`, { reason }), {
    refresh,
    success: asking === 'return' ? t('Đã trả lại HR.') : asking === 'reject' ? t('Đã từ chối.') : t('Đã hủy yêu cầu tuyển dụng.'),
    onDone: () => {
      setAsking(null);
      onClose();
    },
  });

  const dirtyJd = JD_PARTS.some(({ key }) => jd[key] !== jdOf(row)[key]);
  const dirtyCriteria = JSON.stringify(rows) !== JSON.stringify(row.criteria);
  const total = totalWeight(rows);
  const c = row.can;
  const busy = submit.isPending || confirm.isPending || approve.isPending;

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex flex-wrap items-center gap-2">
          {row.positionName}, {row.departmentName}
          <RequestStatus row={row} />
        </DialogTitle>
        <DialogDescription>
          {t('{code} · {quantity} người · {REQUEST_REASONS} · cần trước {neededBy} · Người tạo:', { code: row.code, quantity: row.quantity, REQUEST_REASONS: REQUEST_REASONS[row.reason], neededBy: fmtDate(row.neededBy) })} {row.createdByName ?? 'HR'}
        </DialogDescription>
      </DialogHeader>

      {row.status === 'PENDING' ? <p className="text-muted-foreground text-sm">{row.subStatus ? STEP_HINTS[row.subStatus] : t('Đang chờ người duyệt theo quy trình.')}</p> : null}
      {row.decisionReason ? (
        <p className="tone-warn rounded-lg px-3 py-2 text-sm">
          <span className="font-medium">{row.subStatus === 'DRAFTING' ? t('Người tạo trả lại: ') : t('Lý do: ')}</span>
          {row.decisionReason}
        </p>
      ) : null}
      <p className="text-sm">
        <span className="text-muted-foreground">{t('Yêu cầu tóm tắt:')} </span>
        {row.summary}
      </p>
      {row.jobs.length ? (
        <section>
          <h3 className="mb-2">{t('Vị trí đã mở')}</h3>
          <ul className="divide-y rounded-lg border">
            {row.jobs.map((job) => (
              <li key={job.id}>
                <Link to={`/tuyen-dung/vi-tri/${job.id}`} className="hover:bg-muted/50 flex min-h-11 items-center justify-between gap-3 px-3 py-2 text-sm">
                  <span className="min-w-0 truncate font-medium">{job.title}</span>
                  <span className="flex shrink-0 items-center gap-3">
                    <span className="num text-muted-foreground">{t('{quantity} người', { quantity: job.quantity })}</span>
                    <StatusBadge code={job.status} label={jobStatusLabel(job.status)} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h3>{t('Mô tả công việc (JD)')}</h3>
          {c.edit || c.clarify ? (
            <span className="flex gap-2">
              {c.clarify ? (
                <Button variant="outline" size="sm" disabled={clarify.isPending} onClick={() => clarify.mutate()}>
                  <Sparkles />{clarify.isPending ? t('Đang làm rõ JD...') : t('Làm rõ bằng AI')}
                </Button>
              ) : null}
              {c.edit ? <Button size="sm" disabled={!dirtyJd || saveJd.isPending} onClick={() => saveJd.mutate()}>{t('Lưu JD')}</Button> : null}
            </span>
          ) : null}
        </div>
        <div className="space-y-3">
          {JD_PARTS.map(({ key, label }) => (
            <label key={key} className="block">
              <span className="text-muted-foreground text-xs">{label}</span>
              {c.edit ? (
                <Textarea rows={4} value={jd[key]} onChange={(e) => setJd({ ...jd, [key]: e.target.value })} />
              ) : (
                <p className="mt-0.5 whitespace-pre-line">{jd[key] || <span className="text-muted-foreground">{t('Chưa có.')}</span>}</p>
              )}
            </label>
          ))}
        </div>
        {clarified ? (
          <div className="bg-muted mt-3 space-y-3 rounded-lg p-3">
            <div>
              <p className="text-sm font-medium">{t('Bản AI làm rõ (chưa lưu)')}</p>
              <p className="text-muted-foreground text-xs">{t('Phần không tick dòng nào giữ nguyên bản nháp.')}</p>
            </div>
            {picked
              ? JD_PARTS.map(({ key, label }) => {
                  const lines = jdLines(clarified[key]);
                  return (
                    <div key={key}>
                      <span className="text-muted-foreground text-xs">{label}</span>
                      {lines.length ? (
                        <ul className="space-y-0.5">
                          {lines.map((line, i) => (
                            <li key={`${key}-${i}`}>
                              <label className="hover:bg-background flex cursor-pointer items-start gap-2 rounded p-1">
                                <Checkbox
                                  className="mt-0.5"
                                  aria-label={line}
                                  checked={picked[key][i]}
                                  onCheckedChange={(on) => setPicked({ ...picked, [key]: picked[key].map((v, n) => (n === i ? on === true : v)) })}
                                />
                                <span className="min-w-0 flex-1">
                                  {line}
                                  {sameAsDraft(line, jd[key]) ? <span className="text-muted-foreground ml-1 text-xs">{t('(giống bản nháp)')}</span> : null}
                                </span>
                              </label>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-muted-foreground">{t('Không đổi.')}</p>
                      )}
                    </div>
                  );
                })
              : null}
            {clarified.issues.length ? (
              <div>
                <span className="text-muted-foreground text-xs">{t('Cần hỏi lại người tạo yêu cầu tuyển dụng')}</span>
                <ul className="list-disc pl-5">
                  {clarified.issues.map((issue) => <li key={issue}>{issue}</li>)}
                </ul>
              </div>
            ) : null}
            <div className="flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => setClarified(null)}>{t('Bỏ qua')}</Button>
              <Button
                size="sm"
                disabled={!picked}
                onClick={() => {
                  if (picked) setJd(pickedJd(jd, clarified, picked));
                  setClarified(null);
                }}
              >
                {t('Dùng các dòng đã chọn')}
              </Button>
            </div>
          </div>
        ) : null}
      </section>

      <section>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h3>
            {t('Tiêu chí và trọng số')} <span className={cn('num text-sm font-normal', total === 100 ? 'text-muted-foreground' : 'text-destructive')}>{t('tổng {total}%', { total })}</span>
          </h3>
          {c.editCriteria ? <Button size="sm" disabled={!dirtyCriteria || saveCriteria.isPending} onClick={() => saveCriteria.mutate()}>{t('Lưu tiêu chí')}</Button> : null}
        </div>
        <CriteriaRows
          rows={rows}
          setRows={setRows}
          canEdit={c.editCriteria}
          actions={c.editCriteria ? <SuggestCriteria url={`${path}/suggest-criteria`} onPick={(picked) => setRows((list) => [...list, ...fromSuggestion(picked)])} /> : null}
        />
        {!rows.length && !c.editCriteria ? <EmptyBlock>{t('Chưa có tiêu chí.')}</EmptyBlock> : null}
        {c.editCriteria ? <p className="text-muted-foreground mt-2 text-xs">{t('Lưu JD trước khi gợi ý tiêu chí để AI đọc bản mới nhất.')}</p> : null}
      </section>

      <DialogFooter className="bg-background sticky -bottom-6 -mx-6 items-center border-t px-6 py-3 max-sm:flex-row max-sm:flex-wrap max-sm:justify-end">
        {c.cancel ? <Button variant="ghost" className="sm:mr-auto" onClick={() => setAsking('cancel')}>{t('Hủy yêu cầu tuyển dụng')}</Button> : null}
        <Button variant="outline" onClick={onClose}>{t('Đóng')}</Button>
        {c.submit ? (
          <Button disabled={busy || dirtyJd || dirtyCriteria} title={dirtyJd || dirtyCriteria ? t('Lưu JD và tiêu chí trước khi gửi.') : undefined} onClick={() => submit.mutate()}>{t('Gửi người tạo xác nhận')}</Button>
        ) : null}
        {c.confirm ? (
          <>
            <Button variant="outline" onClick={() => setAsking('return')}>{t('Trả lại HR')}</Button>
            <Button disabled={busy} onClick={() => confirm.mutate()}>{t('Xác nhận')}</Button>
          </>
        ) : null}
        {c.decide ? (
          <>
            <Button variant="outline" onClick={() => setAsking('reject')}>{t('Từ chối')}</Button>
            <Button disabled={busy} onClick={() => approve.mutate()}>{t('Duyệt')}</Button>
          </>
        ) : null}
        {waitingForJob(row) && can('rec.job', 'create') ? (
          <Button
            onClick={() => {
              onClose();
              onOpenJob(row);
            }}
          >
            {t('Mở vị trí')}
          </Button>
        ) : null}
      </DialogFooter>

      <ReasonDialog
        open={asking !== null}
        onOpenChange={(open) => !open && setAsking(null)}
        title={asking === 'return' ? t('Trả lại HR') : asking === 'reject' ? t('Từ chối yêu cầu tuyển dụng') : t('Hủy yêu cầu tuyển dụng')}
        label={asking === 'return' ? t('Cần HR sửa gì') : t('Lý do')}
        submitLabel={asking === 'return' ? t('Trả lại') : asking === 'reject' ? t('Từ chối') : t('Hủy yêu cầu tuyển dụng')}
        busy={ask.isPending}
        onSubmit={(reason) => ask.mutate(reason)}
      />
    </>
  );
}
