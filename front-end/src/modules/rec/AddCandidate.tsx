import { LoaderCircle, Sparkles } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { t } from '@i18n';
import { ConfirmDialog, FormDialog, toFormData, type FormValues } from '@/components/data/form';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useAction, useFetch, useRefreshWhile } from '@/lib/hooks';
import { CANDIDATE_PROFILE_KEYS, CONSENT_FIELD, candidateProfileFields, RETAIN_FIELD } from './candidateFields';

// Khớp MAX_BULK_CV ở back-end (rec/models/policy.ts), chốt 15/12/2026.
const MAX_BULK_CV = 10;

type Step = { kind: 'pick' } | { kind: 'manual' } | { kind: 'queue'; ids: number[] };
type Duplicate = { message: string; candidateId?: number; retry: (candidateId: number) => void };

const NOTE = { name: 'note', label: t('Ghi chú nội bộ'), type: 'textarea' as const, full: true, help: t('Chỉ HR thấy'), section: t('Ghi chú') };

function useSources(open: boolean) {
  const { data } = useFetch<{ key: string; value: string[] }[]>(open ? '/settings/rec' : null);
  return (data?.find((s) => s.key === 'rec.sources')?.value ?? []).map((value) => ({ value, label: t(value) }));
}

const contactFields = (sources: { value: string; label: string }[]) => [
  { name: 'fullName', label: t('Họ và tên'), required: true, full: true, section: t('Liên hệ') },
  { name: 'email', label: 'Email', type: 'email' as const, help: t('Cần có email hoặc số điện thoại'), section: t('Liên hệ') },
  { name: 'phone', label: t('Số điện thoại'), section: t('Liên hệ') },
  { name: 'source', label: t('Nguồn'), type: 'select' as const, required: true, options: sources, section: t('Liên hệ') },
];

