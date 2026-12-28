import { useEffect, useState } from 'react';
import { t } from '@i18n';
import { LoadingRows, StatusBadge } from '@/components/data/page';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { api } from '@/lib/api';
import { useAction } from '@/lib/hooks';
import { CRITERION_KINDS } from '@/lib/labels';
import { SuggestedLevel, type SuggestedCriterion } from './SuggestCriteria';

type Row = SuggestedCriterion & { use: boolean };

// AC-02.19: HR bấm Phân tích khi vị trí chưa có bộ tiêu chí. Gợi ý từ JD chỉ được lưu khi HR bấm lưu (BR-AIE-04).
export function CriteriaFromJd({ jobId, open, onClose, onSaved }: { jobId: number; open: boolean; onClose: () => void; onSaved: () => void }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const suggest = useAction(() => api.post<SuggestedCriterion[]>(`/aie/jobs/${jobId}/suggest-criteria`), {
    onDone: (list: SuggestedCriterion[]) => setRows(list.map((r) => ({ ...r, use: true }))),
    onError: () => {
      onClose();
      return false;
    },
  });
  const picked = (rows ?? []).filter((r) => r.use);
  const total = picked.reduce((sum, r) => sum + r.weight, 0);
  const save = useAction(() => api.put(`/rec/jobs/${jobId}/criteria`, picked.map(({ use: _use, proposed: _proposed, ...r }) => r)), {
    refresh: ['/rec', '/aie'],
    success: t('Đã lưu bộ tiêu chí.'),
    onDone: () => {
      onClose();
      onSaved();
    },
  });

  useEffect(() => {
    if (!open) return;
    setRows(null);
    suggest.mutate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const patch = (name: string, change: Partial<Row>) => setRows((list) => list?.map((r) => (r.name === name ? { ...r, ...change } : r)) ?? null);

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t('Tạo bộ tiêu chí từ JD')}</DialogTitle>
          <DialogDescription>{t('Vị trí chưa có bộ tiêu chí hợp lệ. Tổng trọng số phải đủ 100%.')}</DialogDescription>
        </DialogHeader>
        {!rows ? (
          <div className="space-y-2">
            <p className="text-muted-foreground text-sm">{t('Đang phân tích JD...')}</p>
            <LoadingRows rows={4} />
          </div>
        ) : (
          <ul className="max-h-[60vh] space-y-1 overflow-auto">
            {rows.map((row) => (
              <li key={row.name} className="hover:bg-muted flex items-start gap-3 rounded-lg p-2">
                <Checkbox className="mt-1" aria-label={t('Dùng tiêu chí {name}', { name: row.name })} checked={row.use} onCheckedChange={(v) => patch(row.name, { use: Boolean(v) })} />
                <span className="min-w-0 flex-1">
                  <span className="font-medium">{row.name}</span>
                  <SuggestedLevel row={row} />
                </span>
                <StatusBadge tone={row.kind === 'REQUIRED' ? 'warn' : 'none'} label={CRITERION_KINDS[row.kind]} />
                <label className="flex flex-none items-center gap-1">
                  <Input
                    type="number"
                    min={1}
                    max={100}
                    aria-label={t('Trọng số {name}', { name: row.name })}
                    className="num h-8 w-16 text-right"
                    disabled={!row.use}
                    value={row.weight}
                    onChange={(e) => patch(row.name, { weight: Number(e.target.value) || 0 })}
                  />
                  %
                </label>
              </li>
            ))}
          </ul>
        )}
        <DialogFooter className="items-center gap-2 sm:justify-between">
          <span className={total === 100 ? 'text-muted-foreground text-sm' : 'text-destructive text-sm'} role="status">
            {t('Tổng trọng số')} <b className="num">{total}%</b>{total === 100 ? '' : t(', cần đúng 100%')}
          </span>
          <span className="flex gap-2">
            <Button variant="outline" onClick={onClose}>{t('Đóng')}</Button>
            <Button disabled={!picked.length || total !== 100 || save.isPending} onClick={() => save.mutate()}>{t('Lưu và phân tích')}</Button>
          </span>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
