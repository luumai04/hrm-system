import { useState } from 'react';
import { t } from '@i18n';
import { LoadingRows } from '@/components/data/page';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { api } from '@/lib/api';
import { fmtNumber } from '@/lib/format';
import { useAction, useFetch } from '@/lib/hooks';
import { stageLabel } from '@/lib/labels';

interface Row {
  applicationId: number;
  fullName: string;
  stage: string;
  score: number | null;
  stale: boolean;
}

// Đổi bộ tiêu chí không tự chấm lại: HR chọn hồ sơ, vì mỗi hồ sơ là nhiều lượt gọi AI (chốt 28/12/2026).
export function RescoreDialog({ jobId, open, onClose }: { jobId: number; open: boolean; onClose: () => void }) {
  const { data } = useFetch<{ rows: Row[] }>(open ? `/aie/jobs/${jobId}/ranking` : null);
  const [skipped, setSkipped] = useState<number[]>([]);
  const rows = data?.rows.filter((r) => r.stale && r.score !== null);
  const picked = (rows ?? []).filter((r) => !skipped.includes(r.applicationId)).map((r) => r.applicationId);
  const run = useAction(() => api.post(`/aie/jobs/${jobId}/run`, { applicationIds: picked }), { refresh: ['/aie', '/rec'], success: t('Đã đưa hồ sơ vào hàng đợi phân tích.'), onDone: onClose });
  // Chưa có hồ sơ nào được chấm bằng bộ cũ thì không có gì để hỏi.
  if (rows && !rows.length) return null;
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('Chấm lại theo bộ tiêu chí mới')}</DialogTitle>
          <DialogDescription>{t('Các hồ sơ này đang có điểm theo bộ tiêu chí cũ. Chấm lại thì kết quả cũ, kể cả phần HR đã điều chỉnh, chuyển thành lịch sử.')}</DialogDescription>
        </DialogHeader>
        {!rows ? (
          <LoadingRows rows={3} />
        ) : (
          <ul className="max-h-[50vh] space-y-1 overflow-auto">
            {rows.map((r) => (
              <li key={r.applicationId}>
                <label className="hover:bg-muted flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2">
                  <Checkbox
                    checked={!skipped.includes(r.applicationId)}
                    onCheckedChange={(v) => setSkipped((list) => (v ? list.filter((id) => id !== r.applicationId) : [...list, r.applicationId]))}
                  />
                  <span className="min-w-0 flex-1 font-medium">{r.fullName}</span>
                  <span className="text-muted-foreground text-xs">{stageLabel(r.stage)}</span>
                  <b className="num w-12 text-right">{fmtNumber(r.score, 1)}</b>
                </label>
              </li>
            ))}
          </ul>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>{t('Để sau')}</Button>
          <Button disabled={!picked.length || run.isPending} onClick={() => run.mutate()}>{t('Chấm lại {n} hồ sơ', { n: picked.length })}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
