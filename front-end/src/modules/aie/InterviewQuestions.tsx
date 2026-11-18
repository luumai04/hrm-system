import { MessageSquarePlus, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { FormDialog, type FormValues } from '@/components/data/form';
import { DataBlock, Dash, Panel, StatusBadge } from '@/components/data/page';
import { DataTable } from '@/components/data/table';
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
  PARTIAL: { label: 'Đáp ứng một phần', tone: 'warn' },
  NOT_MET: { label: 'Chưa đáp ứng', tone: 'bad' },
  UNKNOWN: { label: 'CV thiếu thông tin', tone: 'warn' },
  MANUAL: { label: 'HR tự thêm', tone: 'none' },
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
      toast.success(r.assigned ? `Đã tạo ${r.created} câu hỏi và gán vào vòng ${r.assigned.round}.` : `Đã tạo ${r.created} câu hỏi. Hãy chọn vòng phỏng vấn cho từng câu.`),
  });
  const addManual = useAction((v: FormValues) => api.post(path, v), { refresh, success: 'Đã thêm câu hỏi vào vòng.', onDone: close });
  const assignAll = useAction((v: FormValues) => api.post<{ selected: number; skipped: number }>(`${path}/select-all`, v), {
    refresh,
    onDone: (r: { selected: number; skipped: number }) => {
      toast.success(r.skipped ? `Đã gán ${r.selected} câu; ${r.skipped} câu không gán được vì vòng đã đủ 10 câu.` : `Đã gán ${r.selected} câu hỏi vào vòng.`);
      close();
    },
  });
  const select = useAction(({ id, ...v }: FormValues & { id: number }) => api.post(`/aie/questions/${id}/select`, v), { refresh, success: 'Đã gán câu hỏi vào vòng.', onDone: close });
  const edit = useAction(({ id, ...v }: FormValues & { id: number }) => api.put(`/aie/questions/${id}`, v), { refresh, success: 'Đã sửa câu hỏi.', onDone: close });
  const discard = useAction((id: number) => api.post(`/aie/questions/${id}/discard`), { refresh, success: 'Đã bỏ câu hỏi.' });

  const interviews = query.data?.interviews ?? [];
  const roundOptions = interviews.map((i) => ({ value: String(i.id), label: `Vòng ${i.round}: ${i.name}, ${fmtDateTime(i.startAt)}` }));
  const roundField = { name: 'interviewId', label: 'Vòng phỏng vấn', type: 'select' as const, required: true, options: roundOptions };
  const textFields = [
    { name: 'question', label: 'Câu hỏi', type: 'textarea' as const, required: true, full: true },
    { name: 'expected', label: 'Ý cần nghe', type: 'textarea' as const, full: true, help: 'Người phỏng vấn thấy ý này để biết câu trả lời tốt cần có gì.' },
  ];
  const waiting = (query.data?.items ?? []).filter((q) => q.status === 'SUGGESTED').length;
  const firstRound = roundOptions[0]?.value;

  return (
    <Panel
      title={<span className="inline-flex items-center gap-1.5"><Sparkles aria-hidden className="text-primary size-4" />Câu hỏi phỏng vấn</span>}
      actions={
        canManage && query.data ? (
          <span className="flex flex-wrap justify-end gap-2">
            {waiting && interviews.length ? <Button size="sm" variant="outline" onClick={() => setDialog({ kind: 'assignAll' })}>Gán {waiting} câu vào vòng</Button> : null}
            <Button size="sm" variant="outline" disabled={!interviews.length} title={interviews.length ? undefined : 'Cần có vòng phỏng vấn đã lên lịch'} onClick={() => setDialog({ kind: 'manual' })}>
              <MessageSquarePlus />Thêm câu hỏi
            </Button>
            <Button size="sm" disabled={!query.data.canSuggest || suggest.isPending} title={query.data.blockedReason ?? undefined} onClick={() => suggest.mutate()}>
              <Sparkles />{suggest.isPending ? 'Đang soạn câu hỏi...' : 'Tạo câu hỏi'}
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
              empty={data.blockedReason ?? 'Chưa có câu hỏi. Bấm Tạo câu hỏi để AI soạn câu hỏi xác minh cho các tiêu chí chưa đạt.'}
              columns={[
                { header: 'Tiêu chí', primary: true, wrap: true, cell: (q) => <span className="inline-flex flex-col items-start gap-1">{q.criterionName}<StatusBadge tone={REASONS[q.reason].tone} label={REASONS[q.reason].label} /></span> },
                { header: 'Câu hỏi', wrap: true, cell: (q) => <span className="block">{q.question}{q.expected ? <span className="text-muted-foreground block text-xs">Ý cần nghe: {q.expected}</span> : null}</span> },
                { header: 'Vòng', cell: (q) => (q.round ? `Vòng ${q.round}` : q.status === 'SUGGESTED' ? <StatusBadge tone="none" label="Chưa gán" /> : <Dash />) },
              ]}
              actions={
                canManage
                  ? (q) => (
                      <>
                        {interviews.length ? <Button size="sm" variant="ghost" onClick={() => setDialog({ kind: 'select', question: q })}>{q.round ? 'Đổi vòng' : 'Gán vòng'}</Button> : null}
                        <Button size="sm" variant="ghost" onClick={() => setDialog({ kind: 'edit', question: q })}>Sửa</Button>
                        <Button size="sm" variant="ghost" onClick={() => discard.mutate(q.id)}>Bỏ</Button>
                      </>
                    )
                  : undefined
              }
            />
            <p className="text-muted-foreground text-xs">Người phỏng vấn chỉ thấy câu hỏi và ý cần nghe trong phiếu đánh giá của vòng được gán, không thấy kết quả AI. {data.note}.</p>
          </div>
        )}
      </DataBlock>

      <FormDialog
        open={dialog?.kind === 'manual'}
        onOpenChange={close}
        title="Thêm câu hỏi"
        busy={addManual.isPending}
        initial={{ interviewId: firstRound }}
        fields={[roundField, { name: 'criterionName', label: 'Tiêu chí', type: 'select', required: true, options: (job.data?.criteria ?? []).map((c) => ({ value: c.name, label: c.name })) }, ...textFields]}
        onSubmit={(v) => addManual.mutate({ ...v, interviewId: Number(v.interviewId) })}
      />
      <FormDialog
        open={dialog?.kind === 'assignAll'}
        onOpenChange={close}
        title="Gán câu hỏi vào vòng"
        description="Mọi câu đang chờ gán sẽ vào vòng đã chọn, tối đa 10 câu mỗi vòng."
        submitLabel="Gán"
        busy={assignAll.isPending}
        initial={{ interviewId: firstRound }}
        fields={[roundField]}
        onSubmit={(v) => assignAll.mutate({ interviewId: Number(v.interviewId) })}
      />
      <FormDialog
        open={dialog?.kind === 'select'}
        onOpenChange={close}
        title="Gán câu hỏi vào vòng"
        submitLabel="Gán"
        busy={select.isPending}
        initial={{ interviewId: dialog?.kind === 'select' ? String(dialog.question.interviewId ?? firstRound ?? '') : undefined }}
        fields={[roundField]}
        onSubmit={(v) => dialog?.kind === 'select' && select.mutate({ id: dialog.question.id, interviewId: Number(v.interviewId) })}
      />
      <FormDialog
        open={dialog?.kind === 'edit'}
        onOpenChange={close}
        title="Sửa câu hỏi"
        busy={edit.isPending}
        initial={dialog?.kind === 'edit' ? { question: dialog.question.question, expected: dialog.question.expected } : undefined}
        fields={textFields}
        onSubmit={(v) => dialog?.kind === 'edit' && edit.mutate({ id: dialog.question.id, ...v })}
      />
    </Panel>
  );
}
