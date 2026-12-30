import { MessageSquarePlus, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { t } from '@i18n';
import { FormDialog, type FormValues } from '@/components/data/form';
import { DataBlock, Dash, Panel, StatusBadge } from '@/components/data/page';
import { DataTable, RowActions } from '@/components/data/table';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fmtDateTime } from '@/lib/format';
import { useAction, useFetch } from '@/lib/hooks';

interface Question {
  id: number;
  criterionName: string;
  reason: 'PARTIAL' | 'NOT_MET' | 'UNKNOWN' | 'MANUAL';
  question: string;
  expected: string | null;
  status: 'SUGGESTED' | 'SELECTED';
  interviewId: number | null;
  round: number | null;
}

interface QuestionData {
  note: string;
  canSuggest: boolean;
  blockedReason: string | null;
  interviews: { id: number; round: number; name: string; startAt: string }[];
  items: Question[];
}

interface SuggestResult {
  created: number;
  assigned: { round: number; selected: number; skipped: number } | null;
}

// HR đọc được vì sao có câu hỏi; interviewer thì không (AC-03.10).
const REASONS: Record<Question['reason'], { label: string; tone: 'warn' | 'bad' | 'none' }> = {
  PARTIAL: { label: t('Đáp ứng một phần'), tone: 'warn' },
  NOT_MET: { label: t('Chưa đáp ứng'), tone: 'bad' },
  UNKNOWN: { label: t('CV thiếu thông tin'), tone: 'warn' },
  MANUAL: { label: t('HR tự thêm'), tone: 'none' },
};

type Dialog = { kind: 'manual' } | { kind: 'assignAll' } | { kind: 'select'; question: Question } | { kind: 'edit'; question: Question } | null;