// Chờ AI đọc xong CV của hồ sơ tạm; mô hình chưa dùng được thì nói lý do để HR tự nhập.
function Reading({ id, onReady, onManual, onCancel, cancelling }: { id: number; onReady: (prefilled: boolean) => void; onManual: () => void; onCancel: () => void; cancelling: boolean }) {
  const query = useFetch<{ status: string | null; modelProblem: string | null }>(`/aie/applications/${id}`);
  const status = query.data?.status;
  const waiting = !query.error && (!query.data || status === 'QUEUED' || status === 'PROCESSING');
  const problem = query.data?.modelProblem;
  useRefreshWhile(waiting && !problem, query.refetch, 2000);
  const ready = Boolean(query.data) && !waiting;
  useEffect(() => {
    if (ready) onReady(status === 'WAITING_CONFIRM');
  }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t('AI đang đọc CV')}</DialogTitle>
          <DialogDescription className="sr-only">{t('Thông tin đọc được sẽ điền sẵn vào hồ sơ để bạn kiểm tra.')}</DialogDescription>
        </DialogHeader>
        {problem || query.error ? (
          <p className="text-sm">{t('Chưa dùng được AI:')} {problem ?? query.error?.message}{t('. Bạn có thể tự nhập thông tin ứng viên, CV vẫn được giữ.')}</p>
        ) : (
          <p className="text-muted-foreground flex items-center gap-2 text-sm"><LoaderCircle aria-hidden className="size-4 animate-spin" />{t('Thường mất dưới một phút.')}</p>
        )}
        <DialogFooter>
          <Button variant="outline" disabled={cancelling} onClick={onCancel}>{t('Hủy')}</Button>
          <Button variant={problem ? 'default' : 'outline'} onClick={onManual}>{t('Tự nhập thông tin')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// Hộp kiểm tra hồ sơ AI đã điền: HR sửa, tích đồng ý rồi lưu; hồ sơ vào cột Mới và AI tự chấm (chốt 13/12/2026).
function Review({ id, prefilled, progress, sources, onSaved, onCancel, onDuplicate }: { id: number; prefilled: boolean; progress: string; sources: { value: string; label: string }[]; onSaved: () => void; onCancel: () => void; onDuplicate: (d: Duplicate) => void }) {
  const query = useFetch<Record<string, unknown>>(`/rec/applications/${id}`);
  const values = useRef<FormValues>({});
  const confirm = useAction((body: FormValues) => api.post(`/rec/applications/${id}/confirm`, body), {
    refresh: ['/rec', '/aie'],
    success: t('Đã thêm ứng viên. AI đang chấm điểm theo bộ tiêu chí.'),
    onDone: onSaved,
    onError: (error: ApiError) => {
      if (error.code !== 'MSG-REC-02') return false;
      onDuplicate({ message: error.message, candidateId: error.details?.candidateId, retry: (candidateId) => confirm.mutate({ ...values.current, useCandidateId: candidateId }) });
      return true;
    },
  });
  const app = query.data;
  const initial = app ? Object.fromEntries(['fullName', 'email', 'phone', 'source', 'note', ...CANDIDATE_PROFILE_KEYS].map((key) => [key, app[key]])) : undefined;
  return (
    <FormDialog
      open={Boolean(app)}
      onOpenChange={(open) => !open && onCancel()}
      title={t('Kiểm tra thông tin ứng viên{progress}', { progress })}
      description={prefilled ? t('AI đã điền sẵn từ CV.') : t('CV đã được tải lên.')}
      wide
      submitLabel={progress ? t('Lưu và sang hồ sơ tiếp') : t('Lưu')}
      busy={confirm.isPending}
      initial={initial as FormValues | undefined}
      fields={[...contactFields(sources), ...candidateProfileFields, NOTE, CONSENT_FIELD, RETAIN_FIELD]}
      onSubmit={(v) => {
        values.current = v;
        confirm.mutate(v);
      }}
    />
  );
}

// Xác nhận lần lượt các hồ sơ Chờ xác nhận (một CV hoặc tải nhiều CV): chờ AI đọc, HR kiểm tra rồi sang hồ sơ tiếp.
// Một CV mà HR hủy thì xóa hẳn hồ sơ tạm (chưa có đồng ý); tải nhiều CV thì dừng lại, hồ sơ còn lại vẫn ở cột Chờ xác nhận.
export function ConfirmQueue({ ids, discardOnCancel = false, onClose }: { ids: number[]; discardOnCancel?: boolean; onClose: () => void }) {
  const [index, setIndex] = useState(0);
  const [prefilled, setPrefilled] = useState<boolean | null>(null);
  const [duplicate, setDuplicate] = useState<Duplicate | null>(null);
  const sources = useSources(true);
  const id = ids[index];
  const progress = ids.length > 1 ? ` (${index + 1}/${ids.length})` : '';
  const discard = useAction((target: number) => api.delete(`/rec/applications/${target}`), { refresh: '/rec', onDone: onClose, onError: () => { onClose(); return false; } });
  const cancel = () => (discardOnCancel ? discard.mutate(id) : onClose());
  const next = () => {
    setDuplicate(null);
    setPrefilled(null);
    if (index + 1 < ids.length) setIndex(index + 1);
    else onClose();
  };
  return (
    <>
      {prefilled === null ? (
        <Reading key={id} id={id} cancelling={discard.isPending} onReady={setPrefilled} onManual={() => setPrefilled(false)} onCancel={cancel} />
      ) : (
        <Review key={id} id={id} prefilled={prefilled} progress={progress} sources={sources} onSaved={next} onCancel={cancel} onDuplicate={setDuplicate} />
      )}
      <ConfirmDialog
        open={Boolean(duplicate)}
        onOpenChange={() => setDuplicate(null)}
        title={t('Ứng viên có thể bị trùng')}
        description={duplicate?.message ?? ''}
        confirmLabel={t('Dùng hồ sơ có sẵn')}
        onConfirm={() => {
          if (duplicate?.candidateId) duplicate.retry(duplicate.candidateId);
          setDuplicate(null);
        }}
      />
    </>
  );
}

// F05.1: một nút Thêm ứng viên. Có CV thì AI đọc và điền sẵn (REC mục 6.2), HR vẫn tự nhập được toàn bộ.
export function AddCandidate({ jobId, open, onOpenChange }: { jobId: number; open: boolean; onOpenChange: (open: boolean) => void }) {
  const { can } = useAuth();
  const canRead = can('aie.result');
  const [step, setStep] = useState<Step>({ kind: 'pick' });
  const [duplicate, setDuplicate] = useState<Duplicate | null>(null);
  const sources = useSources(open);
  const current: Step | null = open ? (canRead ? step : { kind: 'manual' }) : null;
  const finish = () => {
    setStep({ kind: 'pick' });
    setDuplicate(null);
    onOpenChange(false);
  };
  // Chọn nhiều CV thì mỗi file thành một hồ sơ Chờ xác nhận, rồi xác nhận lần lượt.
  const read = useAction((v: FormValues) => api.post<{ id: number }[]>(`/rec/jobs/${jobId}/candidates/bulk`, toFormData({ files: v.files })), {
    refresh: '/rec',
    onDone: (rows: { id: number }[]) => setStep({ kind: 'queue', ids: rows.map((r) => r.id) }),
  });
  const pendingManual = useRef<FormValues>({});
  const create = useAction((v: FormValues) => api.post(`/rec/jobs/${jobId}/candidates`, toFormData(v)), {
    refresh: ['/rec', '/aie'],
    success: t('Đã thêm ứng viên.'),
    onDone: finish,
    onError: (error: ApiError) => {
      if (error.code !== 'MSG-REC-02') return false;
      setDuplicate({ message: error.message, candidateId: error.details?.candidateId, retry: (candidateId) => attach.mutate(candidateId) });
      return true;
    },
  });
  const attach = useAction((candidateId: number) => api.post(`/rec/jobs/${jobId}/candidates/existing`, toFormData({ candidateId, cv: pendingManual.current.cv })), { refresh: '/rec', success: t('Đã dùng hồ sơ có sẵn.'), onDone: finish });

  return (
    <>
      <FormDialog
        open={current?.kind === 'pick'}
        onOpenChange={(o) => !o && finish()}
        title={t('Thêm ứng viên')}
        submitLabel={t('Đọc CV')}
        busy={read.isPending}
        fields={[{ name: 'files', label: 'CV', type: 'files', required: true, accept: '.pdf,.docx', help: t('PDF hoặc DOCX, tối đa {MAX_BULK_CV} tệp một lần', { MAX_BULK_CV }) }]}
        onSubmit={(v) => {
          if ((v.files as File[]).length > MAX_BULK_CV) toast.error(t('Mỗi lần chỉ tải tối đa {MAX_BULK_CV} CV, vui lòng chọn bớt.', { MAX_BULK_CV }));
          else read.mutate(v);
        }}
      >
        <p className="text-muted-foreground flex flex-wrap items-center gap-1 text-sm">
          <Sparkles aria-hidden className="text-primary size-4" />{t('Không muốn dùng AI?')}
          <Button type="button" variant="link" className="h-auto p-0" onClick={() => setStep({ kind: 'manual' })}>{t('Tự nhập thông tin')}</Button>
        </p>
      </FormDialog>
      {current?.kind === 'queue' ? <ConfirmQueue ids={current.ids} discardOnCancel={current.ids.length === 1} onClose={finish} /> : null}
      <FormDialog
        open={current?.kind === 'manual'}
        onOpenChange={(o) => !o && finish()}
        title={t('Thêm ứng viên')}
        wide
        busy={create.isPending}
        fields={[...contactFields(sources), { name: 'cv', label: 'CV', type: 'file', required: true, accept: '.pdf,.docx', help: t('PDF hoặc DOCX'), section: t('Liên hệ') }, ...candidateProfileFields, NOTE, CONSENT_FIELD, RETAIN_FIELD]}
        onSubmit={(v) => {
          pendingManual.current = v;
          create.mutate(v);
        }}
      />
      <ConfirmDialog
        open={Boolean(duplicate)}
        onOpenChange={() => setDuplicate(null)}
        title={t('Ứng viên có thể bị trùng')}
        description={duplicate?.message ?? ''}
        confirmLabel={t('Dùng hồ sơ có sẵn')}
        busy={attach.isPending}
        onConfirm={() => {
          if (duplicate?.candidateId) duplicate.retry(duplicate.candidateId);
          setDuplicate(null);
        }}
      />
    </>
  );
}