// AIE-03: HR bấm Tạo câu hỏi, AI soạn câu hỏi cho tiêu chí chưa đạt; HR gán vào vòng để người phỏng vấn thấy trong phiếu.
export function InterviewQuestions({ applicationId, jobId }: { applicationId: number; jobId: number }) {
  const { can } = useAuth();
  const path = `/aie/applications/${applicationId}/questions`;
  const query = useFetch<QuestionData>(path);
  const job = useFetch<{ criteria: { name: string }[] }>(`/rec/jobs/${jobId}`);
  const [dialog, setDialog] = useState<Dialog>(null);
  const canManage = can('aie.result', 'update');
  const close = () => setDialog(null);
  const refresh = ['/aie', '/rec'];

  const suggest = useAction(() => api.post<SuggestResult>(`${path}/suggest`), {
    refresh,
    onDone: (r: SuggestResult) =>
      toast.success(r.assigned ? t('Đã tạo {created} câu hỏi và gán vào vòng {round}.', { created: r.created, round: r.assigned.round }) : t('Đã tạo {created} câu hỏi. Hãy chọn vòng phỏng vấn cho từng câu.', { created: r.created })),
  });
  const addManual = useAction((v: FormValues) => api.post(path, v), { refresh, success: t('Đã thêm câu hỏi vào vòng.'), onDone: close });
  const assignAll = useAction((v: FormValues) => api.post<{ selected: number; skipped: number }>(`${path}/select-all`, v), {
    refresh,
    onDone: (r: { selected: number; skipped: number }) => {
      toast.success(r.skipped ? t('Đã gán {selected} câu; {skipped} câu không gán được vì vòng đã đủ 10 câu.', { selected: r.selected, skipped: r.skipped }) : t('Đã gán {selected} câu hỏi vào vòng.', { selected: r.selected }));
      close();
    },
  });
  const select = useAction(({ id, ...v }: FormValues & { id: number }) => api.post(`/aie/questions/${id}/select`, v), { refresh, success: t('Đã gán câu hỏi vào vòng.'), onDone: close });
  const edit = useAction(({ id, ...v }: FormValues & { id: number }) => api.put(`/aie/questions/${id}`, v), { refresh, success: t('Đã sửa câu hỏi.'), onDone: close });
  const discard = useAction((id: number) => api.post(`/aie/questions/${id}/discard`), { refresh, success: t('Đã bỏ câu hỏi.') });

  const interviews = query.data?.interviews ?? [];
  const roundOptions = interviews.map((i) => ({ value: String(i.id), label: t('Vòng {round}: {name}, {startAt}', { round: i.round, name: i.name, startAt: fmtDateTime(i.startAt) }) }));
  const roundField = { name: 'interviewId', label: t('Vòng phỏng vấn'), type: 'select' as const, required: true, options: roundOptions };
  const textFields = [
    { name: 'question', label: t('Câu hỏi'), type: 'textarea' as const, required: true, full: true },
    { name: 'expected', label: t('Ý cần nghe'), type: 'textarea' as const, full: true, help: t('Người phỏng vấn thấy ý này để biết câu trả lời tốt cần có gì.') },
  ];
  const waiting = (query.data?.items ?? []).filter((q) => q.status === 'SUGGESTED').length;
  const firstRound = roundOptions[0]?.value;

  return (
    <Panel
      title={<span className="inline-flex items-center gap-1.5"><Sparkles aria-hidden className="text-primary size-4" />{t('Câu hỏi phỏng vấn')}</span>}
      actions={
        canManage && query.data ? (
          <span className="flex flex-wrap justify-end gap-2">
            {waiting && interviews.length ? <Button size="sm" variant="outline" onClick={() => setDialog({ kind: 'assignAll' })}>{t('Gán {waiting} câu vào vòng', { waiting })}</Button> : null}
            <Button size="sm" variant="outline" disabled={!interviews.length} title={interviews.length ? undefined : t('Cần có vòng phỏng vấn đã lên lịch')} onClick={() => setDialog({ kind: 'manual' })}>
              <MessageSquarePlus />{t('Thêm câu hỏi')}
            </Button>
            <Button size="sm" disabled={!query.data.canSuggest || suggest.isPending} title={query.data.blockedReason ?? undefined} onClick={() => suggest.mutate()}>
              <Sparkles />{suggest.isPending ? t('Đang soạn câu hỏi...') : t('Tạo câu hỏi')}
            </Button>
          </span>
        ) : null
      }
    >
      <DataBlock query={query} rows={3}>
        {(data) => (
          <div className="space-y-2">
            <DataTable
              rows={data.items}
              rowKey={(q) => q.id}
              empty={data.blockedReason ?? t('Chưa có câu hỏi.')}
              columns={[
                { header: t('Tiêu chí'), primary: true, wrap: true, cell: (q) => <span className="inline-flex flex-col items-start gap-1">{q.criterionName}<StatusBadge tone={REASONS[q.reason].tone} label={REASONS[q.reason].label} /></span> },
                { header: t('Câu hỏi'), wrap: true, cell: (q) => <span className="block">{q.question}{q.expected ? <span className="text-muted-foreground block text-xs">{t('Ý cần nghe: {expected}', { expected: q.expected })}</span> : null}</span> },
                { header: t('Vòng'), cell: (q) => (q.round ? t('Vòng {round}', { round: q.round }) : q.status === 'SUGGESTED' ? <StatusBadge tone="none" label={t('Chưa gán')} /> : <Dash />) },
              ]}
              actions={
                canManage
                  ? (q) => (
                      <>
                        {interviews.length && !q.round ? <Button size="sm" variant="ghost" onClick={() => setDialog({ kind: 'select', question: q })}>{t('Gán vòng')}</Button> : null}
                        <RowActions
                          label={q.criterionName}
                          items={[
                            interviews.length > 0 && q.round !== null && { label: t('Đổi vòng'), onSelect: () => setDialog({ kind: 'select', question: q }) },
                            { label: t('Sửa'), onSelect: () => setDialog({ kind: 'edit', question: q }) },
                            { label: t('Bỏ'), danger: true, onSelect: () => discard.mutate(q.id) },
                          ]}
                        />
                      </>
                    )
                  : undefined
              }
            />
            <p className="text-muted-foreground text-xs">{t('Người phỏng vấn chỉ thấy câu hỏi và ý cần nghe trong phiếu đánh giá phỏng vấn của vòng được gán, không thấy kết quả AI. {note}.', { note: data.note })}</p>
          </div>
        )}
      </DataBlock>

      <FormDialog
        open={dialog?.kind === 'manual'}
        onOpenChange={close}
        title={t('Thêm câu hỏi')}
        busy={addManual.isPending}
        initial={{ interviewId: firstRound }}
        fields={[roundField, { name: 'criterionName', label: t('Tiêu chí'), type: 'select', required: true, options: (job.data?.criteria ?? []).map((c) => ({ value: c.name, label: c.name })) }, ...textFields]}
        onSubmit={(v) => addManual.mutate({ ...v, interviewId: Number(v.interviewId) })}
      />
      <FormDialog
        open={dialog?.kind === 'assignAll'}
        onOpenChange={close}
        title={t('Gán câu hỏi vào vòng')}
        description={t('Mọi câu đang chờ gán sẽ vào vòng đã chọn, tối đa 10 câu mỗi vòng.')}
        submitLabel={t('Gán')}
        busy={assignAll.isPending}
        initial={{ interviewId: firstRound }}
        fields={[roundField]}
        onSubmit={(v) => assignAll.mutate({ interviewId: Number(v.interviewId) })}
      />
      <FormDialog
        open={dialog?.kind === 'select'}
        onOpenChange={close}
        title={t('Gán câu hỏi vào vòng')}
        submitLabel={t('Gán')}
        busy={select.isPending}
        initial={{ interviewId: dialog?.kind === 'select' ? String(dialog.question.interviewId ?? firstRound ?? '') : undefined }}
        fields={[roundField]}
        onSubmit={(v) => dialog?.kind === 'select' && select.mutate({ id: dialog.question.id, interviewId: Number(v.interviewId) })}
      />
      <FormDialog
        open={dialog?.kind === 'edit'}
        onOpenChange={close}
        title={t('Sửa câu hỏi')}
        busy={edit.isPending}
        initial={dialog?.kind === 'edit' ? { question: dialog.question.question, expected: dialog.question.expected } : undefined}
        fields={textFields}
        onSubmit={(v) => dialog?.kind === 'edit' && edit.mutate({ id: dialog.question.id, ...v })}
      />
    </Panel>
  );
}
